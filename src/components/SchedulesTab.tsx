import { useCallback, useEffect, useState } from 'react';
import { Clock, Plus, Trash2 } from 'lucide-react';
import type { ScheduleAction, ScheduleRecord } from '../../shared/types';
import { api } from '../utils/api';
import { formatIntervalClient, formatRelativeTime } from '../utils/format';

export function SchedulesTab({
  botId,
  onNotify,
  onUpdated,
}: {
  botId: string;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
  onUpdated: () => void;
}) {
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [action, setAction] = useState<ScheduleAction>('restart');
  const [intervalMinutes, setIntervalMinutes] = useState(1440);
  const [command, setCommand] = useState('status');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listSchedules(botId);
      setSchedules(res.schedules);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [botId, onNotify]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('Enter a schedule name.', 'error');
      return;
    }
    setCreating(true);
    try {
      const res = await api.createSchedule(botId, {
        name: name.trim(),
        action,
        intervalMinutes,
        command: action === 'command' ? command : '',
        enabled: true,
      });
      setSchedules((prev) => [...prev, res.schedule]);
      setName('');
      onNotify(`Schedule "${res.schedule.name}" created.`);
      onUpdated();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (sched: ScheduleRecord) => {
    try {
      const res = await api.updateSchedule(botId, sched.id, { enabled: !sched.enabled });
      setSchedules((prev) => prev.map((s) => (s.id === sched.id ? res.schedule : s)));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDelete = async (sched: ScheduleRecord) => {
    try {
      await api.deleteSchedule(botId, sched.id);
      setSchedules((prev) => prev.filter((s) => s.id !== sched.id));
      onNotify(`Removed schedule "${sched.name}".`);
      onUpdated();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCreate}
        className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-4"
      >
        <div className="text-sm font-semibold font-display text-slate-900 dark:text-slate-100">
          Add automated schedule
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 space-y-1.5">
            <label htmlFor="sched-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Task name
            </label>
            <input
              id="sched-name"
              type="text"
              maxLength={64}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Daily Bot Restart"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sched-action" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Action
            </label>
            <select
              id="sched-action"
              value={action}
              onChange={(e) => setAction(e.target.value as ScheduleAction)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value="restart">Restart server</option>
              <option value="backup">Create backup</option>
              <option value="command">Send command</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sched-interval" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Frequency
            </label>
            <select
              id="sched-interval"
              value={intervalMinutes}
              onChange={(e) => setIntervalMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value={15}>Every 15m</option>
              <option value={60}>Hourly</option>
              <option value={360}>Every 6h</option>
              <option value={720}>Every 12h</option>
              <option value={1440}>Daily</option>
            </select>
          </div>
        </div>

        {action === 'command' && (
          <div className="space-y-1.5">
            <label htmlFor="sched-cmd" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Console command
            </label>
            <input
              id="sched-cmd"
              type="text"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="status"
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{creating ? 'Saving...' : 'Create schedule'}</span>
          </button>
        </div>
      </form>

      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#11161f] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading schedules...</div>
        ) : schedules.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">No automated schedules</div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Schedule recurring backups, restarts, or stdin commands directly on the server.
            </p>
          </div>
        ) : (
          schedules.map((sched) => (
            <div key={sched.id} className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Clock className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {sched.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize">{sched.action}</span>
                    {sched.command && <span className="font-mono"> ({sched.command})</span>}
                    <span className="mx-1.5">·</span>
                    <span>{formatIntervalClient(sched.intervalMinutes)}</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono tabular-nums">
                      {sched.enabled ? `Next ${formatRelativeTime(sched.nextRunAt)}` : 'Paused'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleToggle(sched)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                    sched.enabled
                      ? 'border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {sched.enabled ? 'Enabled' : 'Paused'}
                </button>
                <button
                  type="button"
                  aria-label={`Delete schedule ${sched.name}`}
                  onClick={() => void handleDelete(sched)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
