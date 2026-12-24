export type BotPlatform = 'discord' | 'whatsapp';
export type BotRuntime = 'node' | 'python';
export type BotStatus = 'offline' | 'starting' | 'running' | 'stopping' | 'crashed';
export type BotTemplateId =
  | 'discord-js-mod'
  | 'discord-js-tickets'
  | 'discord-js-welcome'
  | 'discord-py-basic'
  | 'whatsapp-baileys'
  | 'whatsapp-group-mod'
  | 'whatsapp-cloud-api'
  | 'blank-node';

export interface EnvVarEntry {
  key: string;
  value: string;
  isSecret: boolean;
}

export interface ResourcePoint {
  ts: number;
  cpuPercent: number;
  memoryMb: number;
}

export interface BotMetrics {
  cpuPercent: number;
  memoryMb: number;
  diskMb: number;
  diskBytes: number;
  uptimeSeconds: number;
  pid: number | null;
  lastExitCode: number | null;
  restartCount: number;
  lastRestartAt: string | null;
  nextRestartInSec: number | null;
  history: ResourcePoint[];
}

export interface WhatsAppSessionInfo {
  authDirExists: boolean;
  credsPresent: boolean;
  sessionFileCount: number;
  pairingCode: string | null;
}

export interface BotServer {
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
  status: BotStatus;
  metrics: BotMetrics;
}

export interface BotServerSummary extends BotServer {
  fileCount: number;
  backupCount: number;
  scheduleCount: number;
  packageCount: number;
  whatsappSession?: WhatsAppSessionInfo;
}

export interface ConsoleLogLine {
  id: number;
  ts: string;
  stream: 'stdout' | 'stderr' | 'system' | 'stdin';
  text: string;
}

export interface FileEntry {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size: number;
  modifiedAt: string;
}

export interface PackageInfo {
  name: string;
  version: string;
  isDev: boolean;
}

export interface BackupRecord {
  id: string;
  botId: string;
  name: string;
  createdAt: string;
  sizeBytes: number;
  fileCount: number;
}

export type ScheduleAction = 'restart' | 'backup' | 'command';

export interface ScheduleRecord {
  id: string;
  botId: string;
  name: string;
  action: ScheduleAction;
  command: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string;
}

export interface ActivityEvent {
  id: string;
  botId: string | null;
  botName: string;
  action: string;
  detail: string;
  ts: string;
}

export interface TemplateDefinition {
  id: BotTemplateId;
  name: string;
  description: string;
  platform: BotPlatform;
  runtime: BotRuntime;
  entryFile: string;
  defaultPackages: string[];
  tags: string[];
}

export interface HostCapabilities {
  nodeVersion: string;
  pythonAvailable: boolean;
  pythonVersion: string | null;
  platform: string;
  totalMemoryMb: number;
  freeMemoryMb: number;
  cpuCount: number;
  authRequired: boolean;
  authConfiguredViaEnv: boolean;
  authClaimed: boolean;
  activeBotCount: number;
}

export type WsServerMessage =
  | {
      type: 'init';
      botId: string;
      status: BotStatus;
      metrics: BotMetrics;
      logs: ConsoleLogLine[];
    }
  | {
      type: 'log';
      botId: string;
      line: ConsoleLogLine;
    }
  | {
      type: 'status';
      botId: string;
      status: BotStatus;
      metrics: BotMetrics;
    }
  | {
      type: 'metrics';
      botId: string;
      metrics: BotMetrics;
    }
  | {
      type: 'cleared';
      botId: string;
    };
