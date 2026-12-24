import { useCallback, useEffect, useState } from 'react';
import { Archive, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { BackupRecord } from '../../shared/types';
import { api } from '../utils/api';
import { formatBytesClient, formatRelativeTime } from '../utils/format';

export function BackupsTab({
  botId,
  onNotify,
  onUpdated,
}: {
  botId: string;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
  onUpdated: () => void;
}) {
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState<BackupRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listBackups(botId);
      setBackups(res.backups);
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
    setCreating(true);
    try {
      const res = await api.createBackup(botId, name.trim() || undefined);
      setBackups((prev) => [res.backup, ...prev]);
      setName('');
      onNotify(`Created backup "${res.backup.name}"`);
      onUpdated();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleRestore = async () => {
    if (!confirmRestore) return;
    try {
      await api.restoreBackup(botId, confirmRestore.id);
      onNotify(`Restored "${confirmRestore.name}".`);
      setConfirmRestore(null);
      onUpdated();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDelete = async (backup: BackupRecord) => {
    try {
      await api.deleteBackup(botId, backup.id);
      setBackups((prev) => prev.filter((b) => b.id !== backup.id));
      onNotify(`Deleted "${backup.name}".`);
      onUpdated();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCreate}
        className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] flex flex-col sm:flex-row sm:items-end gap-3"
      >
        <div className="flex-1 space-y-1.5">
          <label htmlFor="backup-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Create snapshot backup
          </label>
          <input
            id="backup-name"
            type="text"
            maxLength={64}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Optional label (e.g. Before command refactor)"
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{creating ? 'Creating...' : 'Create backup'}</span>
        </button>
      </form>

      {confirmRestore && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30">
          <div className="text-sm text-amber-900 dark:text-amber-200">
            Restore <span className="font-medium">{confirmRestore.name}</span>? The bot will be stopped and current files overwritten.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleRestore()}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
            >
              Restore now
            </button>
            <button
              type="button"
              onClick={() => setConfirmRestore(null)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#11161f] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading backups...</div>
        ) : backups.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">No backups yet</div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Snapshots copy all bot source and config files (excluding node_modules) so you can roll back anytime.
            </p>
          </div>
        ) : (
          backups.map((b) => (
            <div key={b.id} className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Archive className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{b.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {formatBytesClient(b.sizeBytes)} · {b.fileCount} files · {formatRelativeTime(b.createdAt)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmRestore(b)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Restore</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete backup ${b.name}`}
                  onClick={() => void handleDelete(b)}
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
