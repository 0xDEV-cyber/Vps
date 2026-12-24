import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import type { WebSocket } from 'ws';
import type {
  BotMetrics,
  BotServerSummary,
  BotStatus,
  ConsoleLogLine,
  WsServerMessage,
} from '../shared/types';
import {
  buildBotEnvironment,
  computeRestartBackoffMs,
  extractPairingCodeFromLine,
  redactTokensFromText,
  resolveConfinedPath,
  validateEntryFile,
  validatePackageName,
} from '../shared/panel-logic';
import type { PanelStore, StoredBot } from './store';

interface RuntimeInstance {
  status: BotStatus;
  proc: ChildProcess | null;
  startedAt: number | null;
  lastExitCode: number | null;
  manualStop: boolean;
  consecutiveFailures: number;
  restartTimer: NodeJS.Timeout | null;
  nextRestartAt: number | null;
  pairingCode: string | null;
  logs: ConsoleLogLine[];
  nextLogId: number;
  metrics: BotMetrics;
  prevCpuTicks: number | null;
  prevSampleAt: number | null;
  stdoutBuffer: string;
  stderrBuffer: string;
}

const MAX_LOG_LINES = 500;
const MAX_HISTORY_POINTS = 30;

function detectPython(): { available: boolean; version: string | null } {
  try {
    const res = spawnSync('python3', ['--version'], { encoding: 'utf8', timeout: 2500 });
    if (res.status === 0) {
      return { available: true, version: (res.stdout || res.stderr).trim().replace(/^Python\s+/i, '') };
    }
  } catch {
    // python3 unavailable
  }
  return { available: false, version: null };
}

function readLinuxProcStats(pid: number): { rssMb: number; cpuTicks: number } | null {
  try {
    const statm = fs.readFileSync(`/proc/${pid}/statm`, 'utf8').trim().split(/\s+/);
    const rssPages = Number(statm[1] || 0);
    const rssMb = (rssPages * 4096) / (1024 * 1024);
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const closeParen = stat.lastIndexOf(')');
    const fields = stat.slice(closeParen + 2).split(/\s+/);
    const utime = Number(fields[11] || 0);
    const stime = Number(fields[12] || 0);
    return { rssMb, cpuTicks: utime + stime };
  } catch {
    return null;
  }
}

export class BotRunner {
  private instances = new Map<string, RuntimeInstance>();
  private subscribers = new Map<string, Set<WebSocket>>();
  private metricsTimer: NodeJS.Timeout;
  private schedulerTimer: NodeJS.Timeout;
  readonly pythonInfo = detectPython();

  constructor(private readonly store: PanelStore) {
    this.metricsTimer = setInterval(() => this.sampleMetrics(), 2000);
    this.schedulerTimer = setInterval(() => this.checkSchedules(), 15000);
  }

  autoStartAlwaysOnBots(): void {
    for (const bot of this.store.listBots()) {
      if (!bot.alwaysOn) continue;
      try {
        this.appendLog(bot.id, 'system', '[supervisor] 24/7 Always-On enabled — auto-starting on panel boot...');
        this.startBot(bot.id);
      } catch (err) {
        this.appendLog(bot.id, 'stderr', `[supervisor] Auto-start failed: ${(err as Error).message}`);
      }
    }
  }

  clearPairingCode(botId: string): void {
    const inst = this.getOrCreateInstance(botId);
    inst.pairingCode = null;
  }

  dispose(): void {
    clearInterval(this.metricsTimer);
    clearInterval(this.schedulerTimer);
    for (const [botId, inst] of this.instances.entries()) {
      inst.manualStop = true;
      if (inst.restartTimer) {
        clearTimeout(inst.restartTimer);
        inst.restartTimer = null;
      }
      if (inst.proc && inst.proc.pid) {
        try {
          inst.proc.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
      this.subscribers.delete(botId);
    }
  }

  private getOrCreateInstance(botId: string): RuntimeInstance {
    let inst = this.instances.get(botId);
    if (!inst) {
      const diskStats = this.store.computeBotDiskStats(botId);
      inst = {
        status: 'offline',
        proc: null,
        startedAt: null,
        lastExitCode: null,
        manualStop: false,
        consecutiveFailures: 0,
        restartTimer: null,
        nextRestartAt: null,
        pairingCode: null,
        logs: [],
        nextLogId: 1,
        metrics: {
          cpuPercent: 0,
          memoryMb: 0,
          diskMb: Number((diskStats.sizeBytes / (1024 * 1024)).toFixed(2)),
          diskBytes: diskStats.sizeBytes,
          uptimeSeconds: 0,
          pid: null,
          lastExitCode: null,
          restartCount: 0,
          lastRestartAt: null,
          nextRestartInSec: null,
          history: [],
        },
        prevCpuTicks: null,
        prevSampleAt: null,
        stdoutBuffer: '',
        stderrBuffer: '',
      };
      this.instances.set(botId, inst);
    }
    return inst;
  }

  getBotSummary(bot: StoredBot): BotServerSummary {
    const inst = this.getOrCreateInstance(bot.id);
    const diskStats = this.store.computeBotDiskStats(bot.id);
    const uptimeSeconds = inst.startedAt ? Math.floor((Date.now() - inst.startedAt) / 1000) : 0;
    const nextRestartInSec =
      inst.nextRestartAt && inst.nextRestartAt > Date.now()
        ? Math.ceil((inst.nextRestartAt - Date.now()) / 1000)
        : null;
    const metrics: BotMetrics = {
      ...inst.metrics,
      diskMb: Number((diskStats.sizeBytes / (1024 * 1024)).toFixed(2)),
      diskBytes: diskStats.sizeBytes,
      uptimeSeconds,
      nextRestartInSec,
    };
    return {
      ...bot,
      status: inst.status,
      metrics,
      fileCount: diskStats.fileCount,
      backupCount: this.store.listBackups(bot.id).length,
      scheduleCount: this.store.listSchedules(bot.id).length,
      packageCount: this.store.readPackages(bot.id).length,
      whatsappSession:
        bot.platform === 'whatsapp'
          ? this.store.getWhatsAppSessionInfo(bot.id, inst.pairingCode)
          : undefined,
    };
  }

  getLogs(botId: string): ConsoleLogLine[] {
    return [...this.getOrCreateInstance(botId).logs];
  }

  clearLogs(botId: string): void {
    const inst = this.getOrCreateInstance(botId);
    inst.logs = [];
    this.broadcast(botId, { type: 'cleared', botId });
  }

  getActiveBotCount(): number {
    let count = 0;
    for (const inst of this.instances.values()) {
      if (inst.status === 'running' || inst.status === 'starting') count += 1;
    }
    return count;
  }

  subscribe(botId: string, ws: WebSocket): void {
    let set = this.subscribers.get(botId);
    if (!set) {
      set = new Set();
      this.subscribers.set(botId, set);
    }
    set.add(ws);
    const inst = this.getOrCreateInstance(botId);
    const uptimeSeconds = inst.startedAt ? Math.floor((Date.now() - inst.startedAt) / 1000) : 0;
    this.send(ws, {
      type: 'init',
      botId,
      status: inst.status,
      metrics: { ...inst.metrics, uptimeSeconds },
      logs: [...inst.logs],
    });
  }

  unsubscribe(botId: string, ws: WebSocket): void {
    const set = this.subscribers.get(botId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) this.subscribers.delete(botId);
    }
  }

  private send(ws: WebSocket, msg: WsServerMessage): void {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private broadcast(botId: string, msg: WsServerMessage): void {
    const set = this.subscribers.get(botId);
    if (!set) return;
    const payload = JSON.stringify(msg);
    for (const ws of set) {
      if (ws.readyState === ws.OPEN) {
        ws.send(payload);
      }
    }
  }

  private appendLog(botId: string, stream: ConsoleLogLine['stream'], rawText: string): void {
    const bot = this.store.getBot(botId);
    const safeText = bot ? redactTokensFromText(rawText, bot.env) : rawText;
    const inst = this.getOrCreateInstance(botId);
    if (bot?.platform === 'whatsapp' && stream === 'stdout') {
      const code = extractPairingCodeFromLine(safeText);
      if (code) {
        inst.pairingCode = code;
      }
    }
    const line: ConsoleLogLine = {
      id: inst.nextLogId++,
      ts: new Date().toISOString(),
      stream,
      text: safeText,
    };
    inst.logs.push(line);
    if (inst.logs.length > MAX_LOG_LINES) {
      inst.logs.splice(0, inst.logs.length - MAX_LOG_LINES);
    }
    this.broadcast(botId, { type: 'log', botId, line });
  }

  private pushBufferedOutput(botId: string, stream: 'stdout' | 'stderr', chunk: Buffer): void {
    const inst = this.getOrCreateInstance(botId);
    const text = chunk.toString('utf8');
    if (stream === 'stdout') {
      inst.stdoutBuffer += text;
      const lines = inst.stdoutBuffer.split(/\r?\n/);
      inst.stdoutBuffer = lines.pop() ?? '';
      for (const line of lines) this.appendLog(botId, 'stdout', line);
    } else {
      inst.stderrBuffer += text;
      const lines = inst.stderrBuffer.split(/\r?\n/);
      inst.stderrBuffer = lines.pop() ?? '';
      for (const line of lines) this.appendLog(botId, 'stderr', line);
    }
  }

  startBot(botId: string): BotServerSummary {
    const bot = this.store.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const inst = this.getOrCreateInstance(botId);
    if (inst.proc && (inst.status === 'running' || inst.status === 'starting')) {
      return this.getBotSummary(bot);
    }

    if (!validateEntryFile(bot.entryFile)) {
      throw new Error(`Invalid entry file "${bot.entryFile}".`);
    }

    const botDir = this.store.getBotDir(botId);
    const entryFull = resolveConfinedPath(botDir, bot.entryFile);
    if (!fs.existsSync(entryFull)) {
      throw new Error(`Entry file "${bot.entryFile}" does not exist in this server.`);
    }

    if (bot.runtime === 'python' && !this.pythonInfo.available) {
      throw new Error('Python 3 is not installed on this host.');
    }

    if (inst.restartTimer) {
      clearTimeout(inst.restartTimer);
      inst.restartTimer = null;
      inst.nextRestartAt = null;
    }
    inst.manualStop = false;
    inst.status = 'starting';
    inst.prevCpuTicks = null;
    inst.prevSampleAt = null;
    inst.stdoutBuffer = '';
    inst.stderrBuffer = '';
    this.broadcastStatus(botId, inst);

    const cmd = bot.runtime === 'python' ? 'python3' : process.execPath;
    const args = bot.runtime === 'python' ? ['-u', bot.entryFile] : [bot.entryFile];
    const safeEnv = buildBotEnvironment(process.env, botDir, bot.env);

    this.appendLog(botId, 'system', `[panel] Starting process: ${bot.runtime === 'python' ? 'python3' : 'node'} ${bot.entryFile}`);

    const proc = spawn(cmd, args, {
      cwd: botDir,
      env: safeEnv,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    inst.proc = proc;
    inst.startedAt = Date.now();
    inst.metrics.pid = proc.pid ?? null;
    inst.status = 'running';
    this.broadcastStatus(botId, inst);
    this.store.recordActivity(bot.id, bot.name, 'Started', `Launched ${bot.runtime} process (PID ${proc.pid})`);
    this.store.saveActivity();

    proc.stdout?.on('data', (chunk: Buffer) => this.pushBufferedOutput(botId, 'stdout', chunk));
    proc.stderr?.on('data', (chunk: Buffer) => this.pushBufferedOutput(botId, 'stderr', chunk));

    proc.on('error', (err) => {
      this.appendLog(botId, 'stderr', `[panel] Failed to spawn process: ${err.message}`);
      inst.status = 'crashed';
      inst.proc = null;
      inst.startedAt = null;
      inst.metrics.pid = null;
      inst.metrics.cpuPercent = 0;
      inst.metrics.memoryMb = 0;
      this.broadcastStatus(botId, inst);
    });

    proc.on('exit', (code, signal) => {
      if (inst.stdoutBuffer) {
        this.appendLog(botId, 'stdout', inst.stdoutBuffer);
        inst.stdoutBuffer = '';
      }
      if (inst.stderrBuffer) {
        this.appendLog(botId, 'stderr', inst.stderrBuffer);
        inst.stderrBuffer = '';
      }
      inst.proc = null;
      inst.startedAt = null;
      inst.metrics.pid = null;
      inst.metrics.cpuPercent = 0;
      inst.metrics.memoryMb = 0;
      inst.metrics.uptimeSeconds = 0;
      inst.lastExitCode = code;
      inst.metrics.lastExitCode = code;

      if (inst.manualStop) {
        inst.status = 'offline';
        this.appendLog(botId, 'system', `[panel] Server stopped (${signal || `exit ${code ?? 0}`}).`);
      } else {
        inst.status = code === 0 ? 'offline' : 'crashed';
        this.appendLog(
          botId,
          code === 0 ? 'system' : 'stderr',
          `[panel] Process exited with code ${code ?? 'null'}${signal ? ` (${signal})` : ''}.`
        );
        const latestBot = this.store.getBot(botId);
        const shouldRecover = latestBot && (latestBot.alwaysOn || (latestBot.autoRestart && code !== 0));
        if (shouldRecover) {
          const delayMs = computeRestartBackoffMs(inst.consecutiveFailures);
          inst.consecutiveFailures += 1;
          inst.metrics.restartCount += 1;
          inst.metrics.lastRestartAt = new Date().toISOString();
          inst.nextRestartAt = Date.now() + delayMs;
          this.appendLog(
            botId,
            'system',
            `[supervisor] ${latestBot.alwaysOn ? '24/7 Always-On' : 'Auto-restart'} active — restarting in ${Math.round(delayMs / 1000)}s (attempt #${inst.metrics.restartCount})...`
          );
          inst.restartTimer = setTimeout(() => {
            inst.restartTimer = null;
            inst.nextRestartAt = null;
            const current = this.instances.get(botId);
            if (current && !current.manualStop && !current.proc) {
              try {
                this.startBot(botId);
              } catch (err) {
                this.appendLog(botId, 'stderr', `[supervisor] Restart failed: ${(err as Error).message}`);
              }
            }
          }, delayMs);
        }
      }
      this.broadcastStatus(botId, inst);
    });

    return this.getBotSummary(bot);
  }

  stopBot(botId: string, force: boolean = false): BotServerSummary {
    const bot = this.store.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const inst = this.getOrCreateInstance(botId);
    inst.manualStop = true;
    if (inst.restartTimer) {
      clearTimeout(inst.restartTimer);
      inst.restartTimer = null;
      inst.nextRestartAt = null;
    }
    inst.consecutiveFailures = 0;
    if (!inst.proc) {
      inst.status = 'offline';
      this.broadcastStatus(botId, inst);
      return this.getBotSummary(bot);
    }

    inst.status = 'stopping';
    this.broadcastStatus(botId, inst);
    this.appendLog(botId, 'system', force ? '[panel] Sending SIGKILL...' : '[panel] Sending SIGTERM...');
    const targetProc = inst.proc;
    targetProc.kill(force ? 'SIGKILL' : 'SIGTERM');
    this.store.recordActivity(bot.id, bot.name, force ? 'Killed' : 'Stopped', 'Sent stop signal to bot process');
    this.store.saveActivity();

    if (!force) {
      setTimeout(() => {
        if (inst.proc === targetProc) {
          this.appendLog(botId, 'system', '[panel] Graceful stop timed out — sending SIGKILL.');
          targetProc.kill('SIGKILL');
        }
      }, 4500);
    }
    return this.getBotSummary(bot);
  }

  async restartBot(botId: string): Promise<BotServerSummary> {
    const bot = this.store.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const inst = this.getOrCreateInstance(botId);
    if (inst.proc) {
      await new Promise<void>((resolve) => {
        const proc = inst.proc!;
        proc.once('exit', () => resolve());
        this.stopBot(botId, false);
        setTimeout(() => resolve(), 5000);
      });
    }
    return this.startBot(botId);
  }

  sendCommand(botId: string, command: string): void {
    const inst = this.getOrCreateInstance(botId);
    const trimmed = command.trim();
    if (!trimmed) return;
    this.appendLog(botId, 'stdin', `> ${trimmed}`);
    if (!inst.proc || !inst.proc.stdin || inst.proc.killed) {
      this.appendLog(botId, 'system', '[panel] Server is offline. Start the server before sending commands.');
      return;
    }
    inst.proc.stdin.write(`${trimmed}\n`);
  }

  async installPackage(botId: string, packageName: string): Promise<void> {
    const bot = this.store.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const pkg = packageName.trim();
    if (!validatePackageName(pkg)) {
      throw new Error('Invalid package name. Only standard npm/PyPI package names are allowed.');
    }
    const botDir = this.store.getBotDir(botId);
    if (bot.runtime === 'python') {
      const reqPath = resolveConfinedPath(botDir, 'requirements.txt');
      const current = fs.existsSync(reqPath) ? fs.readFileSync(reqPath, 'utf8') : '';
      const lines = current
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const baseName = pkg.split(/[=<>~]/)[0];
      if (!lines.some((l) => l.split(/[=<>~]/)[0].toLowerCase() === baseName.toLowerCase())) {
        lines.push(pkg);
        fs.writeFileSync(reqPath, `${lines.join('\n')}\n`, 'utf8');
      }
      this.appendLog(botId, 'system', `[packages] Added "${pkg}" to requirements.txt.`);
      this.store.recordActivity(bot.id, bot.name, 'Package added', `Added ${pkg} to requirements.txt`);
      this.store.saveActivity();
      return;
    }

    this.appendLog(botId, 'system', `[packages] Running: npm install --no-audit --no-fund ${pkg}`);
    const safeEnv = buildBotEnvironment(process.env, botDir, []);
    await new Promise<void>((resolve, reject) => {
      const proc = spawn('npm', ['install', '--no-audit', '--no-fund', pkg], {
        cwd: botDir,
        env: safeEnv,
        shell: false,
      });
      proc.stdout?.on('data', (d: Buffer) => this.pushBufferedOutput(botId, 'stdout', d));
      proc.stderr?.on('data', (d: Buffer) => this.pushBufferedOutput(botId, 'stderr', d));
      proc.on('error', (err) => reject(err));
      proc.on('exit', (code) => {
        if (code === 0) {
          this.appendLog(botId, 'system', `[packages] Installed "${pkg}" successfully.`);
          this.store.recordActivity(bot.id, bot.name, 'Package installed', `Installed ${pkg}`);
          this.store.saveActivity();
          resolve();
        } else {
          this.appendLog(botId, 'stderr', `[packages] Failed to install "${pkg}" (exit ${code}).`);
          reject(new Error(`npm install exited with code ${code}.`));
        }
      });
    });
  }

  async uninstallPackage(botId: string, packageName: string): Promise<void> {
    const bot = this.store.getBot(botId);
    if (!bot) throw new Error('Bot server not found.');
    const pkg = packageName.trim();
    if (!validatePackageName(pkg)) {
      throw new Error('Invalid package name.');
    }
    const botDir = this.store.getBotDir(botId);
    if (bot.runtime === 'python') {
      const reqPath = resolveConfinedPath(botDir, 'requirements.txt');
      if (fs.existsSync(reqPath)) {
        const lines = fs
          .readFileSync(reqPath, 'utf8')
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l && l.split(/[=<>~]/)[0].toLowerCase() !== pkg.toLowerCase());
        fs.writeFileSync(reqPath, `${lines.join('\n')}${lines.length ? '\n' : ''}`, 'utf8');
      }
      this.store.recordActivity(bot.id, bot.name, 'Package removed', `Removed ${pkg} from requirements.txt`);
      this.store.saveActivity();
      return;
    }

    this.appendLog(botId, 'system', `[packages] Running: npm uninstall --no-audit --no-fund ${pkg}`);
    const safeEnv = buildBotEnvironment(process.env, botDir, []);
    await new Promise<void>((resolve, reject) => {
      const proc = spawn('npm', ['uninstall', '--no-audit', '--no-fund', pkg], {
        cwd: botDir,
        env: safeEnv,
        shell: false,
      });
      proc.stdout?.on('data', (d: Buffer) => this.pushBufferedOutput(botId, 'stdout', d));
      proc.stderr?.on('data', (d: Buffer) => this.pushBufferedOutput(botId, 'stderr', d));
      proc.on('error', (err) => reject(err));
      proc.on('exit', (code) => {
        if (code === 0) {
          this.appendLog(botId, 'system', `[packages] Removed "${pkg}".`);
          this.store.recordActivity(bot.id, bot.name, 'Package removed', `Removed ${pkg}`);
          this.store.saveActivity();
          resolve();
        } else {
          reject(new Error(`npm uninstall exited with code ${code}.`));
        }
      });
    });
  }

  private broadcastStatus(botId: string, inst: RuntimeInstance): void {
    const uptimeSeconds = inst.startedAt ? Math.floor((Date.now() - inst.startedAt) / 1000) : 0;
    this.broadcast(botId, {
      type: 'status',
      botId,
      status: inst.status,
      metrics: { ...inst.metrics, uptimeSeconds },
    });
  }

  private sampleMetrics(): void {
    const now = Date.now();
    const cpuCount = Math.max(1, os.cpus().length);

    for (const [botId, inst] of this.instances.entries()) {
      if (!inst.proc || !inst.proc.pid || inst.status !== 'running') continue;
      const stats = readLinuxProcStats(inst.proc.pid);
      let cpuPercent = inst.metrics.cpuPercent;
      let memoryMb = inst.metrics.memoryMb;

      if (stats) {
        memoryMb = Number(stats.rssMb.toFixed(1));
        if (inst.prevCpuTicks !== null && inst.prevSampleAt !== null) {
          const dtSec = Math.max(0.1, (now - inst.prevSampleAt) / 1000);
          const tickDelta = Math.max(0, stats.cpuTicks - inst.prevCpuTicks);
          // Linux USER_HZ is typically 100 ticks/sec
          cpuPercent = Number(Math.min(100 * cpuCount, (tickDelta / 100 / dtSec) * 100).toFixed(1));
        } else {
          cpuPercent = 0.2;
        }
        inst.prevCpuTicks = stats.cpuTicks;
        inst.prevSampleAt = now;
      }

      const uptimeSeconds = inst.startedAt ? Math.floor((now - inst.startedAt) / 1000) : 0;
      if (uptimeSeconds >= 60 && inst.consecutiveFailures > 0) {
        inst.consecutiveFailures = 0;
      }
      const bot = this.store.getBot(botId);
      if (bot?.alwaysOn && memoryMb > bot.memoryLimitMb && inst.proc) {
        this.appendLog(
          botId,
          'stderr',
          `[watchdog] Memory ${memoryMb} MB exceeded limit ${bot.memoryLimitMb} MB — restarting...`
        );
        void this.restartBot(botId).catch(() => {});
        continue;
      }
      const history = [
        ...inst.metrics.history,
        { ts: now, cpuPercent, memoryMb },
      ].slice(-MAX_HISTORY_POINTS);

      inst.metrics = {
        ...inst.metrics,
        cpuPercent,
        memoryMb,
        uptimeSeconds,
        history,
      };
      this.broadcast(botId, { type: 'metrics', botId, metrics: inst.metrics });
    }
  }

  private checkSchedules(): void {
    const now = Date.now();
    for (const sched of this.store.listSchedules()) {
      if (!sched.enabled) continue;
      if (new Date(sched.nextRunAt).getTime() > now) continue;
      this.store.markScheduleExecuted(sched.id);
      if (sched.action === 'backup') {
        try {
          this.store.createBackup(sched.botId, `Auto: ${sched.name}`);
          this.appendLog(sched.botId, 'system', `[schedule] Executed backup task "${sched.name}".`);
        } catch (err) {
          this.appendLog(sched.botId, 'stderr', `[schedule] Backup "${sched.name}" failed: ${(err as Error).message}`);
        }
      } else if (sched.action === 'restart') {
        this.appendLog(sched.botId, 'system', `[schedule] Executing restart task "${sched.name}".`);
        void this.restartBot(sched.botId).catch((err) => {
          this.appendLog(sched.botId, 'stderr', `[schedule] Restart failed: ${(err as Error).message}`);
        });
      } else if (sched.action === 'command' && sched.command) {
        this.appendLog(sched.botId, 'system', `[schedule] Executing command task "${sched.name}".`);
        this.sendCommand(sched.botId, sched.command);
      }
    }
  }
}
