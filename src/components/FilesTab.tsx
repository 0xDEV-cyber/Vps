import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  FileCode2,
  FilePlus2,
  Folder,
  FolderPlus,
  Pencil,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BotServerSummary, FileEntry } from '../../shared/types';
import { api } from '../utils/api';
import { formatBytesClient, formatRelativeTime } from '../utils/format';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function FilesTab({
  botId,
  onNotify,
  onFilesChanged,
  onBotUpdated,
}: {
  botId: string;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
  onFilesChanged: () => void;
  onBotUpdated?: (patch: Partial<BotServerSummary>) => void;
}) {
  const [dirPath, setDirPath] = useState('');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [openPath, setOpenPath] = useState<string | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [originalContent, setOriginalContent] = useState('');
  const [saving, setSaving] = useState(false);

  const [creating, setCreating] = useState<'file' | 'folder' | null>(null);
  const [newName, setNewName] = useState('');
  const [renamingEntry, setRenamingEntry] = useState<FileEntry | null>(null);
  const [renameTarget, setRenameTarget] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<FileEntry | null>(null);
  const [uploading, setUploading] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const loadDir = useCallback(
    async (target: string) => {
      setLoading(true);
      try {
        const res = await api.listFiles(botId, target);
        setDirPath(res.path);
        setEntries(res.entries);
      } catch (err) {
        onNotify((err as Error).message, 'error');
      } finally {
        setLoading(false);
      }
    },
    [botId, onNotify]
  );

  useEffect(() => {
    setOpenPath(null);
    void loadDir('');
  }, [botId, loadDir]);

  const handleOpenEntry = async (entry: FileEntry) => {
    if (entry.type === 'directory') {
      void loadDir(entry.path);
      return;
    }
    try {
      const res = await api.readFile(botId, entry.path);
      setOpenPath(res.path);
      setEditorContent(res.content);
      setOriginalContent(res.content);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleSave = async () => {
    if (!openPath) return;
    setSaving(true);
    try {
      await api.saveFile(botId, openPath, editorContent);
      setOriginalContent(editorContent);
      onNotify(`Saved ${openPath}`);
      onFilesChanged();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim().replace(/^\/+/, '');
    if (!cleaned) return;
    const fullRel = dirPath ? `${dirPath}/${cleaned}` : cleaned;
    try {
      if (creating === 'folder') {
        await api.mkdir(botId, fullRel);
        onNotify(`Created folder ${cleaned}`);
      } else {
        await api.saveFile(botId, fullRel, '');
        onNotify(`Created file ${cleaned}`);
      }
      setCreating(null);
      setNewName('');
      await loadDir(dirPath);
      onFilesChanged();
      if (creating === 'file') {
        setOpenPath(fullRel);
        setEditorContent('');
        setOriginalContent('');
      }
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingEntry) return;
    const cleaned = renameTarget.trim().replace(/^\/+/, '');
    if (!cleaned) return;
    const parent = renamingEntry.path.includes('/')
      ? renamingEntry.path.slice(0, renamingEntry.path.lastIndexOf('/'))
      : '';
    const toRel = parent ? `${parent}/${cleaned}` : cleaned;
    try {
      await api.renameFile(botId, renamingEntry.path, toRel);
      onNotify(`Renamed to ${cleaned}`);
      setRenamingEntry(null);
      setRenameTarget('');
      await loadDir(dirPath);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDelete) return;
    try {
      await api.deleteFile(botId, confirmDelete.path);
      onNotify(`Deleted ${confirmDelete.name}`);
      if (openPath === confirmDelete.path) setOpenPath(null);
      setConfirmDelete(null);
      await loadDir(dirPath);
      onFilesChanged();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    if (fileList.length === 0) return;
    setUploading(true);
    try {
      const zipFiles = fileList.filter((f) => f.name.toLowerCase().endsWith('.zip'));
      const regularFiles = fileList.filter((f) => !f.name.toLowerCase().endsWith('.zip'));

      for (const zipFile of zipFiles) {
        if (zipFile.size > 25 * 1024 * 1024) {
          throw new Error(`${zipFile.name} exceeds the 25 MB limit. Remove node_modules before zipping.`);
        }
        const base64 = await readFileAsBase64(zipFile);
        const res = await api.uploadZip(botId, dirPath, zipFile.name, base64, true);
        if (onBotUpdated) onBotUpdated(res.bot);
        const parts = [`Extracted ${res.extractedCount} file(s) from ${zipFile.name}`];
        if (res.detectedEntryFile) parts.push(`entry set to ${res.detectedEntryFile}`);
        onNotify(parts.join(' · '));
      }

      if (regularFiles.length > 0) {
        const payload = await Promise.all(
          regularFiles.map(async (file) => ({
            name: file.name,
            contentBase64: await readFileAsBase64(file),
          }))
        );
        const res = await api.uploadFiles(botId, dirPath, payload);
        onNotify(`Uploaded ${res.uploadedCount} file(s)`);
      }

      await loadDir(dirPath);
      onFilesChanged();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const isDirty = editorContent !== originalContent;
  const breadcrumbs = dirPath ? dirPath.split('/') : [];

  if (openPath) {
    const lines = editorContent.split('\n').length;
    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setOpenPath(null);
                void loadDir(dirPath);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Files</span>
            </button>
            <div className="min-w-0">
              <div className="font-mono text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {openPath}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {lines} lines · {isDirty ? 'Unsaved changes' : 'Saved'}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={saving || !isDirty}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save file'}</span>
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0d1117] overflow-hidden">
          <label htmlFor="code-editor" className="sr-only">
            Editing {openPath}
          </label>
          <textarea
            id="code-editor"
            spellCheck={false}
            value={editorContent}
            onChange={(e) => setEditorContent(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                if (isDirty) void handleSave();
              }
            }}
            className="console-scroll w-full h-[500px] p-4 bg-transparent font-mono text-[13px] leading-relaxed text-slate-100 focus:outline-none resize-y"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <nav className="flex items-center flex-wrap gap-1.5 text-sm" aria-label="Folder path">
          <button
            type="button"
            onClick={() => void loadDir('')}
            className="font-mono text-xs text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
          >
            /root
          </button>
          {breadcrumbs.map((segment, idx) => {
            const target = breadcrumbs.slice(0, idx + 1).join('/');
            return (
              <span key={target} className="inline-flex items-center gap-1.5">
                <span className="text-slate-400">/</span>
                <button
                  type="button"
                  onClick={() => void loadDir(target)}
                  className="font-mono text-xs text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                >
                  {segment}
                </button>
              </span>
            );
          })}
        </nav>

        <div className="flex items-center flex-wrap gap-2">
          <input
            ref={uploadInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => void handleUpload(e)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11161f] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{uploading ? 'Uploading...' : 'Upload / .zip'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCreating('folder');
              setNewName('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11161f] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New folder</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCreating('file');
              setNewName('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New file</span>
          </button>
        </div>
      </div>

      {!dirPath && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Upload your own bot files or a <span className="font-mono">.zip</span> archive (max 25 MB, skip <span className="font-mono">node_modules</span>). Entry file is auto-detected; install packages in Packages and set secrets in Startup.
        </p>
      )}

      {/* Inline create form */}
      {creating && (
        <form
          onSubmit={handleCreateSubmit}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20"
        >
          <label htmlFor="new-entry-name" className="sr-only">
            {creating === 'folder' ? 'New folder name' : 'New file name'}
          </label>
          <input
            id="new-entry-name"
            type="text"
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={creating === 'folder' ? 'events' : 'notes.txt'}
            className="flex-1 px-3 py-1.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => setCreating(null)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Inline rename form */}
      {renamingEntry && (
        <form
          onSubmit={handleRenameSubmit}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11161f]"
        >
          <span className="text-xs text-slate-500 dark:text-slate-400">Rename {renamingEntry.name} to</span>
          <input
            type="text"
            autoFocus
            value={renameTarget}
            onChange={(e) => setRenameTarget(e.target.value)}
            className="flex-1 px-3 py-1.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
          <button
            type="submit"
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
          >
            Save name
          </button>
          <button
            type="button"
            onClick={() => setRenamingEntry(null)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Inline delete confirmation */}
      {confirmDelete && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30">
          <div className="text-sm text-rose-800 dark:text-rose-200">
            Delete <span className="font-mono font-medium">{confirmDelete.path}</span>? This cannot be undone.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDeleteConfirm()}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* File table */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#11161f] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {dirPath && (
          <button
            type="button"
            onClick={() => {
              const parent = dirPath.includes('/') ? dirPath.slice(0, dirPath.lastIndexOf('/')) : '';
              void loadDir(parent);
            }}
            className="w-full px-4 py-2.5 flex items-center gap-3 text-xs font-mono text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#151b26] cursor-pointer text-left"
          >
            <Folder className="w-4 h-4 text-slate-400" aria-hidden="true" />
            <span>..</span>
          </button>
        )}
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading files...</div>
        ) : entries.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            This folder is empty.
          </div>
        ) : (
          entries.map((entry) => (
            <div
              key={entry.path}
              className="px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-[#151b26] transition-colors"
            >
              <button
                type="button"
                onClick={() => void handleOpenEntry(entry)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
              >
                {entry.type === 'directory' ? (
                  <Folder className="w-4 h-4 text-blue-500 shrink-0" aria-hidden="true" />
                ) : (
                  <FileCode2 className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                )}
                <span className="font-mono text-sm text-slate-900 dark:text-slate-100 truncate">
                  {entry.name}
                </span>
              </button>

              <div className="flex items-center gap-4 shrink-0">
                <span className="hidden sm:inline font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 w-16 text-right">
                  {entry.type === 'directory' ? '—' : formatBytesClient(entry.size)}
                </span>
                <span className="hidden md:inline font-mono tabular-nums text-xs text-slate-400 dark:text-slate-500 w-20 text-right">
                  {formatRelativeTime(entry.modifiedAt)}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Rename ${entry.name}`}
                    onClick={() => {
                      setRenamingEntry(entry);
                      setRenameTarget(entry.name);
                    }}
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${entry.name}`}
                    onClick={() => setConfirmDelete(entry)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
