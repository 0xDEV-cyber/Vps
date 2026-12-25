import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Clock,
  FolderOpen,
  Menu,
  Package,
  Plus,
  Server,
  Settings,
  Sliders,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ActivityEvent,
  BotServerSummary,
  BotTemplateId,
  HostCapabilities,
  TemplateDefinition,
} from '../shared/types';
import { api } from './utils/api';
import { AuthGate } from './components/AuthGate';
import { BotAvatar } from './components/BotAvatar';
import { StatusText } from './components/StatusText';
import { ServersView } from './components/ServersView';
import { CreateServerView } from './components/CreateServerView';
import { ConsoleTab } from './components/ConsoleTab';
import { FilesTab } from './components/FilesTab';
import { PackagesTab } from './components/PackagesTab';
import { StartupTab } from './components/StartupTab';
import { BackupsTab } from './components/BackupsTab';
import { SchedulesTab } from './components/SchedulesTab';
import { SettingsTab } from './components/SettingsTab';
import { PanelSettingsView } from './components/PanelSettingsView';

type ServerTab = 'console' | 'files' | 'packages' | 'startup' | 'backups' | 'schedules' | 'settings';
type RouteView = 'servers' | 'create' | 'panel-settings' | 'bot';

const SERVER_TABS: { id: ServerTab; label: string; Icon: typeof Terminal }[] = [
  { id: 'console', label: 'Console', Icon: Terminal },
  { id: 'files', label: 'Files', Icon: FolderOpen },
  { id: 'packages', label: 'Packages', Icon: Package },
  { id: 'startup', label: 'Startup', Icon: Wrench },
  { id: 'backups', label: 'Backups', Icon: Archive },
  { id: 'schedules', label: 'Schedules', Icon: Clock },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('relayhost-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [authChecked, setAuthChecked] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(false);

  const [view, setView] = useState<RouteView>('servers');
  const [activeBotId, setActiveBotId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ServerTab>('console');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [bots, setBots] = useState<BotServerSummary[]>([]);
  const [templates, setTemplates] = useState<TemplateDefinition[]>([]);
  const [system, setSystem] = useState<HostCapabilities | null>(null);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyBotId, setBusyBotId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' } | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('relayhost-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const notify = useCallback((msg: string, tone: 'info' | 'error' = 'info') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3200);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [botsRes, tplRes, sysRes, actRes] = await Promise.all([
        api.listBots(),
        api.templates(),
        api.systemInfo(),
        api.activity(),
      ]);
      setBots(botsRes.bots);
      setTemplates(tplRes.templates);
      setSystem(sysRes);
      setActivity(actRes.activity);
    } catch (err) {
      if ((err as Error).message.includes('Authentication required')) {
        setNeedsAuth(true);
      } else {
        notify((err as Error).message, 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const checkAuthAndLoad = useCallback(async () => {
    try {
      const status = await api.authStatus();
      setAuthChecked(true);
      if (status.authRequired && !status.authenticated) {
        setNeedsAuth(true);
        setLoading(false);
        return;
      }
      setNeedsAuth(false);
      await loadAll();
    } catch {
      setAuthChecked(true);
      setLoading(false);
    }
  }, [loadAll]);

  useEffect(() => {
    void checkAuthAndLoad();
  }, [checkAuthAndLoad]);

  // Periodically refresh list/metrics on overview
  useEffect(() => {
    if (needsAuth || !authChecked || view !== 'servers') return;
    const timer = window.setInterval(() => {
      void api.listBots().then((r) => setBots(r.bots)).catch(() => {});
    }, 4000);
    return () => window.clearInterval(timer);
  }, [needsAuth, authChecked, view]);

  const refreshSingleBot = useCallback(async (botId: string) => {
    try {
      const res = await api.getBot(botId);
      setBots((prev) => prev.map((b) => (b.id === botId ? res.bot : b)));
      const act = await api.activity();
      setActivity(act.activity);
    } catch {
      // ignore transient error
    }
  }, []);

  const handlePower = async (botId: string, action: 'start' | 'restart' | 'stop' | 'kill') => {
    setBusyBotId(botId);
    try {
      const res = await api.power(botId, action);
      setBots((prev) => prev.map((b) => (b.id === botId ? res.bot : b)));
      const act = await api.activity();
      setActivity(act.activity);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setBusyBotId(null);
    }
  };

  const handleSelectBot = (botId: string, tab: ServerTab = 'console') => {
    setActiveBotId(botId);
    setActiveTab(tab);
    setView('bot');
    setMobileNavOpen(false);
  };

  const handleCreateBot = async (payload: {
    name: string;
    description: string;
    templateId: BotTemplateId;
    platform?: 'discord' | 'whatsapp';
    memoryLimitMb: number;
    cpuLimitPercent: number;
    diskLimitMb: number;
    autoRestart: boolean;
    alwaysOn: boolean;
  }) => {
    const res = await api.createBot(payload);
    setBots((prev) => [...prev, res.bot]);
    setActiveBotId(res.bot.id);
    setActiveTab('console');
    setView('bot');
    notify(`Created server "${res.bot.name}".`);
    void api.activity().then((r) => setActivity(r.activity)).catch(() => {});
  };

  const patchBotLocal = useCallback((botId: string, patch: Partial<BotServerSummary>) => {
    setBots((prev) => prev.map((b) => (b.id === botId ? { ...b, ...patch } : b)));
  }, []);

  const activeBot = bots.find((b) => b.id === activeBotId) || null;

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0b0e14] flex items-center justify-center text-sm text-slate-500">
        Loading RelayHost...
      </div>
    );
  }

  if (needsAuth) {
    return (
      <AuthGate
        onAuthenticated={() => {
          setNeedsAuth(false);
          setLoading(true);
          void loadAll();
        }}
      />
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={() => {
            setView('servers');
            setMobileNavOpen(false);
          }}
          className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100 cursor-pointer whitespace-nowrap shrink-0"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="24" height="24" rx="6" fill="#2563eb" />
            <path d="M7 8.5L12 6L17 8.5V15.5L12 18L7 15.5V8.5Z" stroke="white" strokeWidth="1.6" />
            <path d="M12 6V18M7 8.5L12 11L17 8.5" stroke="white" strokeWidth="1.4" strokeOpacity="0.85" />
          </svg>
          <span className="font-display text-base font-bold tracking-tight">RelayHost</span>
        </button>

        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Panel navigation">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              setView('servers');
              setMobileNavOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
              view === 'servers'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <Server className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Servers</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setView('create');
              setMobileNavOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
              view === 'create'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Create server</span>
          </button>
        </div>

        {/* Active server navigation */}
        {activeBot && (
          <div className="space-y-1 pt-4 border-t border-slate-200 dark:border-slate-800/80">
            <div className="px-3 pb-1.5 text-xs font-medium text-slate-400 dark:text-slate-500 truncate">
              {activeBot.name}
            </div>
            {SERVER_TABS.map(({ id, label, Icon }) => {
              const isSelected = view === 'bot' && activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectBot(activeBot.id, id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick switch servers */}
        {bots.length > 0 && view !== 'bot' && (
          <div className="space-y-1 pt-4 border-t border-slate-200 dark:border-slate-800/80">
            <div className="px-3 pb-1.5 text-xs font-medium text-slate-400 dark:text-slate-500">
              Hosted bots
            </div>
            {bots.map((bot) => (
              <button
                key={bot.id}
                type="button"
                onClick={() => handleSelectBot(bot.id, 'console')}
                className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/60 rounded-lg cursor-pointer"
              >
                <span className="truncate font-medium">{bot.name}</span>
                <span
                  className={`shrink-0 ${
                    bot.status === 'running'
                      ? 'text-emerald-500'
                      : bot.status === 'crashed'
                      ? 'text-rose-500'
                      : 'text-slate-400'
                  }`}
                >
                  {bot.status === 'running' ? 'On' : bot.status === 'crashed' ? 'Err' : 'Off'}
                </span>
              </button>
            ))}
          </div>
        )}
      </nav>

      {/* Bottom link */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={() => {
            setView('panel-settings');
            setMobileNavOpen(false);
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            view === 'panel-settings'
              ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <Sliders className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Panel settings</span>
        </button>
      </div>
    </div>
  );

  const activeTabLabel = SERVER_TABS.find((t) => t.id === activeTab)?.label || 'Console';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-[#0b0e14] dark:text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0f131b] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            aria-hidden="true"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] bg-white dark:bg-[#0f131b] border-r border-slate-200 dark:border-slate-800 h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="h-14 px-5 sm:px-8 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#0b0e14]/90 backdrop-blur-sm sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav className="flex items-center gap-2 text-sm min-w-0" aria-label="Breadcrumb">
              <button
                type="button"
                onClick={() => setView('servers')}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Servers
              </button>
              {view === 'create' && (
                <>
                  <span className="text-slate-400">/</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    Create server
                  </span>
                </>
              )}
              {view === 'panel-settings' && (
                <>
                  <span className="text-slate-400">/</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    Panel settings
                  </span>
                </>
              )}
              {view === 'bot' && activeBot && (
                <>
                  <span className="text-slate-400">/</span>
                  <span className="text-slate-600 dark:text-slate-300 truncate">{activeBot.name}</span>
                  <span className="hidden sm:inline text-slate-400">/</span>
                  <span className="hidden sm:inline font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {activeTabLabel}
                  </span>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {view === 'bot' && activeBot ? (
              <StatusText status={activeBot.status} />
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                {bots.filter((b) => b.status === 'running' || b.status === 'starting').length} running · {bots.length} total
              </span>
            )}
          </div>
        </header>

        {/* Main view */}
        <main className="flex-1">
          {view === 'servers' && (
            <ServersView
              bots={bots}
              system={system}
              activity={activity}
              loading={loading}
              busyBotId={busyBotId}
              onSelectBot={(id) => handleSelectBot(id, 'console')}
              onPower={(id, action) => void handlePower(id, action)}
              onOpenCreate={() => setView('create')}
            />
          )}

          {view === 'create' && (
            <CreateServerView
              templates={templates}
              system={system}
              onCreate={handleCreateBot}
              onCancel={() => setView('servers')}
            />
          )}

          {view === 'panel-settings' && (
            <PanelSettingsView
              theme={theme}
              system={system}
              onToggleTheme={setTheme}
              onRefreshSystem={async () => {
                const sys = await api.systemInfo();
                setSystem(sys);
              }}
              onLoggedOut={() => setNeedsAuth(true)}
              onNotify={notify}
            />
          )}

          {view === 'bot' && activeBot && (
            <div className="max-w-6xl mx-auto px-5 sm:px-8 py-6 space-y-6">
              {/* Server header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <BotAvatar src={activeBot.avatarUrl} name={activeBot.name} size="lg" />
                  <div className="min-w-0 space-y-0.5">
                    <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                      {activeBot.name}
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">
                      {activeBot.description}
                    </p>
                  </div>
                </div>
              </div>

              {/* Horizontal tab bar (tablet & mobile; desktop uses the left sidebar) */}
              <div
                className="lg:hidden flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 pb-px"
                role="tablist"
                aria-label="Bot server sections"
              >
                {SERVER_TABS.map(({ id, label }) => {
                  const selected = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      ref={(el) => {
                        if (selected && el) {
                          el.scrollIntoView({ inline: 'nearest', block: 'nearest' });
                        }
                      }}
                      onClick={() => setActiveTab(id)}
                      className={`px-3 py-2.5 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                        selected
                          ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                          : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {activeTab === 'console' && (
                <ConsoleTab
                  bot={activeBot}
                  busy={busyBotId === activeBot.id}
                  onPower={(action) => void handlePower(activeBot.id, action)}
                  onBotUpdated={(patch) => patchBotLocal(activeBot.id, patch)}
                  onNotify={notify}
                />
              )}
              {activeTab === 'files' && (
                <FilesTab
                  botId={activeBot.id}
                  onNotify={notify}
                  onFilesChanged={() => void refreshSingleBot(activeBot.id)}
                  onBotUpdated={(patch) => patchBotLocal(activeBot.id, patch)}
                />
              )}
              {activeTab === 'packages' && (
                <PackagesTab
                  bot={activeBot}
                  onNotify={notify}
                  onUpdated={() => void refreshSingleBot(activeBot.id)}
                />
              )}
              {activeTab === 'startup' && (
                <StartupTab
                  bot={activeBot}
                  system={system}
                  onSaved={(updated) => setBots((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))}
                  onNotify={notify}
                />
              )}
              {activeTab === 'backups' && (
                <BackupsTab
                  botId={activeBot.id}
                  onNotify={notify}
                  onUpdated={() => void refreshSingleBot(activeBot.id)}
                />
              )}
              {activeTab === 'schedules' && (
                <SchedulesTab
                  botId={activeBot.id}
                  onNotify={notify}
                  onUpdated={() => void refreshSingleBot(activeBot.id)}
                />
              )}
              {activeTab === 'settings' && (
                <SettingsTab
                  bot={activeBot}
                  templates={templates}
                  onSaved={(updated) => setBots((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))}
                  onDeleted={() => {
                    setBots((prev) => prev.filter((b) => b.id !== activeBot.id));
                    setActiveBotId(null);
                    setView('servers');
                  }}
                  onNotify={notify}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {/* Subtle toast feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg border text-sm font-medium shadow-lg transition-opacity ${
            toast.tone === 'error'
              ? 'bg-rose-600 border-rose-500 text-white'
              : 'bg-slate-900 dark:bg-slate-100 border-slate-800 dark:border-slate-200 text-white dark:text-slate-900'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
