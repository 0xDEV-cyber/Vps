import path from 'node:path';
import type { BotRuntime, EnvVarEntry } from './types';

export const ALLOWED_ENV_KEY_RE = /^[A-Z][A-Z0-9_]{0,63}$/;
export const ALLOWED_PACKAGE_NAME_RE = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(?:@[a-z0-9-._^+]+)?$/;
export const ALLOWED_ENTRY_FILE_RE = /^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/;

export const SECRET_KEY_HINT_RE = /(TOKEN|SECRET|KEY|PASSWORD|PASS|AUTH|WEBHOOK|CREDENTIAL)/i;

export function sanitizeRelativePath(input: string): string {
  const raw = input.replace(/\\/g, '/').trim();
  if (!raw || raw === '.' || raw === '/') return '';
  if (raw.includes('\0')) {
    throw new Error('Path contains invalid null byte.');
  }
  const normalized = raw.replace(/^\/+/, '').replace(/\/+/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.' || seg === '..') {
      throw new Error('Path traversal segments are not allowed.');
    }
  }
  return segments.join('/');
}

export function resolveConfinedPath(baseDir: string, relativePath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const safeRel = sanitizeRelativePath(relativePath);
  const resolvedTarget = path.resolve(resolvedBase, safeRel);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Resolved path escapes the bot directory.');
  }
  return resolvedTarget;
}

export function validateEntryFile(entryFile: string): boolean {
  const trimmed = entryFile.trim();
  if (!trimmed || trimmed.length > 120) return false;
  if (trimmed.includes('..') || trimmed.startsWith('/') || trimmed.startsWith('-')) return false;
  return ALLOWED_ENTRY_FILE_RE.test(trimmed);
}

export function validatePackageName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 128) return false;
  if (trimmed.startsWith('-')) return false;
  if (/[\s;&|`$<>\\]/.test(trimmed)) return false;
  return ALLOWED_PACKAGE_NAME_RE.test(trimmed);
}

export function validateEnvKey(key: string): boolean {
  return ALLOWED_ENV_KEY_RE.test(key.trim());
}

export function isLikelySecretKey(key: string): boolean {
  return SECRET_KEY_HINT_RE.test(key.trim());
}

export function maskSecretValue(value: string): string {
  if (!value) return '';
  if (value.length <= 6) return '••••••';
  return `${value.slice(0, 3)}••••••••${value.slice(-3)}`;
}

export function redactTokensFromText(text: string, env: EnvVarEntry[]): string {
  let result = text;
  for (const entry of env) {
    if ((entry.isSecret || isLikelySecretKey(entry.key)) && entry.value && entry.value.length >= 8) {
      result = result.split(entry.value).join('[REDACTED]');
    }
  }
  return result;
}

export function buildBotEnvironment(
  hostEnv: Record<string, string | undefined>,
  botDir: string,
  botEnv: EnvVarEntry[]
): Record<string, string> {
  const safe: Record<string, string> = {
    PATH: hostEnv.PATH || '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    HOME: botDir,
    NODE_ENV: 'production',
    PYTHONUNBUFFERED: '1',
    TERM: 'xterm-256color',
  };
  for (const entry of botEnv) {
    if (validateEnvKey(entry.key)) {
      safe[entry.key] = entry.value;
    }
  }
  return safe;
}

export function formatStartupCommand(runtime: BotRuntime, entryFile: string): string {
  const safeEntry = entryFile.trim() || (runtime === 'python' ? 'bot.py' : 'index.js');
  return runtime === 'python' ? `python3 ${safeEntry}` : `node ${safeEntry}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let unit = 0;
  while (val >= 1024 && unit < units.length - 1) {
    val /= 1024;
    unit += 1;
  }
  return `${val < 10 && unit > 0 ? val.toFixed(1) : Math.round(val)} ${units[unit]}`;
}

export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  const total = Math.floor(seconds);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatIntervalLabel(minutes: number): string {
  if (minutes < 60) return `Every ${minutes}m`;
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? 'Daily' : `Every ${days}d`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? 'Hourly' : `Every ${hours}h`;
  }
  return `Every ${minutes}m`;
}

export function buildDiscordInviteUrl(clientId: string, permissions: string = '8'): string | null {
  const cleaned = clientId.trim();
  if (!/^\d{17,22}$/.test(cleaned)) return null;
  const perms = /^\d+$/.test(permissions.trim()) ? permissions.trim() : '8';
  return `https://discord.com/oauth2/authorize?client_id=${cleaned}&permissions=${perms}&scope=bot%20applications.commands`;
}

export function sanitizeWhatsAppPhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

export function buildWhatsAppChatUrl(phone: string, prefillText: string = ''): string | null {
  const digits = sanitizeWhatsAppPhone(phone);
  if (!digits) return null;
  const trimmedText = prefillText.trim();
  if (!trimmedText) return `https://wa.me/${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(trimmedText)}`;
}

export function extractPairingCodeFromLine(line: string): string | null {
  const match = line.match(/pairing[\s_-]*code(?:\s+is)?[\s:=-]+([A-Z0-9]{4}[-\s]?[A-Z0-9]{4})\b/i);
  if (!match) return null;
  const compact = match[1].replace(/[-\s]/g, '').toUpperCase();
  if (compact.length !== 8) return null;
  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

export function computeRestartBackoffMs(consecutiveFailures: number, minMs = 3000, maxMs = 60000): number {
  const count = Math.max(0, Math.floor(consecutiveFailures));
  const scaled = minMs * Math.pow(2, Math.min(count, 6));
  return Math.min(maxMs, Math.max(minMs, Math.round(scaled)));
}

export function slugifyBotId(name: string, suffix: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const safeBase = base || 'bot';
  const safeSuffix = suffix.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || '001';
  return `${safeBase}-${safeSuffix}`;
}

export function shouldSkipZipEntry(rawPath: string): boolean {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized || normalized.endsWith('/')) return true;
  const parts = normalized.split('/');
  return parts.some((part) => part === '__MACOSX' || part === '.git' || part === 'node_modules' || part === '.DS_Store');
}

export function computeCommonZipPrefix(normalizedPaths: string[]): string {
  if (normalizedPaths.length === 0) return '';
  const splitAll = normalizedPaths.map((p) => p.split('/').filter(Boolean));
  if (splitAll.some((parts) => parts.length < 2)) return '';
  const candidate = splitAll[0][0];
  if (!candidate) return '';
  return splitAll.every((parts) => parts[0] === candidate) ? `${candidate}/` : '';
}

export function detectBotEntryFile(relativePaths: string[], packageJsonMain?: string | null): string | null {
  const cleanedSet = new Set(relativePaths.map((p) => p.replace(/\\/g, '/').replace(/^\/+/, '')));
  if (packageJsonMain) {
    try {
      const cleanedMain = sanitizeRelativePath(packageJsonMain.replace(/^\.\//, ''));
      if (cleanedMain && cleanedSet.has(cleanedMain) && validateEntryFile(cleanedMain)) {
        return cleanedMain;
      }
    } catch {
      // ignore invalid main field
    }
  }
  const preferred = [
    'index.js',
    'bot.js',
    'main.js',
    'app.js',
    'server.js',
    'index.mjs',
    'index.cjs',
    'src/index.js',
    'main.py',
    'bot.py',
    'app.py',
  ];
  for (const candidate of preferred) {
    if (cleanedSet.has(candidate)) return candidate;
  }
  return null;
}
