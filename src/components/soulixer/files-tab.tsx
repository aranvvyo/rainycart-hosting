'use client';

import { useMemo, useRef, useState } from 'react';
import { ArrowUp, Copy, Download, FileArchive, FileText, Folder, FolderPlus, Pencil, RefreshCw, Save, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui';
import { ConfirmDialog, EmptyLine, ErrorAlert, Feedback, LoadingBlock, formatBytes, soulixerCall, useLoad } from '@/components/soulixer/ui';

interface FileEntry {
  name: string;
  is_file: boolean;
  size?: number;
  modified_at?: string;
}

interface ListResult {
  path: string;
  files: FileEntry[];
}

function joinPath(base: string, name: string): string {
  const clean = base === '/' ? '' : base.replace(/\/+$/, '');
  return `${clean}/${name}`;
}

function parentPath(path: string): string {
  if (!path || path === '/') return '/';
  const parts = path.replace(/\/+$/, '').split('/').filter(Boolean);
  parts.pop();
  return `/${parts.join('/')}`;
}

export function FilesTab({ serviceId }: { serviceId: number }) {
  const [path, setPath] = useState('/');
  const [pathInput, setPathInput] = useState('/');
  const [selected, setSelected] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ file: string; contents: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showMkdir, setShowMkdir] = useState(false);
  const [mkdirName, setMkdirName] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [renameTo, setRenameTo] = useState('');
  const [moveDest, setMoveDest] = useState('');
  const [mode, setMode] = useState('0644');
  const uploadRef = useRef<HTMLInputElement>(null);

  const { data, error, loading, reload } = useLoad<ListResult>(() => soulixerCall<ListResult>(`/services/${serviceId}/files?path=${encodeURIComponent(path)}`), [serviceId, path]);
  const entries = useMemo(() => data?.files ?? [], [data]);
  const selectedEntry = entries.find((entry) => entry.name === selected) ?? null;

  const go = (next: string) => {
    const clean = next.trim().startsWith('/') ? next.trim() : `/${next.trim()}`;
    setPath(clean || '/');
    setPathInput(clean || '/');
    setSelected(null);
    setEditor(null);
  };

  const run = async (key: string, action: () => Promise<string | void>) => {
    setBusy(key);
    setFeedback(null);
    try {
      const message = await action();
      setFeedback({ ok: true, text: message || 'Saved.' });
      reload();
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'The file action failed.' });
    } finally {
      setBusy(null);
    }
  };

  const openEntry = async (entry: FileEntry) => {
    setSelected(entry.name);
    if (!entry.is_file) {
      go(joinPath(path, entry.name));
      return;
    }
    setBusy(`open:${entry.name}`);
    setFeedback(null);
    try {
      const file = joinPath(path, entry.name);
      const result = await soulixerCall<{ content: string }>(`/services/${serviceId}/files/contents?file=${encodeURIComponent(file)}`);
      setEditor({ file, contents: result?.content ?? '' });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Could not read the file.' });
    } finally {
      setBusy(null);
    }
  };

  const saveFile = () => {
    if (!editor) return;
    void run('save', async () => {
      await soulixerCall(`/services/${serviceId}/files/contents`, 'PUT', { file: editor.file, contents: editor.contents });
      return `Saved ${editor.file}.`;
    });
  };

  const createFile = () => {
    const name = newFileName.trim();
    if (!name) return;
    void run('create', async () => {
      const file = joinPath(path, name);
      await soulixerCall(`/services/${serviceId}/files/contents`, 'PUT', { file, contents: '' });
      setNewFileName('');
      setEditor({ file, contents: '' });
      return `Created ${file}.`;
    });
  };

  const mkdir = () => {
    const name = mkdirName.trim();
    if (!name) return;
    void run('mkdir', async () => {
      await soulixerCall(`/services/${serviceId}/files/directory`, 'POST', { root: path, name });
      setMkdirName('');
      setShowMkdir(false);
      return `Folder ${name} created.`;
    });
  };

  const simpleAction = (key: string, label: string, action: (name: string) => Promise<unknown>) => {
    if (!selected) return;
    const name = selected;
    void run(key, async () => {
      await action(name);
      return `${label} done for ${name}.`;
    });
  };

  const download = () => {
    if (!selected) return;
    void run('download', async () => {
      const result = await soulixerCall<{ url: string }>(`/services/${serviceId}/files/download`, 'POST', { root: path, files: [selected] });
      if (!result?.url) throw new Error('Soulixer did not return a download link.');
      window.open(result.url, '_blank', 'noopener,noreferrer');
      return 'Signed download link opened in a new tab.';
    });
  };

  const uploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy('upload');
    setFeedback(null);
    try {
      const result = await soulixerCall<{ url: string }>(`/services/${serviceId}/files/upload?path=${encodeURIComponent(path)}`);
      if (!result?.url) throw new Error('Soulixer did not return an upload link.');
      const form = new FormData();
      for (const file of Array.from(files)) form.append('files', file);
      // The signed upload URL is short lived and scoped to this server. The reseller token is never sent here.
      const response = await fetch(result.url, { method: 'POST', body: form });
      if (!response.ok) throw new Error(`The upload endpoint returned HTTP ${response.status}.`);
      setFeedback({ ok: true, text: `Uploaded ${files.length} file${files.length === 1 ? '' : 's'}.` });
      reload();
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Upload failed.' });
    } finally {
      setBusy(null);
      if (uploadRef.current) uploadRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <div className="card-base p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => go(parentPath(path))} disabled={path === '/'} aria-label="Go to parent folder"><ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /> Up</Button>
          <form className="flex min-w-[180px] flex-1 items-center gap-2" onSubmit={(event) => { event.preventDefault(); go(pathInput); }}>
            <label htmlFor="soulixer-files-path" className="sr-only">Folder path</label>
            <input id="soulixer-files-path" value={pathInput} onChange={(event) => setPathInput(event.target.value)} className="input-base h-9 font-mono text-xs" placeholder="/" />
            <Button type="submit" variant="secondary" size="sm">Go</Button>
          </form>
          <Button type="button" variant="secondary" size="sm" onClick={reload} aria-label="Refresh file list"><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh</Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => setShowMkdir((value) => !value)}><FolderPlus className="h-3.5 w-3.5" aria-hidden="true" /> New folder</Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => uploadRef.current?.click()} disabled={busy !== null}>
            <Upload className="h-3.5 w-3.5" aria-hidden="true" /> {busy === 'upload' ? 'Uploading…' : 'Upload'}
          </Button>
          <input ref={uploadRef} type="file" multiple className="sr-only" aria-label="Choose files to upload" onChange={(event) => void uploadFiles(event.target.files)} />
        </div>

        {showMkdir && (
          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
            <div><label htmlFor="soulixer-mkdir" className="mb-1 block text-[11px] font-bold text-ink">Folder name</label><input id="soulixer-mkdir" value={mkdirName} onChange={(event) => setMkdirName(event.target.value)} className="input-base h-9 text-xs" placeholder="plugins" maxLength={255} /></div>
            <Button type="button" size="sm" onClick={mkdir} disabled={busy !== null || !mkdirName.trim()}>Create folder</Button>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
          <div><label htmlFor="soulixer-newfile" className="mb-1 block text-[11px] font-bold text-ink">New text file in {path}</label><input id="soulixer-newfile" value={newFileName} onChange={(event) => setNewFileName(event.target.value)} className="input-base h-9 text-xs" placeholder="config.yml" /></div>
          <Button type="button" size="sm" variant="secondary" onClick={createFile} disabled={busy !== null || !newFileName.trim()}>Create file</Button>
        </div>
      </div>

      <Feedback message={feedback} />

      {loading && !data ? (
        <LoadingBlock label="Loading files…" />
      ) : error ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : (
        <div className="card-base overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-xs font-bold text-muted">
            <span className="font-mono text-ink">{data?.path ?? path}</span>
            <span>{entries.length} item{entries.length === 1 ? '' : 's'}</span>
          </div>
          {entries.length === 0 ? (
            <div className="p-4"><EmptyLine>This folder is empty.</EmptyLine></div>
          ) : (
            <ul className="divide-y divide-line" role="listbox" aria-label={`Files in ${path}`}>
              {entries.map((entry) => {
                const active = selected === entry.name;
                return (
                  <li key={entry.name}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => (entry.is_file ? void openEntry(entry) : void openEntry(entry))}
                      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${active ? 'bg-brand-soft' : 'hover:bg-elevated/50'}`}
                    >
                      {entry.is_file ? <FileText className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" /> : <Folder className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />}
                      <span className="min-w-0 flex-1 truncate font-semibold text-ink">{entry.name}</span>
                      {busy === `open:${entry.name}` && <span className="text-[10px] text-muted">Opening…</span>}
                      <span className="hidden w-20 text-right text-[11px] text-muted sm:block">{entry.is_file ? formatBytes(entry.size ?? 0) : 'Folder'}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {selectedEntry && (
        <div className="card-base p-4">
          <p className="text-xs font-bold text-ink">Selected: <span className="font-mono">{selectedEntry.name}</span></p>
          <div className="mt-3 flex flex-wrap gap-2">
            {selectedEntry.is_file && (
              <>
                <Button type="button" size="sm" variant="secondary" onClick={() => void openEntry(selectedEntry)} disabled={busy !== null}><FileText className="h-3.5 w-3.5" aria-hidden="true" /> Open</Button>
                <Button type="button" size="sm" variant="secondary" onClick={download} disabled={busy !== null}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Download</Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => simpleAction('copy', 'Copy', (name) => soulixerCall(`/services/${serviceId}/files/copy`, 'POST', { file: joinPath(path, name) }))} disabled={busy !== null}><Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy</Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => simpleAction('extract', 'Extract', (name) => soulixerCall(`/services/${serviceId}/files/extract`, 'POST', { root: path, file: name }))} disabled={busy !== null}><FileArchive className="h-3.5 w-3.5" aria-hidden="true" /> Extract</Button>
              </>
            )}
            <Button type="button" size="sm" variant="secondary" onClick={() => simpleAction('compress', 'Compress', (name) => soulixerCall<{ name: string }>(`/services/${serviceId}/files/compress`, 'POST', { root: path, files: [name] }))} disabled={busy !== null}><FileArchive className="h-3.5 w-3.5" aria-hidden="true" /> Compress</Button>
            <Button type="button" size="sm" variant="danger" onClick={() => setConfirmDelete(true)} disabled={busy !== null}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete</Button>
          </div>
          <div className="mt-3 grid gap-3 border-t border-line pt-3 sm:grid-cols-3">
            <form onSubmit={(event) => { event.preventDefault(); if (!renameTo.trim()) return; simpleAction('rename', 'Rename', async (name) => { await soulixerCall(`/services/${serviceId}/files/rename`, 'POST', { root: path, from: name, to: renameTo.trim() }); setRenameTo(''); setSelected(renameTo.trim()); }); }}>
              <label htmlFor="soulixer-rename" className="mb-1 block text-[11px] font-bold text-ink">Rename to</label>
              <div className="flex gap-2"><input id="soulixer-rename" value={renameTo} onChange={(event) => setRenameTo(event.target.value)} className="input-base h-9 text-xs" placeholder="new-name.txt" /><Button type="submit" size="sm" variant="secondary" disabled={busy !== null || !renameTo.trim()}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /></Button></div>
            </form>
            <form onSubmit={(event) => { event.preventDefault(); if (!moveDest.trim()) return; simpleAction('move', 'Move', async (name) => { await soulixerCall(`/services/${serviceId}/files/move`, 'POST', { root: path, files: [name], destination: moveDest.trim() }); setMoveDest(''); }); }}>
              <label htmlFor="soulixer-move" className="mb-1 block text-[11px] font-bold text-ink">Move to folder</label>
              <div className="flex gap-2"><input id="soulixer-move" value={moveDest} onChange={(event) => setMoveDest(event.target.value)} className="input-base h-9 text-xs" placeholder="/archive" /><Button type="submit" size="sm" variant="secondary" disabled={busy !== null || !moveDest.trim()}>Move</Button></div>
            </form>
            <form onSubmit={(event) => { event.preventDefault(); simpleAction('chmod', 'Permissions', (name) => soulixerCall(`/services/${serviceId}/files/permissions`, 'POST', { root: path, file: joinPath(path, name), mode })); }}>
              <label htmlFor="soulixer-mode" className="mb-1 block text-[11px] font-bold text-ink">Permissions (octal)</label>
              <div className="flex gap-2"><input id="soulixer-mode" value={mode} onChange={(event) => setMode(event.target.value)} className="input-base h-9 font-mono text-xs" placeholder="0644" /><Button type="submit" size="sm" variant="secondary" disabled={busy !== null}>Apply</Button></div>
            </form>
          </div>
        </div>
      )}

      {editor && (
        <div className="card-base p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-xs font-bold text-ink">{editor.file}</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" onClick={saveFile} disabled={busy !== null}><Save className="h-3.5 w-3.5" aria-hidden="true" /> {busy === 'save' ? 'Saving…' : 'Save'}</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setEditor(null)} disabled={busy !== null}>Close</Button>
            </div>
          </div>
          <label htmlFor="soulixer-file-editor" className="sr-only">File contents</label>
          <textarea
            id="soulixer-file-editor"
            value={editor.contents}
            onChange={(event) => setEditor({ ...editor, contents: event.target.value })}
            className="input-base min-h-[260px] w-full resize-y py-2 font-mono text-xs leading-relaxed"
            spellCheck={false}
            maxLength={1_048_576}
          />
          <p className="mt-1 text-[11px] text-muted">Maximum file size is 1 MiB. Save writes the exact text to the server.</p>
        </div>
      )}

      {confirmDelete && selectedEntry && (
        <ConfirmDialog
          title="Delete file"
          message={<p>Delete <span className="font-mono font-bold text-ink">{joinPath(path, selectedEntry.name)}</span> from the server? This cannot be undone.</p>}
          confirmLabel="Delete"
          busy={busy === 'delete'}
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => {
            simpleAction('delete', 'Delete', async (name) => {
              await soulixerCall(`/services/${serviceId}/files/delete`, 'POST', { root: path, files: [name], confirmation: 'CONFIRM' });
              setSelected(null);
              setConfirmDelete(false);
            });
          }}
        />
      )}
    </div>
  );
}
