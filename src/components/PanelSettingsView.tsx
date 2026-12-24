import { useState } from 'react';
import { Lock, LogOut, Moon, Sun, Unlock } from 'lucide-react';
import type { HostCapabilities } from '../../shared/types';
import { api, setAuthToken } from '../utils/api';

export function PanelSettingsView({
  theme,
  system,
  onToggleTheme,
  onRefreshSystem,
  onLoggedOut,
  onNotify,
}: {
  theme: 'dark' | 'light';
  system: HostCapabilities | null;
  onToggleTheme: (next: 'dark' | 'light') => void;
  onRefreshSystem: () => Promise<void>;
  onLoggedOut: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleEnableLock = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.claimPassword(newPassword);
      setAuthToken(res.token);
      setNewPassword('');
      await onRefreshSystem();
      onNotify('Panel password lock enabled.');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisableLock = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.disablePassword(currentPassword);
      setAuthToken(null);
      setCurrentPassword('');
      await onRefreshSystem();
      onNotify('Panel password lock disabled.');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } finally {
      setAuthToken(null);
      onLoggedOut();
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-5 sm:px-8 py-7 space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Panel settings
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Customize appearance, review host runtimes, and optionally lock access with an admin password.
        </p>
      </div>

      {/* Appearance */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Appearance
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Switch between calm dark slate and high-clarity light mode.
          </div>
        </div>
        <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0b0e14] border border-slate-200 dark:border-slate-800 self-start">
          <button
            type="button"
            onClick={() => onToggleTheme('dark')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
              theme === 'dark'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Dark</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleTheme('light')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
              theme === 'light'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Sun className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Light</span>
          </button>
        </div>
      </div>

      {/* Host capabilities */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-4">
        <div className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Host environment
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Node.js</dt>
            <dd className="font-mono text-slate-900 dark:text-slate-100 mt-0.5">{system?.nodeVersion || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Python 3</dt>
            <dd className="font-mono text-slate-900 dark:text-slate-100 mt-0.5">
              {system?.pythonAvailable ? system.pythonVersion : 'Not installed'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Platform</dt>
            <dd className="font-mono text-slate-900 dark:text-slate-100 mt-0.5">{system?.platform || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Host memory</dt>
            <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {system ? `${(system.totalMemoryMb / 1024).toFixed(1)} GB (${(system.freeMemoryMb / 1024).toFixed(1)} GB free)` : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">CPU cores</dt>
            <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {system?.cpuCount ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Running bots</dt>
            <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {system?.activeBotCount ?? 0}
            </dd>
          </div>
        </dl>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
          Always-On bots automatically start when RelayHost boots, recover with exponential backoff on exit, and restart if they exceed their memory limit. For uninterrupted 24/7 uptime, deploy this panel on a dedicated always-on server or VPS so the host container does not sleep when idle.
        </p>
      </div>

      {/* Optional Access Lock */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Admin password lock
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {system?.authConfiguredViaEnv
                ? 'Locked via the PANEL_ADMIN_PASSWORD server environment variable.'
                : system?.authClaimed
                ? 'Protected with a server-hashed admin password.'
                : 'Set a password before sharing this panel publicly. You can also set PANEL_ADMIN_PASSWORD in server secrets.'}
            </p>
          </div>
          {system?.authRequired && (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          )}
        </div>

        {!system?.authRequired && (
          <form onSubmit={handleEnableLock} className="flex flex-col sm:flex-row gap-2.5">
            <label htmlFor="claim-pass" className="sr-only">
              New admin password
            </label>
            <input
              id="claim-pass"
              type="password"
              minLength={6}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Choose an admin password (min 6 characters)"
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enable lock</span>
            </button>
          </form>
        )}

        {system?.authClaimed && !system.authConfiguredViaEnv && (
          <form onSubmit={handleDisableLock} className="flex flex-col sm:flex-row gap-2.5">
            <label htmlFor="disable-pass" className="sr-only">
              Current admin password
            </label>
            <input
              id="disable-pass"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password to remove lock"
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Remove lock</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
