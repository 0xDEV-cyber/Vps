import type {
  ActivityEvent,
  BackupRecord,
  BotServerSummary,
  BotTemplateId,
  ConsoleLogLine,
  EnvVarEntry,
  FileEntry,
  HostCapabilities,
  PackageInfo,
  ScheduleAction,
  ScheduleRecord,
  TemplateDefinition,
} from '../../shared/types';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function buildWsUrl(botId: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({ botId });
  if (inMemoryAuthToken) params.set('token', inMemoryAuthToken);
  return `${proto}//${window.location.host}/ws/console?${params.toString()}`;
}

async function request<T>(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = 25000, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers);
  if (fetchOptions.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...fetchOptions, headers, signal: controller.signal });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : null;
    if (!res.ok) {
      throw new Error(data?.error || `Request failed (${res.status})`);
    }
    return data as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Server took too long to respond. Make sure RelayHost is running and try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export const api = {
  authStatus: () =>
    request<{
      authRequired: boolean;
      authConfiguredViaEnv: boolean;
      authClaimed: boolean;
      authenticated: boolean;
    }>('/api/auth/status'),
  login: (password: string) =>
    request<{ token: string | null; authenticated: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  claimPassword: (password: string) =>
    request<{ token: string; authenticated: boolean }>('/api/auth/claim', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  disablePassword: (currentPassword: string) =>
    request<{ ok: boolean }>('/api/auth/disable', {
      method: 'POST',
      body: JSON.stringify({ currentPassword }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  systemInfo: () => request<HostCapabilities>('/api/system'),
  templates: () => request<{ templates: TemplateDefinition[] }>('/api/templates'),
  activity: (botId?: string) =>
    request<{ activity: ActivityEvent[] }>(botId ? `/api/activity?botId=${encodeURIComponent(botId)}` : '/api/activity'),

  listBots: () => request<{ bots: BotServerSummary[] }>('/api/bots'),
  getBot: (botId: string) => request<{ bot: BotServerSummary }>(`/api/bots/${encodeURIComponent(botId)}`),
  createBot: (payload: {
    name: string;
    description?: string;
    templateId: BotTemplateId;
    platform?: 'discord' | 'whatsapp';
    memoryLimitMb: number;
    cpuLimitPercent: number;
    diskLimitMb: number;
    autoRestart: boolean;
    alwaysOn?: boolean;
  }) =>
    request<{ bot: BotServerSummary }>('/api/bots', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateBot: (
    botId: string,
    patch: Partial<{
      name: string;
      description: string;
      runtime: 'node' | 'python';
      entryFile: string;
      memoryLimitMb: number;
      cpuLimitPercent: number;
      diskLimitMb: number;
      autoRestart: boolean;
      alwaysOn: boolean;
      env: EnvVarEntry[];
    }>
  ) =>
    request<{ bot: BotServerSummary }>(`/api/bots/${encodeURIComponent(botId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  resetWhatsAppSession: (botId: string, restart: boolean = true) =>
    request<{ bot: BotServerSummary }>(
      `/api/bots/${encodeURIComponent(botId)}/whatsapp/reset-session`,
      { method: 'POST', body: JSON.stringify({ restart }) }
    ),
  reinstallBot: (botId: string, templateId: BotTemplateId) =>
    request<{ bot: BotServerSummary }>(`/api/bots/${encodeURIComponent(botId)}/reinstall`, {
      method: 'POST',
      body: JSON.stringify({ templateId }),
    }),
  deleteBot: (botId: string) =>
    request<{ ok: boolean }>(`/api/bots/${encodeURIComponent(botId)}`, { method: 'DELETE' }),

  power: (botId: string, action: 'start' | 'stop' | 'restart' | 'kill') =>
    request<{ bot: BotServerSummary }>(`/api/bots/${encodeURIComponent(botId)}/power`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  sendCommand: (botId: string, command: string) =>
    request<{ ok: boolean }>(`/api/bots/${encodeURIComponent(botId)}/command`, {
      method: 'POST',
      body: JSON.stringify({ command }),
    }),
  getLogs: (botId: string) =>
    request<{ logs: ConsoleLogLine[] }>(`/api/bots/${encodeURIComponent(botId)}/logs`),
  clearLogs: (botId: string) =>
    request<{ ok: boolean }>(`/api/bots/${encodeURIComponent(botId)}/logs/clear`, {
      method: 'POST',
    }),

  listFiles: (botId: string, dirPath: string) =>
    request<{ path: string; entries: FileEntry[] }>(
      `/api/bots/${encodeURIComponent(botId)}/files?path=${encodeURIComponent(dirPath)}`
    ),
  readFile: (botId: string, filePath: string) =>
    request<{ path: string; content: string; size: number }>(
      `/api/bots/${encodeURIComponent(botId)}/file?path=${encodeURIComponent(filePath)}`
    ),
  saveFile: (botId: string, filePath: string, content: string) =>
    request<{ path: string; size: number }>(`/api/bots/${encodeURIComponent(botId)}/file`, {
      method: 'PUT',
      body: JSON.stringify({ path: filePath, content }),
    }),
  uploadFiles: (
    botId: string,
    dirPath: string,
    files: Array<{ name: string; contentBase64: string }>
  ) =>
    request<{ uploadedCount: number; files: string[] }>(
      `/api/bots/${encodeURIComponent(botId)}/upload-files`,
      {
        method: 'POST',
        body: JSON.stringify({ dirPath, files }),
        timeoutMs: 120000,
      }
    ),
  uploadZip: (
    botId: string,
    dirPath: string,
    fileName: string,
    contentBase64: string,
    autoDetectEntry: boolean = true
  ) =>
    request<{
      extractedCount: number;
      skippedCount: number;
      unwrappedFolder: string | null;
      detectedEntryFile: string | null;
      bot: BotServerSummary;
    }>(`/api/bots/${encodeURIComponent(botId)}/upload-zip`, {
      method: 'POST',
      body: JSON.stringify({ dirPath, fileName, contentBase64, autoDetectEntry }),
      timeoutMs: 120000,
    }),
  mkdir: (botId: string, dirPath: string) =>
    request<{ path: string }>(`/api/bots/${encodeURIComponent(botId)}/mkdir`, {
      method: 'POST',
      body: JSON.stringify({ path: dirPath }),
    }),
  renameFile: (botId: string, from: string, to: string) =>
    request<{ from: string; to: string }>(`/api/bots/${encodeURIComponent(botId)}/rename`, {
      method: 'POST',
      body: JSON.stringify({ from, to }),
    }),
  deleteFile: (botId: string, filePath: string) =>
    request<{ ok: boolean }>(
      `/api/bots/${encodeURIComponent(botId)}/file?path=${encodeURIComponent(filePath)}`,
      { method: 'DELETE' }
    ),

  listPackages: (botId: string) =>
    request<{ packages: PackageInfo[] }>(`/api/bots/${encodeURIComponent(botId)}/packages`),
  installPackage: (botId: string, name: string) =>
    request<{ packages: PackageInfo[] }>(`/api/bots/${encodeURIComponent(botId)}/packages`, {
      method: 'POST',
      body: JSON.stringify({ name }),
      timeoutMs: 180000,
    }),
  uninstallPackage: (botId: string, name: string) =>
    request<{ packages: PackageInfo[] }>(
      `/api/bots/${encodeURIComponent(botId)}/packages/${encodeURIComponent(name)}`,
      { method: 'DELETE', timeoutMs: 180000 }
    ),

  listBackups: (botId: string) =>
    request<{ backups: BackupRecord[] }>(`/api/bots/${encodeURIComponent(botId)}/backups`),
  createBackup: (botId: string, name?: string) =>
    request<{ backup: BackupRecord }>(`/api/bots/${encodeURIComponent(botId)}/backups`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  restoreBackup: (botId: string, backupId: string) =>
    request<{ backup: BackupRecord }>(
      `/api/bots/${encodeURIComponent(botId)}/backups/${encodeURIComponent(backupId)}/restore`,
      { method: 'POST' }
    ),
  deleteBackup: (botId: string, backupId: string) =>
    request<{ ok: boolean }>(
      `/api/bots/${encodeURIComponent(botId)}/backups/${encodeURIComponent(backupId)}`,
      { method: 'DELETE' }
    ),

  listSchedules: (botId: string) =>
    request<{ schedules: ScheduleRecord[] }>(`/api/bots/${encodeURIComponent(botId)}/schedules`),
  createSchedule: (
    botId: string,
    payload: { name: string; action: ScheduleAction; command?: string; intervalMinutes: number; enabled?: boolean }
  ) =>
    request<{ schedule: ScheduleRecord }>(`/api/bots/${encodeURIComponent(botId)}/schedules`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSchedule: (
    botId: string,
    scheduleId: string,
    patch: Partial<Pick<ScheduleRecord, 'enabled' | 'name' | 'intervalMinutes' | 'command'>>
  ) =>
    request<{ schedule: ScheduleRecord }>(
      `/api/bots/${encodeURIComponent(botId)}/schedules/${encodeURIComponent(scheduleId)}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    ),
  deleteSchedule: (botId: string, scheduleId: string) =>
    request<{ ok: boolean }>(
      `/api/bots/${encodeURIComponent(botId)}/schedules/${encodeURIComponent(scheduleId)}`,
      { method: 'DELETE' }
    ),
};
