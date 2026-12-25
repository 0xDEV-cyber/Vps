import { useMemo, useState } from 'react';
import {
  Play,
  Plus,
  Search,
  Square,
  Terminal,
} from 'lucide-react';
import type { ActivityEvent, BotServerSummary, HostCapabilities } from '../../shared/types';
import { BotAvatar } from './BotAvatar';
import { StatusText } from './StatusText';
import { formatRelativeTime, formatUptimeClient } from '../utils/format';

export function ServersView({
  bots,
  system,
  activity,
  loading,
  busyBotId,
  onSelectBot,
  onPower,
  onOpenCreate,
}: {
  bots: BotServerSummary[];
  system: HostCapabilities | null;
  activity: ActivityEvent[];
  loading: boolean;
  busyBotId: string | null;
  onSelectBot: (botId: string) => void;
  onPower: (botId: string, action: 'start' | 'stop') => void;
  onOpenCreate: () => void;
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'offline'>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | 'discord' | 'whatsapp'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bots.filter((bot) => {
      if (platformFilter !== 'all' && bot.platform !== platformFilter) return false;
      if (statusFilter === 'running' && bot.status !== 'running' && bot.status !== 'starting') return false;
      if (statusFilter === 'offline' && (bot.status === 'running' || bot.status === 'starting')) return false;
      if (!q) return true;
      return (
        bot.name.toLowerCase().includes(q) ||
        bot.description.toLowerCase().includes(q) ||
        bot.id.toLowerCase().includes(q) ||
        bot.runtime.toLowerCase().includes(q) ||
        bot.platform.toLowerCase().includes(q)
      );
    });
  }, [bots, query, statusFilter, platformFilter]);

  const runningCount = bots.filter((b) => b.status === 'running' || b.status === 'starting').length;
  const alwaysOnCount = bots.filter((b) => b.alwaysOn).length;
  const allocatedRam = bots.reduce((sum, b) => sum + b.memoryLimitMb, 0);
  const usedRam = bots.reduce((sum, b) => sum + b.metrics.memoryMb, 0);

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-7 space-y-8">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Your bot servers
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Launch, monitor, and keep Discord and WhatsApp bots running 24/7 from one workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Create server</span>
        </button>
      </div>

      {/* Host summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#11161f] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active servers</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {runningCount} / {bots.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-500">
            {alwaysOnCount > 0
              ? `${alwaysOnCount} set to 24/7 Always-On`
              : runningCount === 0
              ? 'All processes stopped'
              : `${runningCount} live process${runningCount === 1 ? '' : 'es'}`}
          </div>
        </div>
        <div className="p-4 sm:p-5 border-l border-slate-200 dark:border-slate-800 lg:border-l-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">Process memory</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {usedRam.toFixed(1)} MB
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-500 font-mono tabular-nums">
            {allocatedRam} MB allocated
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Node runtime</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {system ? system.nodeVersion : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-500">
            {system?.pythonAvailable ? `Python ${system.pythonVersion} ready` : 'Python 3 unavailable'}
          </div>
        </div>
        <div className="p-4 sm:p-5 border-l border-slate-200 dark:border-slate-800 lg:border-l-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">Host capacity</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {system ? `${system.cpuCount} vCPU` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-500 font-mono tabular-nums">
            {system ? `${(system.totalMemoryMb / 1024).toFixed(1)} GB host RAM` : 'Loading host'}
          </div>
        </div>
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="server-search" className="sr-only">
            Search bot servers
          </label>
          <input
            id="server-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search servers by name or runtime..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>

        <div className="flex items-center flex-wrap gap-2 self-start">
          <div
            className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-[#11161f] border border-slate-200 dark:border-slate-800"
            role="tablist"
            aria-label="Filter servers by platform"
          >
            {(
              [
                { id: 'all', label: 'All platforms' },
                { id: 'discord', label: 'Discord' },
                { id: 'whatsapp', label: 'WhatsApp' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={platformFilter === tab.id}
                onClick={() => setPlatformFilter(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  platformFilter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div
            className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-[#11161f] border border-slate-200 dark:border-slate-800"
            role="tablist"
            aria-label="Filter servers by status"
          >
            {(
              [
                { id: 'all', label: `All (${bots.length})` },
                { id: 'running', label: `Running (${runningCount})` },
                { id: 'offline', label: `Offline (${bots.length - runningCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Server list */}
      {loading ? (
        <div className="space-y-3" aria-label="Loading bot servers">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] p-10 text-center space-y-3">
          <div className="text-base font-medium text-slate-900 dark:text-slate-100">
            {bots.length === 0 ? 'No bot servers yet' : 'No servers match your filter'}
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {bots.length === 0
              ? 'Create your first Discord or WhatsApp bot server from a template, or choose Blank / Upload Your Bot to deploy a .zip archive.'
              : 'Clear your search query or switch the status filter to see all hosted bots.'}
          </p>
          {bots.length === 0 && (
            <button
              type="button"
              onClick={onOpenCreate}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create first server</span>
            </button>
          )}
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#11161f] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {filtered.map((bot) => {
            const isActive = bot.status === 'running' || bot.status === 'starting';
            const isBusy = busyBotId === bot.id;
            return (
              <div
                key={bot.id}
                className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/80 dark:hover:bg-[#151b26] transition-colors"
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <BotAvatar src={bot.avatarUrl} name={bot.name} size="md" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
                      <button
                        type="button"
                        onClick={() => onSelectBot(bot.id)}
                        className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate cursor-pointer text-left"
                      >
                        {bot.name}
                      </button>
                      <StatusText status={bot.status} />
                    </div>
                    <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className={bot.platform === 'whatsapp' ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''}>
                        {bot.platform === 'whatsapp' ? 'WhatsApp' : 'Discord'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{bot.runtime === 'python' ? 'Python 3' : 'Node.js'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{bot.entryFile}</span>
                      {bot.alwaysOn && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-blue-600 dark:text-blue-400 font-medium">24/7 Always-On</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {isActive ? `Up ${formatUptimeClient(bot.metrics.uptimeSeconds)}` : `${bot.fileCount} files`}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-5 shrink-0">
                  <div className="hidden sm:grid grid-cols-3 gap-5 text-right font-mono tabular-nums text-xs">
                    <div>
                      <div className="text-slate-400 dark:text-slate-500 font-sans">CPU</div>
                      <div className="text-slate-900 dark:text-slate-200 font-medium">
                        {bot.metrics.cpuPercent.toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 dark:text-slate-500 font-sans">RAM</div>
                      <div className="text-slate-900 dark:text-slate-200 font-medium">
                        {bot.metrics.memoryMb.toFixed(1)} MB
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 dark:text-slate-500 font-sans">Limit</div>
                      <div className="text-slate-600 dark:text-slate-400">{bot.memoryLimitMb} MB</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={isActive ? `Stop ${bot.name}` : `Start ${bot.name}`}
                      onClick={() => onPower(bot.id, isActive ? 'stop' : 'start')}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                        isActive
                          ? 'border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isActive ? (
                        <>
                          <Square className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Start</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectBot(bot.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border dark:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Console</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent panel activity */}
      {activity.length > 0 && (
        <section className="space-y-3" aria-label="Recent panel activity">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-200">
            Recent activity
          </h2>
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#11161f] divide-y divide-slate-200 dark:divide-slate-800">
            {activity.slice(0, 6).map((item) => (
              <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0 truncate text-slate-600 dark:text-slate-300">
                  <span className="font-medium text-slate-900 dark:text-slate-100">{item.botName}</span>
                  <span className="mx-2 text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span>{item.action}</span>
                  <span className="mx-2 text-slate-400" aria-hidden="true">
                    —
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">{item.detail}</span>
                </div>
                <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
                  {formatRelativeTime(item.ts)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
