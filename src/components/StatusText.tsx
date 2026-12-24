import type { BotStatus } from '../../shared/types';
import { CircleAlert, CircleCheck, CircleStop, LoaderCircle } from 'lucide-react';

const STATUS_CONFIG: Record<
  BotStatus,
  { label: string; colorClass: string; Icon: typeof CircleCheck; spin?: boolean }
> = {
  running: {
    label: 'Running',
    colorClass: 'text-emerald-600 dark:text-emerald-400',
    Icon: CircleCheck,
  },
  starting: {
    label: 'Starting',
    colorClass: 'text-amber-600 dark:text-amber-400',
    Icon: LoaderCircle,
    spin: true,
  },
  stopping: {
    label: 'Stopping',
    colorClass: 'text-amber-600 dark:text-amber-400',
    Icon: LoaderCircle,
    spin: true,
  },
  crashed: {
    label: 'Crashed',
    colorClass: 'text-rose-600 dark:text-rose-400',
    Icon: CircleAlert,
  },
  offline: {
    label: 'Offline',
    colorClass: 'text-slate-500 dark:text-slate-400',
    Icon: CircleStop,
  },
};

export function StatusText({ status, className = '' }: { status: BotStatus; className?: string }) {
  const { label, colorClass, Icon, spin } = STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${colorClass} ${className}`}>
      <Icon className={`w-3.5 h-3.5 shrink-0 ${spin ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
