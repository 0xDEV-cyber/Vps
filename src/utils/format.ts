export function formatBytesClient(bytes: number): string {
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

export function formatUptimeClient(seconds: number): string {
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

export function formatIntervalClient(minutes: number): string {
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

export function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 0) {
    const ahead = Math.abs(diff);
    const mins = Math.round(ahead / 60_000);
    if (mins < 60) return `in ${Math.max(1, mins)}m`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `in ${hrs}h`;
    return `in ${Math.round(hrs / 24)}d`;
  }
  const secs = Math.floor(diff / 1000);
  if (secs < 10) return 'just now';
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function maskSecretClient(value: string): string {
  if (!value) return '';
  if (value.length <= 6) return '••••••';
  return `${value.slice(0, 3)}••••••••${value.slice(-3)}`;
}

export function buildDiscordInviteUrlClient(clientId: string, permissions: string): string | null {
  const cleaned = clientId.trim();
  if (!/^\d{17,22}$/.test(cleaned)) return null;
  const perms = /^\d+$/.test(permissions.trim()) ? permissions.trim() : '8';
  return `https://discord.com/oauth2/authorize?client_id=${cleaned}&permissions=${perms}&scope=bot%20applications.commands`;
}

export function buildWhatsAppChatUrlClient(phone: string, prefillText: string = ''): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  const trimmed = prefillText.trim();
  return trimmed ? `https://wa.me/${digits}?text=${encodeURIComponent(trimmed)}` : `https://wa.me/${digits}`;
}
