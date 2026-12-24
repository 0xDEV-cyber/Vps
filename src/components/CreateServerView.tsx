import { useState } from 'react';
import { ArrowLeft, Check, Plus } from 'lucide-react';
import type { BotPlatform, BotTemplateId, HostCapabilities, TemplateDefinition } from '../../shared/types';

export function CreateServerView({
  templates,
  system,
  onCreate,
  onCancel,
}: {
  templates: TemplateDefinition[];
  system: HostCapabilities | null;
  onCreate: (payload: {
    name: string;
    description: string;
    templateId: BotTemplateId;
    memoryLimitMb: number;
    cpuLimitPercent: number;
    diskLimitMb: number;
    autoRestart: boolean;
    alwaysOn: boolean;
  }) => Promise<void>;
  onCancel: () => void;
}) {
  const [platformTab, setPlatformTab] = useState<BotPlatform>('whatsapp');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [templateId, setTemplateId] = useState<BotTemplateId>('whatsapp-baileys');
  const [memoryLimitMb, setMemoryLimitMb] = useState(512);
  const [cpuLimitPercent, setCpuLimitPercent] = useState(100);
  const [diskLimitMb, setDiskLimitMb] = useState(2048);
  const [autoRestart, setAutoRestart] = useState(true);
  const [alwaysOn, setAlwaysOn] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleTemplates = templates.filter((t) => t.platform === platformTab);

  const switchPlatform = (next: BotPlatform) => {
    setPlatformTab(next);
    const first = templates.find((t) => t.platform === next);
    if (first) setTemplateId(first.id);
    if (next === 'whatsapp') {
      setAlwaysOn(true);
      setAutoRestart(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Enter a server name with at least 2 characters.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onCreate({
        name: name.trim(),
        description: description.trim(),
        templateId,
        memoryLimitMb,
        cpuLimitPercent,
        diskLimitMb,
        autoRestart: autoRestart || alwaysOn,
        alwaysOn,
      });
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-5 sm:px-8 py-7 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to servers</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Create bot server
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Choose a starter template, allocate resources, and launch your isolated bot workspace.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-7">
        {/* Templates */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Platform & starter template
            </div>
            <div
              className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-[#11161f] border border-slate-200 dark:border-slate-800 self-start"
              role="tablist"
              aria-label="Choose bot platform"
            >
              <button
                type="button"
                role="tab"
                aria-selected={platformTab === 'whatsapp'}
                onClick={() => switchPlatform('whatsapp')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  platformTab === 'whatsapp'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                WhatsApp
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={platformTab === 'discord'}
                onClick={() => switchPlatform('discord')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  platformTab === 'discord'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Discord
              </button>
            </div>
          </div>
          <div
            className={`grid grid-cols-1 gap-3 ${
              visibleTemplates.length === 3 ? 'md:grid-cols-3' : 'sm:grid-cols-2'
            }`}
          >
            {visibleTemplates.map((tpl) => {
              const selected = tpl.id === templateId;
              const disabledPython = tpl.runtime === 'python' && system && !system.pythonAvailable;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={Boolean(disabledPython)}
                  onClick={() => setTemplateId(tpl.id)}
                  className={`text-left p-4 rounded-xl border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    selected
                      ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {tpl.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {tpl.tags.join(' · ')}
                      </div>
                    </div>
                    {selected && (
                      <span className="w-5 h-5 rounded-md bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {tpl.description}
                  </p>
                  {disabledPython && (
                    <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                      Python 3 is not installed on this host.
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Details */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f]">
          <div className="space-y-1.5">
            <label htmlFor="bot-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Server name
            </label>
            <input
              id="bot-name"
              type="text"
              required
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alert Bot"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="bot-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Description (optional)
            </label>
            <input
              id="bot-desc"
              type="text"
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Stream alerts and webhook relay"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="bot-ram" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Memory allocation (MB)
            </label>
            <select
              id="bot-ram"
              value={memoryLimitMb}
              onChange={(e) => setMemoryLimitMb(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value={256}>256 MB</option>
              <option value={512}>512 MB</option>
              <option value={1024}>1024 MB</option>
              <option value={2048}>2048 MB</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="bot-cpu" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                CPU quota (%)
              </label>
              <select
                id="bot-cpu"
                value={cpuLimitPercent}
                onChange={(e) => setCpuLimitPercent(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                <option value={50}>50%</option>
                <option value={100}>100%</option>
                <option value={200}>200%</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="bot-disk" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Disk quota (MB)
              </label>
              <select
                id="bot-disk"
                value={diskLimitMb}
                onChange={(e) => setDiskLimitMb(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                <option value={1024}>1024 MB</option>
                <option value={2048}>2048 MB</option>
                <option value={5120}>5120 MB</option>
              </select>
            </div>
          </div>

          <div className="md:col-span-2 pt-1 space-y-2.5">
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
                <span className="font-medium text-slate-900 dark:text-slate-100">Keep running 24/7 (Always-On)</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  Auto-starts when the panel boots, restarts with exponential backoff on any exit, and monitors memory limits.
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
              <span>Auto-restart on unexpected crash</span>
            </label>
          </div>
        </div>

        {error && (
          <div className="text-sm text-rose-600 dark:text-rose-400" role="alert">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{submitting ? 'Provisioning...' : 'Create server'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
