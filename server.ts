import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import dotenv from 'dotenv';
import AdmZip from 'adm-zip';
import { createServer as createViteServer } from 'vite';
import {
  computeCommonZipPrefix,
  detectBotEntryFile,
  resolveConfinedPath,
  sanitizeRelativePath,
  shouldSkipZipEntry,
} from './shared/panel-logic';
import type { BotPlatform, BotTemplateId, FileEntry, HostCapabilities, ScheduleAction } from './shared/types';
import { PanelStore } from './server/store';
import { BotRunner } from './server/runner';
import { BOT_TEMPLATES } from './server/templates';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);

const store = new PanelStore();
const runner = new BotRunner(store);

const app = express();
app.use(express.json({ limit: '4mb' }));

function extractBearer(headerValue: string | undefined): string | null {
  if (!headerValue || !headerValue.startsWith('Bearer ')) return null;
  return headerValue.slice(7).trim() || null;
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const status = store.getAuthStatus();
  if (!status.authRequired) {
    next();
    return;
  }
  const token = extractBearer(req.headers.authorization);
  if (store.isValidSession(token)) {
    next();
    return;
  }
  res.status(401).json({ error: 'Authentication required.' });
}

// --- Auth Endpoints ---
app.get('/api/auth/status', (req, res) => {
  const status = store.getAuthStatus();
  const token = extractBearer(req.headers.authorization);
  res.json({
    ...status,
    authenticated: !status.authRequired || store.isValidSession(token),
  });
});

app.post('/api/auth/login', (req, res) => {
  const password = String(req.body?.password || '');
  if (!store.getAuthStatus().authRequired) {
    res.json({ token: null, authenticated: true });
    return;
  }
  if (!store.verifyAdminPassword(password)) {
    res.status(401).json({ error: 'Invalid admin password.' });
    return;
  }
  const token = store.createSession();
  res.json({ token, authenticated: true });
});

app.post('/api/auth/claim', (req, res) => {
  try {
    const token = store.claimAdminPassword(String(req.body?.password || ''));
    res.status(201).json({ token, authenticated: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/auth/disable', requireAuth, (req, res) => {
  try {
    store.disableClaimedPassword(String(req.body?.currentPassword || ''));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/auth/logout', (req, res) => {
  store.revokeSession(extractBearer(req.headers.authorization));
  res.json({ ok: true });
});

// --- Host & Templates ---
app.get('/api/templates', requireAuth, (_req, res) => {
  res.json({ templates: BOT_TEMPLATES });
});

app.get('/api/system', requireAuth, (_req, res) => {
  const auth = store.getAuthStatus();
  const info: HostCapabilities = {
    nodeVersion: process.version,
    pythonAvailable: runner.pythonInfo.available,
    pythonVersion: runner.pythonInfo.version,
    platform: `${os.platform()} ${os.arch()}`,
    totalMemoryMb: Math.round(os.totalmem() / (1024 * 1024)),
    freeMemoryMb: Math.round(os.freemem() / (1024 * 1024)),
    cpuCount: os.cpus().length,
    ...auth,
    activeBotCount: runner.getActiveBotCount(),
  };
  res.json(info);
});

app.get('/api/activity', requireAuth, (req, res) => {
  const botId = typeof req.query.botId === 'string' ? req.query.botId : undefined;
  res.json({ activity: store.listActivity(botId) });
});

// --- Bot Servers CRUD ---
app.get('/api/bots', requireAuth, (_req, res) => {
  const bots = store.listBots().map((bot) => runner.getBotSummary(bot));
  res.json({ bots });
});

app.post('/api/bots', requireAuth, (req, res) => {
  try {
    const bot = store.createBot({
      name: String(req.body?.name || ''),
      description: req.body?.description ? String(req.body.description) : undefined,
      templateId: String(req.body?.templateId || 'discord-js-mod') as BotTemplateId,
      platform:
        req.body?.platform === 'whatsapp' || req.body?.platform === 'discord'
          ? (req.body.platform as BotPlatform)
          : undefined,
      memoryLimitMb: Number(req.body?.memoryLimitMb || 512),
      cpuLimitPercent: Number(req.body?.cpuLimitPercent || 100),
      diskLimitMb: Number(req.body?.diskLimitMb || 2048),
      autoRestart: req.body?.autoRestart !== false,
      alwaysOn: typeof req.body?.alwaysOn === 'boolean' ? req.body.alwaysOn : undefined,
    });
    res.status(201).json({ bot: runner.getBotSummary(bot) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/bots/:botId', requireAuth, (req, res) => {
  const bot = store.getBot(req.params.botId);
  if (!bot) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  res.json({ bot: runner.getBotSummary(bot) });
});

app.patch('/api/bots/:botId', requireAuth, (req, res) => {
  try {
    const updated = store.updateBot(req.params.botId, req.body || {});
    res.json({ bot: runner.getBotSummary(updated) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/bots/:botId/reinstall', requireAuth, async (req, res) => {
  try {
    const bot = store.getBot(req.params.botId);
    if (!bot) {
      res.status(404).json({ error: 'Bot server not found.' });
      return;
    }
    runner.stopBot(bot.id, true);
    const templateId = String(req.body?.templateId || bot.templateId) as BotTemplateId;
    const updated = store.reinstallBotTemplate(bot.id, templateId);
    runner.clearLogs(bot.id);
    res.json({ bot: runner.getBotSummary(updated) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/bots/:botId', requireAuth, (req, res) => {
  try {
    const bot = store.getBot(req.params.botId);
    if (!bot) {
      res.status(404).json({ error: 'Bot server not found.' });
      return;
    }
    runner.stopBot(bot.id, true);
    store.deleteBot(bot.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/bots/:botId/whatsapp/reset-session', requireAuth, async (req, res) => {
  try {
    const bot = store.getBot(req.params.botId);
    if (!bot) {
      res.status(404).json({ error: 'Bot server not found.' });
      return;
    }
    runner.stopBot(bot.id, true);
    store.clearWhatsAppSession(bot.id);
    runner.clearPairingCode(bot.id);
    if (req.body?.restart) {
      res.json({ bot: runner.startBot(bot.id) });
      return;
    }
    res.json({ bot: runner.getBotSummary(bot) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// --- Power & Console ---
app.post('/api/bots/:botId/power', requireAuth, async (req, res) => {
  const action = String(req.body?.action || '').toLowerCase();
  try {
    let summary;
    if (action === 'start') {
      summary = runner.startBot(req.params.botId);
    } else if (action === 'stop') {
      summary = runner.stopBot(req.params.botId, false);
    } else if (action === 'kill') {
      summary = runner.stopBot(req.params.botId, true);
    } else if (action === 'restart') {
      summary = await runner.restartBot(req.params.botId);
    } else {
      res.status(400).json({ error: 'Invalid power action.' });
      return;
    }
    res.json({ bot: summary });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/bots/:botId/command', requireAuth, (req, res) => {
  const bot = store.getBot(req.params.botId);
  if (!bot) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  runner.sendCommand(bot.id, String(req.body?.command || ''));
  res.json({ ok: true });
});

app.get('/api/bots/:botId/logs', requireAuth, (req, res) => {
  if (!store.getBot(req.params.botId)) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  res.json({ logs: runner.getLogs(req.params.botId) });
});

app.post('/api/bots/:botId/logs/clear', requireAuth, (req, res) => {
  if (!store.getBot(req.params.botId)) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  runner.clearLogs(req.params.botId);
  res.json({ ok: true });
});

// --- File Manager ---
app.get('/api/bots/:botId/files', requireAuth, (req, res) => {
  const bot = store.getBot(req.params.botId);
  if (!bot) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  try {
    const rel = typeof req.query.path === 'string' ? sanitizeRelativePath(req.query.path) : '';
    const botDir = store.getBotDir(bot.id);
    const targetDir = resolveConfinedPath(botDir, rel);
    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      res.status(404).json({ error: 'Directory not found.' });
      return;
    }
    const entries: FileEntry[] = fs
      .readdirSync(targetDir, { withFileTypes: true })
      .filter((d) => !d.isSymbolicLink())
      .map((dirent) => {
        const full = path.join(targetDir, dirent.name);
        const stat = fs.statSync(full);
        const childRel = rel ? `${rel}/${dirent.name}` : dirent.name;
        return {
          name: dirent.name,
          path: childRel,
          type: (dirent.isDirectory() ? 'directory' : 'file') as FileEntry['type'],
          size: dirent.isDirectory() ? 0 : stat.size,
          modifiedAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
    res.json({ path: rel, entries });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/bots/:botId/file', requireAuth, (req, res) => {
  const bot = store.getBot(req.params.botId);
  if (!bot) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  try {
    const rel = sanitizeRelativePath(String(req.query.path || ''));
    if (!rel) {
      res.status(400).json({ error: 'File path is required.' });
      return;
    }
    const full = resolveConfinedPath(store.getBotDir(bot.id), rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const stat = fs.statSync(full);
    if (stat.size > 1_000_000) {
      res.status(413).json({ error: 'File is larger than 1 MB and cannot be opened in the inline editor.' });
      return;
    }
    res.json({ path: rel, content: fs.readFileSync(full, 'utf8'), size: stat.size });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.put('/api/bots/:botId/file', requireAuth, (req, res) => {
  const bot = store.getBot(req.params.botId);
  if (!bot) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  try {
    const rel = sanitizeRelativePath(String(req.body?.path || ''));
    if (!rel) {
      res.status(400).json({ error: 'File path is required.' });
      return;
    }
    const content = String(req.body?.content ?? '');
    const full = resolveConfinedPath(store.getBotDir(bot.id), rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
    store.recordActivity(bot.id, bot.name, 'File saved', `Updated ${rel}`);
    store.saveActivity();
    res.json({ path: rel, size: Buffer.byteLength(content, 'utf8') });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

const uploadBodyParser = express.json({ limit: '35mb' });

app.post('/api/bots/:botId/upload-files', requireAuth, uploadBodyParser, (req, res) => {
  const bot = store.getBot(req.params.botId);
  if (!bot) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  try {
    const targetSubdir = sanitizeRelativePath(String(req.body?.dirPath || ''));
    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : [];
    if (rawFiles.length === 0 || rawFiles.length > 100) {
      res.status(400).json({ error: 'Upload between 1 and 100 files at a time.' });
      return;
    }
    const botDir = store.getBotDir(bot.id);
    let totalBytes = 0;
    const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
    const uploadedPaths: string[] = [];

    for (const item of rawFiles) {
      const name = String(item?.name || '').replace(/\\/g, '/').split('/').pop() || '';
      const rel = sanitizeRelativePath(targetSubdir ? `${targetSubdir}/${name}` : name);
      if (!rel) continue;
      const base64 = String(item?.contentBase64 || '');
      const buf = Buffer.from(base64, 'base64');
      totalBytes += buf.length;
      if (totalBytes > MAX_TOTAL_BYTES) {
        res.status(413).json({ error: 'Total upload size exceeds the 25 MB limit.' });
        return;
      }
      const dest = resolveConfinedPath(botDir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      uploadedPaths.push(rel);
    }

    store.recordActivity(
      bot.id,
      bot.name,
      'Files uploaded',
      `Uploaded ${uploadedPaths.length} file(s)${targetSubdir ? ` to ${targetSubdir}/` : ''}`
    );
    store.saveActivity();
    res.json({ uploadedCount: uploadedPaths.length, files: uploadedPaths });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/bots/:botId/upload-zip', requireAuth, uploadBodyParser, (req, res) => {
  const bot = store.getBot(req.params.botId);
  if (!bot) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  try {
    const targetSubdir = sanitizeRelativePath(String(req.body?.dirPath || ''));
    const fileName = String(req.body?.fileName || 'bot.zip');
    const contentBase64 = String(req.body?.contentBase64 || '');
    const autoDetectEntry = req.body?.autoDetectEntry !== false;

    if (!contentBase64) {
      res.status(400).json({ error: 'Zip file content is required.' });
      return;
    }

    const zipBuf = Buffer.from(contentBase64, 'base64');
    if (zipBuf.length > 25 * 1024 * 1024) {
      res.status(413).json({ error: 'Zip archive exceeds the 25 MB upload limit.' });
      return;
    }

    const zip = new AdmZip(zipBuf);
    const allEntries = zip.getEntries();
    const usableEntries: Array<{ entry: AdmZip.IZipEntry; normalized: string }> = [];
    let skippedCount = 0;

    for (const entry of allEntries) {
      const rawName = entry.entryName.replace(/\\/g, '/').trim();
      if (!rawName || rawName.startsWith('/') || /^[a-zA-Z]:/.test(rawName)) {
        skippedCount += 1;
        continue;
      }
      const normalized = rawName.replace(/^\/+/, '');
      if (entry.isDirectory || shouldSkipZipEntry(normalized)) {
        skippedCount += 1;
        continue;
      }
      // Reject zip entries containing parent traversal or null bytes immediately
      let safeCheck = '';
      try {
        safeCheck = sanitizeRelativePath(normalized);
      } catch {
        skippedCount += 1;
        continue;
      }
      if (!safeCheck) {
        skippedCount += 1;
        continue;
      }
      usableEntries.push({ entry, normalized: safeCheck });
    }

    if (usableEntries.length === 0) {
      res.status(400).json({ error: 'No extractable bot files found in this zip archive.' });
      return;
    }
    if (usableEntries.length > 1500) {
      res.status(413).json({ error: 'Zip archive contains too many files (max 1,500). Remove node_modules before zipping.' });
      return;
    }

    const commonPrefix = computeCommonZipPrefix(usableEntries.map((item) => item.normalized));
    const botDir = store.getBotDir(bot.id);
    const extractedPaths: string[] = [];
    let totalExtractedBytes = 0;
    const MAX_EXTRACTED_BYTES = 50 * 1024 * 1024;
    let packageJsonMain: string | null = null;

    for (const { entry, normalized } of usableEntries) {
      const stripped = commonPrefix && normalized.startsWith(commonPrefix)
        ? normalized.slice(commonPrefix.length)
        : normalized;
      const rel = sanitizeRelativePath(targetSubdir ? `${targetSubdir}/${stripped}` : stripped);
      if (!rel) {
        skippedCount += 1;
        continue;
      }
      const data = entry.getData();
      totalExtractedBytes += data.length;
      if (totalExtractedBytes > MAX_EXTRACTED_BYTES) {
        res.status(413).json({ error: 'Extracted archive exceeds the 50 MB safety limit.' });
        return;
      }
      const dest = resolveConfinedPath(botDir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, data);
      extractedPaths.push(stripped);

      if (!targetSubdir && stripped === 'package.json') {
        try {
          const parsed = JSON.parse(data.toString('utf8')) as { main?: unknown };
          if (typeof parsed.main === 'string') {
            packageJsonMain = parsed.main;
          }
        } catch {
          // ignore invalid package.json
        }
      }
    }

    let updatedBot = bot;
    let detectedEntryFile: string | null = null;
    if (!targetSubdir && autoDetectEntry) {
      detectedEntryFile = detectBotEntryFile(extractedPaths, packageJsonMain);
      if (detectedEntryFile) {
        const nextRuntime = detectedEntryFile.endsWith('.py') ? 'python' : 'node';
        updatedBot = store.updateBot(bot.id, { entryFile: detectedEntryFile, runtime: nextRuntime });
      }
    }

    store.recordActivity(
      bot.id,
      bot.name,
      'Zip extracted',
      `Extracted ${extractedPaths.length} file(s) from "${fileName}"${detectedEntryFile ? ` (entry: ${detectedEntryFile})` : ''}`
    );
    store.saveActivity();

    res.json({
      extractedCount: extractedPaths.length,
      skippedCount,
      unwrappedFolder: commonPrefix ? commonPrefix.replace(/\/$/, '') : null,
      detectedEntryFile,
      bot: runner.getBotSummary(updatedBot),
    });
  } catch (err) {
    res.status(400).json({ error: `Failed to extract zip: ${(err as Error).message}` });
  }
});

app.post('/api/bots/:botId/mkdir', requireAuth, (req, res) => {
  const bot = store.getBot(req.params.botId);
  if (!bot) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  try {
    const rel = sanitizeRelativePath(String(req.body?.path || ''));
    if (!rel) {
      res.status(400).json({ error: 'Folder path is required.' });
      return;
    }
    const full = resolveConfinedPath(store.getBotDir(bot.id), rel);
    fs.mkdirSync(full, { recursive: true });
    store.recordActivity(bot.id, bot.name, 'Folder created', `Created ${rel}`);
    store.saveActivity();
    res.status(201).json({ path: rel });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/bots/:botId/rename', requireAuth, (req, res) => {
  const bot = store.getBot(req.params.botId);
  if (!bot) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  try {
    const fromRel = sanitizeRelativePath(String(req.body?.from || ''));
    const toRel = sanitizeRelativePath(String(req.body?.to || ''));
    if (!fromRel || !toRel) {
      res.status(400).json({ error: 'Both source and destination paths are required.' });
      return;
    }
    const botDir = store.getBotDir(bot.id);
    const fromFull = resolveConfinedPath(botDir, fromRel);
    const toFull = resolveConfinedPath(botDir, toRel);
    if (!fs.existsSync(fromFull)) {
      res.status(404).json({ error: 'Source file or folder not found.' });
      return;
    }
    fs.mkdirSync(path.dirname(toFull), { recursive: true });
    fs.renameSync(fromFull, toFull);
    store.recordActivity(bot.id, bot.name, 'Renamed', `${fromRel} -> ${toRel}`);
    store.saveActivity();
    res.json({ from: fromRel, to: toRel });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/bots/:botId/file', requireAuth, (req, res) => {
  const bot = store.getBot(req.params.botId);
  if (!bot) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  try {
    const rel = sanitizeRelativePath(String(req.query.path || ''));
    if (!rel) {
      res.status(400).json({ error: 'Cannot delete the server root directory.' });
      return;
    }
    const full = resolveConfinedPath(store.getBotDir(bot.id), rel);
    if (!fs.existsSync(full)) {
      res.status(404).json({ error: 'File or folder not found.' });
      return;
    }
    fs.rmSync(full, { recursive: true, force: true });
    store.recordActivity(bot.id, bot.name, 'Deleted file', `Removed ${rel}`);
    store.saveActivity();
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// --- Packages ---
app.get('/api/bots/:botId/packages', requireAuth, (req, res) => {
  if (!store.getBot(req.params.botId)) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  res.json({ packages: store.readPackages(req.params.botId) });
});

app.post('/api/bots/:botId/packages', requireAuth, async (req, res) => {
  try {
    await runner.installPackage(req.params.botId, String(req.body?.name || ''));
    res.status(201).json({ packages: store.readPackages(req.params.botId) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/bots/:botId/packages/:pkgName(*)', requireAuth, async (req, res) => {
  try {
    await runner.uninstallPackage(req.params.botId, req.params.pkgName);
    res.json({ packages: store.readPackages(req.params.botId) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// --- Backups ---
app.get('/api/bots/:botId/backups', requireAuth, (req, res) => {
  if (!store.getBot(req.params.botId)) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  res.json({ backups: store.listBackups(req.params.botId) });
});

app.post('/api/bots/:botId/backups', requireAuth, (req, res) => {
  try {
    const backup = store.createBackup(req.params.botId, req.body?.name);
    res.status(201).json({ backup });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/bots/:botId/backups/:backupId/restore', requireAuth, (req, res) => {
  try {
    runner.stopBot(req.params.botId, true);
    const backup = store.restoreBackup(req.params.botId, req.params.backupId);
    res.json({ backup });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/bots/:botId/backups/:backupId', requireAuth, (req, res) => {
  try {
    store.deleteBackup(req.params.botId, req.params.backupId);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// --- Schedules ---
app.get('/api/bots/:botId/schedules', requireAuth, (req, res) => {
  if (!store.getBot(req.params.botId)) {
    res.status(404).json({ error: 'Bot server not found.' });
    return;
  }
  res.json({ schedules: store.listSchedules(req.params.botId) });
});

app.post('/api/bots/:botId/schedules', requireAuth, (req, res) => {
  try {
    const action = String(req.body?.action || 'restart') as ScheduleAction;
    if (!['restart', 'backup', 'command'].includes(action)) {
      res.status(400).json({ error: 'Invalid schedule action.' });
      return;
    }
    const schedule = store.createSchedule(req.params.botId, {
      name: String(req.body?.name || ''),
      action,
      command: req.body?.command ? String(req.body.command) : '',
      intervalMinutes: Number(req.body?.intervalMinutes || 60),
      enabled: req.body?.enabled !== false,
    });
    res.status(201).json({ schedule });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.patch('/api/bots/:botId/schedules/:scheduleId', requireAuth, (req, res) => {
  try {
    const schedule = store.updateSchedule(req.params.botId, req.params.scheduleId, req.body || {});
    res.json({ schedule });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/bots/:botId/schedules/:scheduleId', requireAuth, (req, res) => {
  store.deleteSchedule(req.params.botId, req.params.scheduleId);
  res.json({ ok: true });
});

// --- HTTP + WebSocket + Vite ---
async function boot() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/console' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const botId = url.searchParams.get('botId') || '';
    const token = url.searchParams.get('token');

    if (store.getAuthStatus().authRequired && !store.isValidSession(token)) {
      ws.close(1008, 'Authentication required');
      return;
    }
    if (!store.getBot(botId)) {
      ws.close(1008, 'Bot not found');
      return;
    }

    runner.subscribe(botId, ws);
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; command?: string };
        if (msg.type === 'command' && typeof msg.command === 'string') {
          runner.sendCommand(botId, msg.command);
        }
      } catch {
        // ignore malformed frames
      }
    });
    ws.on('close', () => runner.unsubscribe(botId, ws));
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RelayHost panel running on http://0.0.0.0:${PORT}`);
    runner.autoStartAlwaysOnBots();
  });

  const shutdown = () => {
    runner.dispose();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

boot().catch((err) => {
  console.error('Failed to start RelayHost server:', err);
  process.exit(1);
});
