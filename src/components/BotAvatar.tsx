import { useState } from 'react';
import { Bot } from 'lucide-react';

export function BotAvatar({
  src,
  name,
  size = 'md',
}: {
  src: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const dim =
    size === 'sm' ? 'w-8 h-8 rounded-lg' : size === 'lg' ? 'w-12 h-12 rounded-xl' : 'w-10 h-10 rounded-lg';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={`${name} icon`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dim} object-cover border border-slate-200 dark:border-slate-800 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dim} flex items-center justify-center bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 shrink-0`}
      aria-hidden="true"
    >
      <Bot className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />
    </div>
  );
}
