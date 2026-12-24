import { useCallback, useEffect, useState } from 'react';
import { Package, Plus, Trash2 } from 'lucide-react';
import type { BotServerSummary, PackageInfo } from '../../shared/types';
import { api } from '../utils/api';

const QUICK_NODE_PACKAGES = ['discord.js', 'dotenv', 'axios', '@discordjs/rest', 'zod'];
const QUICK_WHATSAPP_PACKAGES = ['@whiskeysockets/baileys', 'pino', 'qrcode-terminal', 'dotenv', 'axios'];
const QUICK_PY_PACKAGES = ['discord.py', 'python-dotenv', 'aiohttp'];

export function PackagesTab({
  bot,
  onNotify,
  onUpdated,
}: {
  bot: BotServerSummary;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
  onUpdated: () => void;
}) {
  const [packages, setPackages] = useState<PackageInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [pkgName, setPkgName] = useState('');
  const [installing, setInstalling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listPackages(bot.id);
      setPackages(res.packages);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [bot.id, onNotify]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleInstall = async (name: string) => {
    const cleaned = name.trim();
    if (!cleaned) return;
    setInstalling(true);
    try {
      const res = await api.installPackage(bot.id, cleaned);
      setPackages(res.packages);
      setPkgName('');
      onNotify(
        bot.runtime === 'python'
          ? `Added ${cleaned} to requirements.txt`
          : `Installed ${cleaned}`
      );
      onUpdated();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setInstalling(false);
    }
  };

  const handleUninstall = async (name: string) => {
    try {
      const res = await api.uninstallPackage(bot.id, name);
      setPackages(res.packages);
      onNotify(`Removed ${name}`);
      onUpdated();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const suggestions =
    bot.runtime === 'python'
      ? QUICK_PY_PACKAGES
      : bot.platform === 'whatsapp'
      ? QUICK_WHATSAPP_PACKAGES
      : QUICK_NODE_PACKAGES;

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {bot.runtime === 'python' ? 'Python dependencies' : 'Install npm packages'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {bot.runtime === 'python'
              ? 'Manage entries in requirements.txt for your Python bot.'
              : 'Packages install directly into this server workspace and output logs to the live console.'}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleInstall(pkgName);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <label htmlFor="pkg-input" className="sr-only">
            Package name
          </label>
          <input
            id="pkg-input"
            type="text"
            value={pkgName}
            onChange={(e) => setPkgName(e.target.value)}
            placeholder={
              bot.runtime === 'python'
                ? 'e.g. requests'
                : bot.platform === 'whatsapp'
                ? 'e.g. @whiskeysockets/baileys or pino'
                : 'e.g. discord.js or axios@1.7.2'
            }
            className="flex-1 px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
          <button
            type="submit"
            disabled={installing || !pkgName.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{installing ? 'Installing...' : bot.runtime === 'python' ? 'Add package' : 'Install'}</span>
          </button>
        </form>

        <div className="flex items-center flex-wrap gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">Quick add:</span>
          {suggestions.map((name) => (
            <button
              key={name}
              type="button"
              disabled={installing}
              onClick={() => void handleInstall(name)}
              className="px-2.5 py-1 text-xs font-mono rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40"
            >
              + {name}
            </button>
          ))}
        </div>
      </div>

      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#11161f] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading packages...</div>
        ) : packages.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">No dependencies installed</div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Install{' '}
              <span className="font-mono">
                {bot.runtime === 'python'
                  ? 'discord.py'
                  : bot.platform === 'whatsapp'
                  ? '@whiskeysockets/baileys'
                  : 'discord.js'}
              </span>{' '}
              when you are ready to connect your live bot.
            </p>
          </div>
        ) : (
          packages.map((pkg) => (
            <div key={pkg.name} className="px-4 py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <Package className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="font-mono text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {pkg.name}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {pkg.version} {pkg.isDev ? '· devDependency' : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label={`Remove ${pkg.name}`}
                onClick={() => void handleUninstall(pkg.name)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
