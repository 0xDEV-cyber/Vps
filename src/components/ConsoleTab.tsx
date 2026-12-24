import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  Skull,
  Square,
  Trash2,
} from 'lucide-react';
import type { BotServerSummary, ConsoleLogLine, WsServerMessage } from '../../shared/types';
import { api, buildWsUrl } from '../utils/api';
import { formatBytesClient, formatUptimeClient } from '../utils/format';
import { Sparkline } from './Sparkline';
import { StatusText } from './StatusText';

export function ConsoleTab({
  bot,
  busy,
  onPower,
  onBotUpdated,
  onNotify,
}: {
  bot: BotServerSummary;
  busy: boolean;
  onPower: (action: 'start' | 'restart' | 'stop' | 'kill') => void;
  onBotUpdated: (patch: Partial<BotServerSummary>) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [logs, setLogs] = useState<ConsoleLogLine[]>([]);
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [wsConnected, setWsConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedPair, setCopiedPair] = useState(false);
  const [confirmResetSession, setConfirmResetSession] = useState(false);
  const [resettingSession, setResettingSession] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let active = true;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!active) return;
      const ws = new WebSocket(buildWsUrl(bot.id));
      wsRef.current = ws;

      ws.onopen = () => {
        if (active) setWsConnected(true);
      };

      ws.onmessage = (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(event.data) as WsServerMessage;
          if (msg.type === 'init') {
            setLogs(msg.logs);
            onBotUpdated({ status: msg.status, metrics: msg.metrics });
          } else if (msg.type === 'log') {
            setLogs((prev) => {
              if (prev.some((l) => l.id === msg.line.id)) return prev;
              return [...prev, msg.line].slice(-500);
            });
          } else if (msg.type === 'status') {
            onBotUpdated({ status: msg.status, metrics: msg.metrics });
          } else if (msg.type === 'metrics') {
            onBotUpdated({ metrics: msg.metrics });
          } else if (msg.type === 'cleared') {
            setLogs([]);
          }
        } catch {
          // ignore invalid frame
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connect, 2000);
      };
    };

    connect();
    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bot.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs]);

  const sendCommand = async (raw?: string) => {
    const text = (raw ?? command).trim();
    if (!text) return;
    if (!raw) setCommand('');
    setHistory((prev) => [text, ...prev.filter((c) => c !== text)].slice(0, 20));
    setHistoryIdx(-1);
    try {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'command', command: text }));
      } else {
        await api.sendCommand(bot.id, text);
      }
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleClear = async () => {
    try {
      await api.clearLogs(bot.id);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleCopy = async () => {
    const content = logs.map((l) => `[${new Date(l.ts).toLocaleTimeString()}] ${l.text}`).join('\n');
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Clipboard access denied.', 'error');
    }
  };

  const isRunning = bot.status === 'running' || bot.status === 'starting';
  const cpuValues = bot.metrics.history.map((p) => p.cpuPercent);
  const ramValues = bot.metrics.history.map((p) => p.memoryMb);
  const quickCommands =
    bot.platform === 'whatsapp' ? ['help', 'ping', 'status', 'session'] : ['help', 'ping', 'status'];

  const handleResetSession = async () => {
    setResettingSession(true);
    try {
      const res = await api.resetWhatsAppSession(bot.id, isRunning);
      onBotUpdated(res.bot);
      setConfirmResetSession(false);
      onNotify('Cleared WhatsApp auth_info/ session.');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setResettingSession(false);
    }
  };

  const handleCopyPairing = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedPair(true);
      setTimeout(() => setCopiedPair(false), 1800);
    } catch {
      onNotify('Clipboard unavailable.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Power controls bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center flex-wrap gap-x-4 gap-y-1">
          <StatusText status={bot.status} className="text-sm" />
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            {bot.runtime === 'python' ? `python3 ${bot.entryFile}` : `node ${bot.entryFile}`}
          </span>
          {bot.metrics.pid && (
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              PID {bot.metrics.pid}
            </span>
          )}
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || isRunning}
            onClick={() => onPower('start')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Start</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onPower('restart')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11161f] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Restart</span>
          </button>
          <button
            type="button"
            disabled={busy || !isRunning}
            onClick={() => onPower('stop')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Square className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Stop</span>
          </button>
          {isRunning && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onPower('kill')}
              aria-label="Force kill bot process"
              title="Force kill (SIGKILL)"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <Skull className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kill</span>
            </button>
          )}
        </div>
      </div>

      {/* WhatsApp Session & Pairing bar */}
      {bot.platform === 'whatsapp' && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              WhatsApp session ·{' '}
              <span
                className={
                  bot.whatsappSession?.credsPresent
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                {bot.whatsappSession?.credsPresent ? 'Linked (creds.json found)' : 'Not paired yet'}
              </span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {bot.whatsappSession?.pairingCode
                ? 'Enter the pairing code in WhatsApp → Linked Devices → Link with phone number.'
                : `${bot.whatsappSession?.sessionFileCount ?? 0} file(s) in auth_info/ · Set WA_PHONE_NUMBER in Startup to request a pairing code.`}
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2 shrink-0">
            {bot.whatsappSession?.pairingCode && (
              <button
                type="button"
                onClick={() => void handleCopyPairing(bot.whatsappSession!.pairingCode!)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold rounded-lg border border-blue-200 dark:border-blue-900/70 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 cursor-pointer"
              >
                <span>{bot.whatsappSession.pairingCode}</span>
                {copiedPair ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            )}
            {confirmResetSession ? (
              <>
                <button
                  type="button"
                  disabled={resettingSession}
                  onClick={() => void handleResetSession()}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-500 text-white cursor-pointer disabled:opacity-50"
                >
                  {resettingSession ? 'Clearing...' : 'Confirm reset'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetSession(false)}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetSession(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset session</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Console terminal */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0d1117] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-800 bg-[#11161f]">
          <div className="flex items-center gap-2 text-xs text-slate-300 font-medium whitespace-nowrap">
            {wsConnected && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <span>Live console</span>
            <span className="hidden sm:inline text-slate-500">·</span>
            <span className="hidden sm:inline text-slate-400 font-normal">
              {wsConnected ? 'Stream connected' : 'Reconnecting...'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy console logs"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-400 hover:text-slate-100 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear console logs"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-400 hover:text-slate-100 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div
          ref={scrollRef}
          data-testid="console-output"
          className="console-scroll h-[430px] overflow-y-auto px-4 py-3 font-mono text-[13px] leading-relaxed space-y-0.5 text-slate-200"
        >
          {logs.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 space-y-1.5 px-4">
              <div className="text-sm text-slate-400">No console output yet</div>
              <div className="text-xs max-w-sm">
                Click Start to launch {bot.name}. Live stdout and stderr lines stream here in real time.
              </div>
            </div>
          ) : (
            logs.map((line) => (
              <div key={line.id} className="flex items-start gap-3 break-words">
                <span className="text-slate-500 text-xs tabular-nums shrink-0 select-none pt-0.5">
                  {new Date(line.ts).toLocaleTimeString([], { hour12: false })}
                </span>
                <span
                  className={
                    line.stream === 'stderr'
                      ? 'text-rose-400 whitespace-pre-wrap'
                      : line.stream === 'system'
                      ? 'text-sky-400 whitespace-pre-wrap'
                      : line.stream === 'stdin'
                      ? 'text-amber-300 whitespace-pre-wrap'
                      : 'text-slate-200 whitespace-pre-wrap'
                  }
                >
                  {line.text}
                </span>
              </div>
            ))
          )}
        </div>

        {/* Command input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendCommand();
          }}
          className="flex items-center gap-2 px-3 py-2.5 border-t border-slate-800 bg-[#11161f]"
        >
          <span className="font-mono text-sm text-blue-400 pl-1 select-none" aria-hidden="true">
            $
          </span>
          <label htmlFor="console-cmd" className="sr-only">
            Send command to bot process
          </label>
          <input
            id="console-cmd"
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' && history.length > 0) {
                e.preventDefault();
                const next = Math.min(history.length - 1, historyIdx + 1);
                setHistoryIdx(next);
                setCommand(history[next]);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const next = historyIdx - 1;
                setHistoryIdx(next);
                setCommand(next >= 0 ? history[next] : '');
              }
            }}
            placeholder={
              bot.platform === 'whatsapp'
                ? 'Type a command (help, ping, status, session, pair) and press Enter...'
                : 'Type a command (help, ping, status) and press Enter...'
            }
            className="flex-1 bg-transparent text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <div className="hidden md:flex items-center gap-1 pr-1">
            {quickCommands.map((quick) => (
              <button
                key={quick}
                type="button"
                onClick={() => void sendCommand(quick)}
                className="px-2 py-1 text-xs font-mono text-slate-400 hover:text-slate-100 rounded hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {quick}
              </button>
            ))}
          </div>
          <button
            type="submit"
            aria-label="Send console command"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Send</span>
          </button>
        </form>
      </div>

      {/* Live metrics row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] flex flex-col justify-between">
          <div className="text-xs text-slate-500 dark:text-slate-400">Uptime</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {isRunning ? formatUptimeClient(bot.metrics.uptimeSeconds) : '0s'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-500 font-mono tabular-nums">
            {bot.alwaysOn ? '24/7 Always-On' : bot.autoRestart ? 'Auto-restart on' : 'Auto-restart off'} ·{' '}
            {bot.metrics.restartCount} restart{bot.metrics.restartCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] flex flex-col justify-between">
          <div className="text-xs text-slate-500 dark:text-slate-400">Disk usage</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {formatBytesClient(bot.metrics.diskBytes)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-500 font-mono tabular-nums">
            Limit {bot.diskLimitMb} MB · {bot.fileCount} files
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">CPU usage</span>
            <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
              {bot.metrics.cpuPercent.toFixed(1)}%
            </span>
          </div>
          <Sparkline
            values={cpuValues}
            max={Math.max(25, bot.cpuLimitPercent)}
            color="#3b82f6"
            label="CPU usage over time"
          />
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">Memory</span>
            <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
              {bot.metrics.memoryMb.toFixed(1)} MB
            </span>
          </div>
          <Sparkline
            values={ramValues}
            max={Math.max(64, bot.memoryLimitMb / 4)}
            color="#10b981"
            label="Memory usage over time"
          />
        </div>
      </div>
    </div>
  );
}
