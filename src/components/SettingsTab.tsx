import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, Save, Trash2 } from 'lucide-react';
import type { BotServerSummary, BotTemplateId, TemplateDefinition } from '../../shared/types';
import { api } from '../utils/api';
import { buildDiscordInviteUrlClient, buildWhatsAppChatUrlClient } from '../utils/format';

export function SettingsTab({
  bot,
  templates,
  onSaved,
  onDeleted,
  onNotify,
}: {
  bot: BotServerSummary;
  templates: TemplateDefinition[];
  onSaved: (updated: BotServerSummary) => void;
  onDeleted: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [name, setName] = useState(bot.name);
  const [description, setDescription] = useState(bot.description);
  const [saving, setSaving] = useState(false);

  const clientIdEnv = bot.env.find((e) => e.key === 'CLIENT_ID')?.value || '';
  const waPhoneEnv = bot.env.find((e) => e.key === 'WA_PHONE_NUMBER')?.value || '';
  const [clientId, setClientId] = useState(clientIdEnv);
  const [permissions, setPermissions] = useState('8');
  const [waPhone, setWaPhone] = useState(waPhoneEnv);
  const [waMessage, setWaMessage] = useState('!help');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [reinstallTpl, setReinstallTpl] = useState<BotTemplateId>(bot.templateId);
  const [confirmReinstall, setConfirmReinstall] = useState(false);

  const [deleteConfirm, setDeleteConfirm] = useState('');

  useEffect(() => {
    setName(bot.name);
    setDescription(bot.description);
    setReinstallTpl(bot.templateId);
    setClientId(bot.env.find((e) => e.key === 'CLIENT_ID')?.value || '');
    setWaPhone(bot.env.find((e) => e.key === 'WA_PHONE_NUMBER')?.value || '');
    setDeleteConfirm('');
  }, [bot.id, bot.name, bot.description, bot.templateId, bot.env]);

  const inviteUrl =
    bot.platform === 'whatsapp'
      ? buildWhatsAppChatUrlClient(waPhone, waMessage)
      : buildDiscordInviteUrlClient(clientId, permissions);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateBot(bot.id, { name, description });
      onSaved(res.bot);
      onNotify('Server details updated.');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReinstall = async () => {
    try {
      const res = await api.reinstallBot(bot.id, reinstallTpl);
      onSaved(res.bot);
      setConfirmReinstall(false);
      onNotify('Template reinstalled cleanly.');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDelete = async () => {
    if (deleteConfirm.trim() !== bot.name) {
      onNotify(`Type "${bot.name}" exactly to confirm deletion.`, 'error');
      return;
    }
    try {
      await api.deleteBot(bot.id);
      onNotify(`Deleted server "${bot.name}".`);
      onDeleted();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const copyText = async (text: string, which: 'id' | 'invite') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'id') {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 1800);
      } else {
        setCopiedInvite(true);
        setTimeout(() => setCopiedInvite(false), 1800);
      }
    } catch {
      onNotify('Clipboard unavailable.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* General details */}
      <form
        onSubmit={handleSave}
        className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Server details
          </h2>
          <button
            type="button"
            onClick={() => void copyText(bot.id, 'id')}
            className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            <span>ID: {bot.id}</span>
            {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="set-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Server name
            </label>
            <input
              id="set-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="set-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Description
            </label>
            <input
              id="set-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save details'}</span>
          </button>
        </div>
      </form>

      {/* Platform-specific link generator */}
      {bot.platform === 'whatsapp' ? (
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              WhatsApp chat link generator
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Enter your linked bot phone number (with country code) to generate a shareable wa.me link with an optional starter command.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="wa-link-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Bot phone number
              </label>
              <input
                id="wa-link-phone"
                type="text"
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="e.g. +1 415 555 0199"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="wa-link-msg" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Pre-filled message (optional)
              </label>
              <input
                id="wa-link-msg"
                type="text"
                value={waMessage}
                onChange={(e) => setWaMessage(e.target.value)}
                placeholder="!help"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0e14] px-3.5 py-2.5">
            <code className="flex-1 text-xs font-mono text-slate-700 dark:text-slate-300 truncate">
              {inviteUrl || 'Enter a valid 7–15 digit phone number to generate the wa.me link.'}
            </code>
            {inviteUrl && (
              <button
                type="button"
                onClick={() => void copyText(inviteUrl, 'invite')}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedInvite ? 'Copied' : 'Copy URL'}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Discord invite link generator
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Enter your Discord Application Client ID to build an OAuth2 bot invite link with slash command scope.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-1.5">
              <label htmlFor="invite-client-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Application Client ID
              </label>
              <input
                id="invite-client-id"
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="e.g. 123456789012345678"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="invite-perms" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Permissions preset
              </label>
              <select
                id="invite-perms"
                value={permissions}
                onChange={(e) => setPermissions(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                <option value="8">Administrator (8)</option>
                <option value="2147485696">Slash Commands & Send</option>
                <option value="1099511627775">Moderation Preset</option>
                <option value="0">Minimal (no permissions)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0e14] px-3.5 py-2.5">
            <code className="flex-1 text-xs font-mono text-slate-700 dark:text-slate-300 truncate">
              {inviteUrl || 'Enter a valid 17–22 digit numeric Client ID to generate the link.'}
            </code>
            {inviteUrl && (
              <button
                type="button"
                onClick={() => void copyText(inviteUrl, 'invite')}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedInvite ? 'Copied' : 'Copy URL'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Reinstall template */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161f] space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Reinstall starter template
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Replaces all files in this server (except node_modules) with fresh template files. Create a backup first if you have edits.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <select
            aria-label="Template to reinstall"
            value={reinstallTpl}
            onChange={(e) => setReinstallTpl(e.target.value as BotTemplateId)}
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100"
          >
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name} ({tpl.runtime === 'python' ? 'Python' : 'Node.js'})
              </option>
            ))}
          </select>
          {confirmReinstall ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleReinstall()}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
              >
                Confirm reinstall
              </button>
              <button
                type="button"
                onClick={() => setConfirmReinstall(false)}
                className="px-3 py-2 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReinstall(true)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reinstall</span>
            </button>
          )}
        </div>
      </div>

      {/* Danger zone */}
      <div className="p-5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/15 space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-rose-800 dark:text-rose-300">
            Delete server
          </h2>
          <p className="text-xs text-rose-700/80 dark:text-rose-300/80">
            Permanently stops the process and deletes all workspace files, backups, and schedules for{' '}
            <span className="font-medium">{bot.name}</span>.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            aria-label={`Type ${bot.name} to confirm deletion`}
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder={`Type "${bot.name}" to confirm`}
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/50"
          />
          <button
            type="button"
            disabled={deleteConfirm.trim() !== bot.name}
            onClick={() => void handleDelete()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Delete server</span>
          </button>
        </div>
      </div>
    </div>
  );
}
