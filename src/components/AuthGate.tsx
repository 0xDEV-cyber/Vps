import { useState } from 'react';
import { Lock } from 'lucide-react';
import { api, setAuthToken } from '../utils/api';

export function AuthGate({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.login(password);
      setAuthToken(res.token);
      onAuthenticated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0e14] px-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] p-6 space-y-5">
        <div className="space-y-1.5 text-center">
          <div className="mx-auto w-10 h-10 rounded-lg bg-blue-600/10 text-blue-500 flex items-center justify-center">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
            Unlock RelayHost
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enter your admin password to manage your Discord bots.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="unlock-pass" className="sr-only">
              Admin password
            </label>
            <input
              id="unlock-pass"
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Admin password"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
          {error && (
            <div className="text-xs text-rose-600 dark:text-rose-400" role="alert">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Verifying...' : 'Unlock panel'}
          </button>
        </form>
      </div>
    </div>
  );
}
