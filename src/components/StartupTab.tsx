import { useEffect, useState } from 'react';
import { Eye, EyeOff, Plus, Save, Trash2 } from 'lucide-react';
import type { BotRuntime, BotServerSummary, EnvVarEntry, HostCapabilities } from '../../shared/types';
import { api } from '../utils/api';
import { maskSecretClient } from '../utils/format';

export function StartupTab({
  bot,
  system,
  onSaved,
  onNotify,
}: {
  bot: BotServerSummary;
  system: HostCapabilities | null;
  onSaved: (updated: BotServerSummary) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [runtime, setRuntime] = useState<BotRuntime>(bot.runtime);
  const [entryFile, setEntryFile] = useState(bot.entryFile);
  const [memoryLimitMb, setMemoryLimitMb] = useState(bot.memoryLimitMb);
  const [cpuLimitPercent, setCpuLimitPercent] = useState(bot.cpuLimitPercent);
  const [diskLimitMb, setDiskLimitMb] = useState(bot.diskLimitMb);
  const [autoRestart, setAutoRestart] = useState(bot.autoRestart);
  const [alwaysOn, setAlwaysOn] = useState(bot.alwaysOn);
  const [env, setEnv] = useState<EnvVarEntry[]>(bot.env);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newIsSecret, setNewIsSecret] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setRuntime(bot.runtime);
    setEntryFile(bot.entryFile);
    setMemoryLimitMb(bot.memoryLimitMb);
    setCpuLimitPercent(bot.cpuLimitPercent);
    setDiskLimitMb(bot.diskLimitMb);
    setAutoRestart(bot.autoRestart);
    setAlwaysOn(bot.alwaysOn);
    setEnv(bot.env);
    setRevealed({});
  }, [bot.id, bot.updatedAt]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.updateBot(bot.id, {
        runtime,
        entryFile,
        memoryLimitMb,
        cpuLimitPercent,
        diskLimitMb,
        autoRestart: autoRestart || alwaysOn,
        alwaysOn,
        env,
      });
      onSaved(res.bot);
      onNotify('Startup configuration saved.');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddEnv = (e: React.FormEvent) => {
    e.preventDefault();
    const key = newKey.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(key)) {
      onNotify('Env key must start with a letter and use uppercase A-Z, 0-9, or _.', 'error');
      return;
    }
    if (env.some((item) => item.key === key)) {
      onNotify(`Variable ${key} already exists.`, 'error');
      return;
    }
    setEnv((prev) => [...prev, { key, value: newValue, isSecret: newIsSecret }]);
    setNewKey('');
    setNewValue('');
    setNewIsSecret(false);
  };

  const updateEnvValue = (key: string, value: string) => {
    setEnv((prev) => prev.map((item) => (item.key === key ? { ...item, value } : item)));
  };

  const removeEnv = (key: string) => {
    setEnv((prev) => prev.filter((item) => item.key !== key));
  };

  const startupCmd = runtime === 'python' ? `python3 -u ${entryFile}` : `node ${entryFile}`;

  return (
    <div className="space-y-6">
      {/* Runtime & Startup */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Startup configuration
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Restart the server after changing runtime, entry file, or environment variables.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save changes'}</span>
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0e14] px-4 py-3 flex items-center justify-between gap-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">Startup command</span>
          <code className="font-mono text-sm text-slate-900 dark:text-blue-300 truncate">{startupCmd}</code>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="startup-runtime" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Runtime
            </label>
            <select
              id="startup-runtime"
              value={runtime}
              onChange={(e) => setRuntime(e.target.value as BotRuntime)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value="node">Node.js ({system?.nodeVersion || 'current'})</option>
              <option value="python" disabled={system ? !system.pythonAvailable : false}>
                Python 3 {system?.pythonAvailable ? `(${system.pythonVersion})` : '(unavailable)'}
              </option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="startup-entry" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Main entry file
            </label>
            <input
              id="startup-entry"
              type="text"
              value={entryFile}
              onChange={(e) => setEntryFile(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="startup-ram" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Memory limit (MB)
            </label>
            <input
              id="startup-ram"
              type="number"
              min={128}
              max={4096}
              value={memoryLimitMb}
              onChange={(e) => setMemoryLimitMb(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="startup-cpu" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              CPU limit (%)
            </label>
            <input
              id="startup-cpu"
              type="number"
              min={25}
              max={400}
              value={cpuLimitPercent}
              onChange={(e) => setCpuLimitPercent(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={alwaysOn}
              onChange={(e) => {
                setAlwaysOn(e.target.checked);
                if (e.target.checked) setAutoRestart(true);
              }}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                24/7 Always-On supervisor
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Automatically boots this bot on panel startup, restarts with exponential backoff (3s–60s) on any exit, and restarts if memory exceeds {memoryLimitMb} MB.
              </span>
            </span>
          </label>
          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRestart || alwaysOn}
              disabled={alwaysOn}
              onChange={(e) => setAutoRestart(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500 disabled:opacity-60"
            />
            <span>Auto-restart server if the bot crashes with a non-zero exit code</span>
          </label>
        </div>
      </div>

      {/* Environment variables */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-5">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Environment variables
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Stored on the server and passed exclusively to this bot process. Secret values are automatically masked in console output.
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {env.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
              No environment variables configured.
            </div>
          ) : (
            env.map((entry) => {
              const isMasked = entry.isSecret && !revealed[entry.key];
              return (
                <div
                  key={entry.key}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center gap-3 bg-white dark:bg-[#0d1117]"
                >
                  <div className="sm:w-48 shrink-0">
                    <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                      {entry.key}
                    </div>
                    {entry.isSecret && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Secret variable</div>
                    )}
                  </div>

                  <div className="flex-1 flex items-center gap-2 min-w-0">
                    <input
                      type={isMasked ? 'password' : 'text'}
                      aria-label={`Value for ${entry.key}`}
                      value={entry.value}
                      placeholder={entry.isSecret ? maskSecretClient('notsetyet12345') : 'Enter value'}
                      onChange={(e) => updateEnvValue(entry.key, e.target.value)}
                      className="flex-1 px-3 py-1.5 text-xs font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#11161f] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                    />
                    {entry.isSecret && (
                      <button
                        type="button"
                        aria-label={isMasked ? `Reveal ${entry.key}` : `Hide ${entry.key}`}
                        onClick={() => setRevealed((prev) => ({ ...prev, [entry.key]: !prev[entry.key] }))}
                        className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {isMasked ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete ${entry.key}`}
                      onClick={() => removeEnv(entry.key)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleAddEnv} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center pt-1">
          <div className="sm:col-span-4">
            <label htmlFor="new-env-key" className="sr-only">
              New variable key
            </label>
            <input
              id="new-env-key"
              type="text"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value.toUpperCase())}
              placeholder="NEW_VARIABLE"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="new-env-value" className="sr-only">
              New variable value
            </label>
            <input
              id="new-env-value"
              type={newIsSecret ? 'password' : 'text'}
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              placeholder="Value"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
          <label className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={newIsSecret}
              onChange={(e) => setNewIsSecret(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-700"
            />
            <span>Secret</span>
          </label>
          <button
            type="submit"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add var</span>
          </button>
        </form>
      </div>
    </div>
  );
}
