import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityEvent,
  BackupRecord,
  BotPlatform,
  BotRuntime,
  BotServer,
  BotTemplateId,
  EnvVarEntry,
  PackageInfo,
  ScheduleAction,
  ScheduleRecord,
  WhatsAppSessionInfo,
} from '../shared/types';
import {
  isLikelySecretKey,
  resolveConfinedPath,
  slugifyBotId,
  validateEntryFile,
  validateEnvKey,
} from '../shared/panel-logic';
import { getTemplateDefinition, getTemplateFiles } from './templates';

export const DATA_ROOT = path.resolve(process.cwd(), 'data');
export const BOTS_ROOT = path.join(DATA_ROOT, 'bots');
export const BACKUPS_ROOT = path.join(DATA_ROOT, 'backups');
const STATE_FILE = path.join(DATA_ROOT, 'panel-state.json');

export interface StoredBot {
  id: string;
  name: string;
  description: string;
  platform: BotPlatform;
  runtime: BotRuntime;
  templateId: BotTemplateId;
  entryFile: string;
  memoryLimitMb: number;
  cpuLimitPercent: number;
  diskLimitMb: number;
  autoRestart: boolean;
  alwaysOn: boolean;
  avatarUrl: string | null;
  env: EnvVarEntry[];
  createdAt: string;
  updatedAt: string;
}

interface PanelState {
  bots: StoredBot[];
  backups: BackupRecord[];
  schedules: ScheduleRecord[];
  activity: ActivityEvent[];
  adminPasswordHash: string | null;
}

function emptyState(): PanelState {
  return {
    bots: [],
    backups: [],
    schedules: [],
    activity: [],
    adminPasswordHash: null,
  };
}

function ensureDirs(): void {
  fs.mkdirSync(BOTS_ROOT, { recursive: true });
  fs.mkdirSync(BACKUPS_ROOT, { recursive: true });
}

function writeFilesToDir(targetDir: string, files: Record<string, string>): void {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const [relPath, content] of Object.entries(files)) {
    const dest = resolveConfinedPath(targetDir, relPath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content, 'utf8');
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export class PanelStore {
  private state: PanelState;
  private sessions = new Map<string, number>();

  constructor() {
    ensureDirs();
    this.state = this.loadState();
    this.seedDefaultsIfEmpty();
  }

  private loadState(): PanelState {
    if (!fs.existsSync(STATE_FILE)) {
      return emptyState();
    }
    try {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PanelState>;
      const bots: StoredBot[] = Array.isArray(parsed.bots)
        ? parsed.bots.map((b) => ({
            ...b,
            platform: b.platform === 'whatsapp' ? 'whatsapp' : 'discord',
            alwaysOn: typeof b.alwaysOn === 'boolean' ? b.alwaysOn : Boolean(b.autoRestart),
          }))
        : [];
      return {
        bots,
        backups: Array.isArray(parsed.backups) ? parsed.backups : [],
        schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
        activity: Array.isArray(parsed.activity) ? parsed.activity : [],
        adminPasswordHash: typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
      };
    } catch {
      return emptyState();
    }
  }

  private saveState(): void {
    ensureDirs();
    const tmp = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, STATE_FILE);
  }

  private seedDefaultsIfEmpty(): void {
    if (this.state.bots.length > 0) return;

    const now = new Date().toISOString();
    const modBot = this.createBotInternal({
      id: 'nova-mod-01',
      name: 'Nova Moderation',
      description: 'Slash-command moderation bot with warn tracking and live audit logging.',
      templateId: 'discord-js-mod',
      memoryLimitMb: 512,
      cpuLimitPercent: 100,
      diskLimitMb: 2048,
      autoRestart: true,
      alwaysOn: false,
      avatarUrl: '/src/assets/images/bot_avatar_moderation_1798135692742.jpg',
      env: [
        { key: 'DISCORD_TOKEN', value: '', isSecret: true },
        { key: 'CLIENT_ID', value: '', isSecret: false },
        { key: 'BOT_PREFIX', value: '!', isSecret: false },
      ],
      createdAt: now,
    });

    const ticketBot = this.createBotInternal({
      id: 'echo-tickets-02',
      name: 'Echo Tickets',
      description: 'Support ticket queue manager and transcript logger for community servers.',
      templateId: 'discord-js-tickets',
      memoryLimitMb: 256,
      cpuLimitPercent: 50,
      diskLimitMb: 1024,
      autoRestart: false,
      alwaysOn: false,
      avatarUrl: '/src/assets/images/bot_avatar_tickets_1798135693036.jpg',
      env: [
        { key: 'DISCORD_TOKEN', value: '', isSecret: true },
        { key: 'BOT_PREFIX', value: '?', isSecret: false },
      ],
      createdAt: now,
    });

    this.state.schedules.push({
      id: crypto.randomUUID(),
      botId: modBot.id,
      name: 'Nightly Config Snapshot',
      action: 'backup',
      command: '',
      intervalMinutes: 1440,
      enabled: true,
      lastRunAt: null,
      nextRunAt: new Date(Date.now() + 1440 * 60_000).toISOString(),
    });

    this.recordActivity(modBot.id, modBot.name, 'Provisioned', 'Initialized Node.js moderation bot workspace');
    this.recordActivity(ticketBot.id, ticketBot.name, 'Provisioned', 'Initialized support ticket bot workspace');
    this.saveState();
  }

  private createBotInternal(input: {
    id: string;
    name: string;
    description: string;
    templateId: BotTemplateId;
    memoryLimitMb: number;
    cpuLimitPercent: number;
    diskLimitMb: number;
    autoRestart: boolean;
    alwaysOn: boolean;
    avatarUrl: string | null;
    env: EnvVarEntry[];
    createdAt: string;
  }): StoredBot {
    const template = getTemplateDefinition(input.templateId);
    const bot: StoredBot = {
      id: input.id,
      name: input.name,
      description: input.description,
      platform: template.platform,
      runtime: template.runtime,
      templateId: template.id,
      entryFile: template.entryFile,
      memoryLimitMb: input.memoryLimitMb,
      cpuLimitPercent: input.cpuLimitPercent,
      diskLimitMb: input.diskLimitMb,
      autoRestart: input.autoRestart,
      alwaysOn: input.alwaysOn,
      avatarUrl: input.avatarUrl,
      env: input.env,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
    };
    const botDir = this.getBotDir(bot.id);
    writeFilesToDir(botDir, getTemplateFiles(template.id, bot.name));
    this.state.bots.push(bot);
    return bot;
  }

  getAuthStatus(): { authRequired: boolean; authConfiguredViaEnv: boolean; authClaimed: boolean } {
    const envPass = (process.env.PANEL_ADMIN_PASSWORD || '').trim();
    const authConfiguredViaEnv = envPass.length > 0;
    const authClaimed = Boolean(this.state.adminPasswordHash);
    return {
      authRequired: authConfiguredViaEnv || authClaimed,
      authConfiguredViaEnv,
      authClaimed,
    };
  }

  claimAdminPassword(password: string): string {
    const status = this.getAuthStatus();
    if (status.authConfiguredViaEnv) {
      throw new Error('Admin password is already configured via PANEL_ADMIN_PASSWORD environment variable.');
    }
    if (status.authClaimed) {
      throw new Error('Admin password has already been claimed.');
    }
    if (password.trim().length < 6) {
      throw new Error('Admin password must be at least 6 characters.');
    }
    this.state.adminPasswordHash = hashPassword(password);
    this.saveState();
    return this.createSession();
  }

  disableClaimedPassword(currentPassword: string): void {
    const status = this.getAuthStatus();
    if (status.authConfiguredViaEnv) {
      throw new Error('Cannot disable password configured via PANEL_ADMIN_PASSWORD environment variable.');
    }
    if (!this.verifyAdminPassword(currentPassword)) {
      throw new Error('Current password is incorrect.');
    }
    this.state.adminPasswordHash = null;
    this.sessions.clear();
    this.saveState();
  }

  verifyAdminPassword(password: string): boolean {
    const envPass = (process.env.PANEL_ADMIN_PASSWORD || '').trim();
    if (envPass.length > 0) {
      const a = Buffer.from(password, 'utf8');
      const b = Buffer.from(envPass, 'utf8');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    }
    if (!this.state.adminPasswordHash) return false;
    return verifyPassword(password, this.state.adminPasswordHash);
  }

  createSession(): string {
    const token = crypto.randomBytes(32).toString('hex');
    this.sessions.set(token, Date.now() + 7 * 24 * 60 * 60 * 1000);
    return token;
  }

  isValidSession(token: string | undefined | null): boolean {
    if (!token) return false;
    const expires = this.sessions.get(token);
    if (!expires) return false;
    if (Date.now() > expires) {
      this.sessions.delete(token);
      return false;
    }
    return true;
  }

  revokeSession(token: string | undefined | null): void {
    if (token) this.sessions.delete(token);
  }

  listBots(): StoredBot[] {
    return [...this.state.bots];
  }

  getBot(botId: string): StoredBot | undefined {
    return this.state.bots.find((b) => b.id === botId);
  }

  getBotDir(botId: string): string {
    return resolveConfinedPath(BOTS_ROOT, botId);
  }

  getBotBackupDir(botId: string): string {
    return resolveConfinedPath(BACKUPS_ROOT, botId);
  }

  createBot(input: {
    name: string;
    description?: string;
    templateId: BotTemplateId;
    memoryLimitMb?: number;
    cpuLimitPercent?: number;
    diskLimitMb?: number;
    autoRestart?: boolean;
    alwaysOn?: boolean;
  }): StoredBot {
    const name = input.name.trim();
    if (name.length < 2 || name.length > 48) {
      throw new Error('Bot name must be between 2 and 48 characters.');
    }
    const template = getTemplateDefinition(input.templateId);
    const defaultEnv: EnvVarEntry[] =
      template.platform === 'whatsapp'
        ? template.id === 'whatsapp-cloud-api'
          ? [
              { key: 'WHATSAPP_TOKEN', value: '', isSecret: true },
              { key: 'PHONE_NUMBER_ID', value: '', isSecret: false },
              { key: 'BOT_PREFIX', value: '!', isSecret: false },
            ]
          : [
              { key: 'WA_PHONE_NUMBER', value: '', isSecret: false },
              { key: 'BOT_PREFIX', value: '!', isSecret: false },
            ]
        : [
            { key: 'DISCORD_TOKEN', value: '', isSecret: true },
            { key: 'BOT_PREFIX', value: '!', isSecret: false },
          ];
    const alwaysOn = Boolean(input.alwaysOn ?? (template.platform === 'whatsapp'));
    const suffix = crypto.randomBytes(2).toString('hex');
    const id = slugifyBotId(name, suffix);
    const bot = this.createBotInternal({
      id,
      name,
      description:
        (input.description || '').trim().slice(0, 200) ||
        (template.platform === 'whatsapp' ? '24/7 WhatsApp bot instance.' : 'Discord bot server instance.'),
      templateId: input.templateId,
      memoryLimitMb: Math.min(4096, Math.max(128, Math.round(Number(input.memoryLimitMb) || 512))),
      cpuLimitPercent: Math.min(400, Math.max(25, Math.round(Number(input.cpuLimitPercent) || 100))),
      diskLimitMb: Math.min(10240, Math.max(256, Math.round(Number(input.diskLimitMb) || 2048))),
      autoRestart: Boolean(input.autoRestart ?? true) || alwaysOn,
      alwaysOn,
      avatarUrl: null,
      env: defaultEnv,
      createdAt: new Date().toISOString(),
    });
    this.recordActivity(bot.id, bot.name, 'Created', `Created from template "${template.name}"`);
    this.saveState();
    return bot;
  }

  updateBot(
    botId: string,
    patch: Partial<
      Pick<
        StoredBot,
        'name' | 'description' | 'platform' | 'runtime' | 'entryFile' | 'memoryLimitMb' | 'cpuLimitPercent' | 'diskLimitMb' | 'autoRestart' | 'alwaysOn' | 'env'
      >
    >
  ): StoredBot {
    const bot = this.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');

    if (typeof patch.name === 'string') {
      const name = patch.name.trim();
      if (name.length < 2 || name.length > 48) {
        throw new Error('Bot name must be between 2 and 48 characters.');
      }
      bot.name = name;
    }
    if (typeof patch.description === 'string') {
      bot.description = patch.description.trim().slice(0, 200);
    }
    if (patch.platform === 'discord' || patch.platform === 'whatsapp') {
      bot.platform = patch.platform;
    }
    if (patch.runtime === 'node' || patch.runtime === 'python') {
      bot.runtime = patch.runtime;
    }
    if (typeof patch.entryFile === 'string') {
      const entry = patch.entryFile.trim();
      if (!validateEntryFile(entry)) {
        throw new Error('Invalid entry file path.');
      }
      bot.entryFile = entry;
    }
    if (typeof patch.memoryLimitMb === 'number' && Number.isFinite(patch.memoryLimitMb)) {
      bot.memoryLimitMb = Math.min(4096, Math.max(128, Math.round(patch.memoryLimitMb)));
    }
    if (typeof patch.cpuLimitPercent === 'number' && Number.isFinite(patch.cpuLimitPercent)) {
      bot.cpuLimitPercent = Math.min(400, Math.max(25, Math.round(patch.cpuLimitPercent)));
    }
    if (typeof patch.diskLimitMb === 'number' && Number.isFinite(patch.diskLimitMb)) {
      bot.diskLimitMb = Math.min(10240, Math.max(256, Math.round(patch.diskLimitMb)));
    }
    if (typeof patch.autoRestart === 'boolean') {
      bot.autoRestart = patch.autoRestart;
    }
    if (typeof patch.alwaysOn === 'boolean') {
      bot.alwaysOn = patch.alwaysOn;
      if (patch.alwaysOn) bot.autoRestart = true;
    }
    if (Array.isArray(patch.env)) {
      const sanitized: EnvVarEntry[] = [];
      const seen = new Set<string>();
      for (const item of patch.env) {
        const key = String(item?.key || '').trim().toUpperCase();
        if (!validateEnvKey(key)) {
          throw new Error(`Invalid environment variable key: "${key}"`);
        }
        if (seen.has(key)) continue;
        seen.add(key);
        sanitized.push({
          key,
          value: String(item?.value ?? ''),
          isSecret: Boolean(item?.isSecret || isLikelySecretKey(key)),
        });
      }
      bot.env = sanitized;
    }

    bot.updatedAt = new Date().toISOString();
    this.recordActivity(bot.id, bot.name, 'Settings updated', 'Saved configuration changes');
    this.saveState();
    return bot;
  }

  reinstallBotTemplate(botId: string, templateId: BotTemplateId): StoredBot {
    const bot = this.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const template = getTemplateDefinition(templateId);
    const botDir = this.getBotDir(bot.id);
    if (fs.existsSync(botDir)) {
      for (const entry of fs.readdirSync(botDir)) {
        if (entry === 'node_modules') continue;
        fs.rmSync(path.join(botDir, entry), { recursive: true, force: true });
      }
    }
    writeFilesToDir(botDir, getTemplateFiles(template.id, bot.name));
    bot.platform = template.platform;
    bot.runtime = template.runtime;
    bot.templateId = template.id;
    bot.entryFile = template.entryFile;
    bot.updatedAt = new Date().toISOString();
    this.recordActivity(bot.id, bot.name, 'Reinstalled', `Reinstalled template "${template.name}"`);
    this.saveState();
    return bot;
  }

  getWhatsAppSessionInfo(botId: string, pairingCode: string | null = null): WhatsAppSessionInfo {
    const authDir = resolveConfinedPath(this.getBotDir(botId), 'auth_info');
    if (!fs.existsSync(authDir)) {
      return { authDirExists: false, credsPresent: false, sessionFileCount: 0, pairingCode };
    }
    const entries = fs.readdirSync(authDir).filter((name) => name !== '.keep');
    return {
      authDirExists: true,
      credsPresent: fs.existsSync(path.join(authDir, 'creds.json')),
      sessionFileCount: entries.length,
      pairingCode,
    };
  }

  clearWhatsAppSession(botId: string): void {
    const bot = this.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const authDir = resolveConfinedPath(this.getBotDir(botId), 'auth_info');
    if (fs.existsSync(authDir)) {
      for (const entry of fs.readdirSync(authDir)) {
        if (entry === '.keep') continue;
        fs.rmSync(path.join(authDir, entry), { recursive: true, force: true });
      }
    } else {
      fs.mkdirSync(authDir, { recursive: true });
    }
    this.recordActivity(bot.id, bot.name, 'Session reset', 'Cleared WhatsApp auth_info/ credentials');
    this.saveState();
  }

  deleteBot(botId: string): void {
    const bot = this.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const botDir = this.getBotDir(botId);
    const backupDir = this.getBotBackupDir(botId);
    if (fs.existsSync(botDir)) fs.rmSync(botDir, { recursive: true, force: true });
    if (fs.existsSync(backupDir)) fs.rmSync(backupDir, { recursive: true, force: true });
    this.state.bots = this.state.bots.filter((b) => b.id !== botId);
    this.state.backups = this.state.backups.filter((b) => b.botId !== botId);
    this.state.schedules = this.state.schedules.filter((s) => s.botId !== botId);
    this.recordActivity(null, bot.name, 'Deleted', 'Removed bot server and workspace files');
    this.saveState();
  }

  computeBotDiskStats(botId: string): { sizeBytes: number; fileCount: number } {
    const botDir = this.getBotDir(botId);
    if (!fs.existsSync(botDir)) return { sizeBytes: 0, fileCount: 0 };
    return walkStats(botDir);
  }

  readPackages(botId: string): PackageInfo[] {
    const bot = this.getBot(botId);
    if (!bot) return [];
    const botDir = this.getBotDir(botId);
    if (bot.runtime === 'python') {
      const reqPath = resolveConfinedPath(botDir, 'requirements.txt');
      if (!fs.existsSync(reqPath)) return [];
      return fs
        .readFileSync(reqPath, 'utf8')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#'))
        .map((line) => {
          const match = line.match(/^([a-zA-Z0-9._-]+)(.*)$/);
          return {
            name: match ? match[1] : line,
            version: match && match[2] ? match[2].trim() : 'latest',
            isDev: false,
          };
        });
    }
    const pkgPath = resolveConfinedPath(botDir, 'package.json');
    if (!fs.existsSync(pkgPath)) return [];
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const result: PackageInfo[] = [];
      for (const [name, version] of Object.entries(pkg.dependencies || {})) {
        result.push({ name, version: String(version), isDev: false });
      }
      for (const [name, version] of Object.entries(pkg.devDependencies || {})) {
        result.push({ name, version: String(version), isDev: true });
      }
      return result.sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return [];
    }
  }

  listBackups(botId: string): BackupRecord[] {
    return this.state.backups
      .filter((b) => b.botId === botId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  createBackup(botId: string, name?: string): BackupRecord {
    const bot = this.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const botDir = this.getBotDir(botId);
    const backupId = `bkp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const backupRoot = this.getBotBackupDir(botId);
    const targetDir = resolveConfinedPath(backupRoot, backupId);
    fs.mkdirSync(targetDir, { recursive: true });
    copyTreeExcludingNodeModules(botDir, targetDir);
    const stats = walkStats(targetDir);
    const record: BackupRecord = {
      id: backupId,
      botId,
      name: (name || '').trim().slice(0, 64) || `Snapshot ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
      createdAt: new Date().toISOString(),
      sizeBytes: stats.sizeBytes,
      fileCount: stats.fileCount,
    };
    this.state.backups.unshift(record);
    this.recordActivity(bot.id, bot.name, 'Backup created', `Saved "${record.name}" (${stats.fileCount} files)`);
    this.saveState();
    return record;
  }

  restoreBackup(botId: string, backupId: string): BackupRecord {
    const bot = this.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const record = this.state.backups.find((b) => b.botId === botId && b.id === backupId);
    if (!record) throw new Error('Backup not found.');
    const sourceDir = resolveConfinedPath(this.getBotBackupDir(botId), backupId);
    if (!fs.existsSync(sourceDir)) throw new Error('Backup archive missing on disk.');
    const botDir = this.getBotDir(botId);
    if (fs.existsSync(botDir)) {
      for (const entry of fs.readdirSync(botDir)) {
        if (entry === 'node_modules') continue;
        fs.rmSync(path.join(botDir, entry), { recursive: true, force: true });
      }
    }
    copyTreeExcludingNodeModules(sourceDir, botDir);
    this.recordActivity(bot.id, bot.name, 'Backup restored', `Restored "${record.name}"`);
    this.saveState();
    return record;
  }

  deleteBackup(botId: string, backupId: string): void {
    const record = this.state.backups.find((b) => b.botId === botId && b.id === backupId);
    if (!record) throw new Error('Backup not found.');
    const targetDir = resolveConfinedPath(this.getBotBackupDir(botId), backupId);
    if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true });
    this.state.backups = this.state.backups.filter((b) => !(b.botId === botId && b.id === backupId));
    const bot = this.getBot(botId);
    if (bot) {
      this.recordActivity(bot.id, bot.name, 'Backup deleted', `Deleted "${record.name}"`);
    }
    this.saveState();
  }

  listSchedules(botId?: string): ScheduleRecord[] {
    const items = botId ? this.state.schedules.filter((s) => s.botId === botId) : this.state.schedules;
    return [...items].sort((a, b) => a.nextRunAt.localeCompare(b.nextRunAt));
  }

  createSchedule(
    botId: string,
    input: { name: string; action: ScheduleAction; command?: string; intervalMinutes: number; enabled?: boolean }
  ): ScheduleRecord {
    const bot = this.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const name = input.name.trim();
    if (!name || name.length > 64) throw new Error('Schedule name is required.');
    const interval = Math.min(10080, Math.max(1, Math.round(Number(input.intervalMinutes) || 60)));
    const record: ScheduleRecord = {
      id: crypto.randomUUID(),
      botId,
      name,
      action: input.action,
      command: input.action === 'command' ? String(input.command || '').trim().slice(0, 120) : '',
      intervalMinutes: interval,
      enabled: Boolean(input.enabled ?? true),
      lastRunAt: null,
      nextRunAt: new Date(Date.now() + interval * 60_000).toISOString(),
    };
    this.state.schedules.push(record);
    this.recordActivity(bot.id, bot.name, 'Schedule added', `Added "${record.name}"`);
    this.saveState();
    return record;
  }

  updateSchedule(
    botId: string,
    scheduleId: string,
    patch: Partial<Pick<ScheduleRecord, 'enabled' | 'name' | 'intervalMinutes' | 'command'>>
  ): ScheduleRecord {
    const schedule = this.state.schedules.find((s) => s.botId === botId && s.id === scheduleId);
    if (!schedule) throw new Error('Schedule not found.');
    if (typeof patch.enabled === 'boolean') schedule.enabled = patch.enabled;
    if (typeof patch.name === 'string' && patch.name.trim()) schedule.name = patch.name.trim().slice(0, 64);
    if (typeof patch.command === 'string') schedule.command = patch.command.trim().slice(0, 120);
    if (typeof patch.intervalMinutes === 'number' && Number.isFinite(patch.intervalMinutes)) {
      schedule.intervalMinutes = Math.min(10080, Math.max(1, Math.round(patch.intervalMinutes)));
      schedule.nextRunAt = new Date(Date.now() + schedule.intervalMinutes * 60_000).toISOString();
    }
    this.saveState();
    return schedule;
  }

  markScheduleExecuted(scheduleId: string): void {
    const schedule = this.state.schedules.find((s) => s.id === scheduleId);
    if (!schedule) return;
    schedule.lastRunAt = new Date().toISOString();
    schedule.nextRunAt = new Date(Date.now() + schedule.intervalMinutes * 60_000).toISOString();
    this.saveState();
  }

  deleteSchedule(botId: string, scheduleId: string): void {
    this.state.schedules = this.state.schedules.filter((s) => !(s.botId === botId && s.id === scheduleId));
    this.saveState();
  }

  recordActivity(botId: string | null, botName: string, action: string, detail: string): void {
    this.state.activity.unshift({
      id: crypto.randomUUID(),
      botId,
      botName,
      action,
      detail,
      ts: new Date().toISOString(),
    });
    if (this.state.activity.length > 100) {
      this.state.activity.length = 100;
    }
  }

  saveActivity(): void {
    this.saveState();
  }

  listActivity(botId?: string): ActivityEvent[] {
    const list = botId ? this.state.activity.filter((a) => a.botId === botId) : this.state.activity;
    return list.slice(0, 30);
  }
}

function walkStats(dir: string): { sizeBytes: number; fileCount: number } {
  let sizeBytes = 0;
  let fileCount = 0;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') {
        const sub = walkStats(full);
        sizeBytes += sub.sizeBytes;
        fileCount += sub.fileCount;
      } else {
        const sub = walkStats(full);
        sizeBytes += sub.sizeBytes;
        fileCount += sub.fileCount;
      }
    } else if (entry.isFile()) {
      sizeBytes += fs.statSync(full).size;
      fileCount += 1;
    }
  }
  return { sizeBytes, fileCount };
}

function copyTreeExcludingNodeModules(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.isSymbolicLink()) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyTreeExcludingNodeModules(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export type HydrateBot = BotServer;
