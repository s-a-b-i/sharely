import { Check, FileText, FilePlus2, FolderUp, Loader2, Plus, Send as SendIcon, UploadCloud, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { OutItem } from '../core/engine';
import { formatBytes, formatEta, formatSpeed } from '../core/format';
import type { EngineState, Transfer } from '../core/types';
import { DeviceIcon, deviceLabel } from './bits';
import { useClient } from './client';
import { Button, Card, Dot, FOCUS, IconButton, INPUT, PrimaryButton, ProgressBar, Tag } from './components';
import { itemsFromDrop, itemsFromInput, textFromDrop } from './files';

// iPhones and iPads cannot pick folders from a web page.
const IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const keyOf = (i: OutItem) => `${i.dir}/${i.file.name}|${i.file.size}|${i.file.lastModified}`;

/** Small preview: the picture or the video's first frame; an icon for anything else. */
function Thumb({ file }: { file: File }) {
  const kind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'other';
  const ref = useRef<HTMLImageElement & HTMLVideoElement>(null);
  // The object URL is set on the element directly and freed when the preview goes away.
  useEffect(() => {
    const el = ref.current;
    if (!el || kind === 'other') return;
    const u = URL.createObjectURL(file);
    el.src = kind === 'video' ? `${u}#t=0.1` : u;
    return () => URL.revokeObjectURL(u);
  }, [file, kind]);
  const box = 'h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-gray-100';
  if (kind === 'image') return <img ref={ref} alt="" className={`${box} object-cover`} />;
  if (kind === 'video') return <video ref={ref} muted playsInline preload="metadata" className={`${box} object-cover`} />;
  return (
    <span className={`${box} grid place-items-center text-gray-500`}>
      <FileText size={16} strokeWidth={2} />
    </span>
  );
}

function fileStatus(t: Transfer, i: number): { text: string; pct: number; done: boolean } {
  const f = t.files[i];
  if (!f) return { text: '', pct: 0, done: false };
  const done = t.status === 'done' || (f.size > 0 && f.done >= f.size);
  if (done) return { text: 'Sent', pct: 1, done: true };
  if (t.status === 'queued') return { text: 'Waiting for the device', pct: 0, done: false };
  if (t.status === 'offered') return { text: 'Waiting to be accepted', pct: 0, done: false };
  if (t.status === 'paused') return { text: 'Paused', pct: f.size ? f.done / f.size : 0, done: false };
  if (t.status === 'active') return f.done > 0 ? { text: `${Math.floor((f.done / f.size) * 100)}%`, pct: f.done / f.size, done: false } : { text: 'Up next', pct: 0, done: false };
  return { text: t.status === 'cancelled' ? 'Cancelled' : t.status === 'declined' ? 'Declined' : 'Failed', pct: 0, done: false };
}

/** A transfer started from this panel, with one line per file. */
function Outgoing({ t }: { t: Transfer }) {
  const client = useClient();
  const finished = t.status === 'done' || t.status === 'failed' || t.status === 'cancelled' || t.status === 'declined';
  const n = t.fileCount ?? t.files.length;
  const head =
    t.status === 'done'
      ? `Sent ${n} file${n === 1 ? '' : 's'} to ${t.peerName}`
      : t.status === 'active'
        ? `Sending to ${t.peerName} · ${formatBytes(t.done)} of ${formatBytes(t.total)}`
        : t.status === 'queued'
          ? `Waiting for ${t.peerName} to come online`
          : t.status === 'offered'
            ? `Waiting for ${t.peerName} to accept`
            : t.status === 'paused'
              ? `Paused: ${t.error ?? 'connection lost'}`
              : t.error || 'Not sent';
  return (
    <div className="rounded-xl border border-gray-200 p-3">
      <div className="flex items-center gap-2">
        {finished ? (
          t.status === 'done' ? <Check size={16} strokeWidth={2.5} className="shrink-0 text-mint" /> : <X size={16} strokeWidth={2.5} className="shrink-0 text-coral" />
        ) : (
          <Loader2 size={16} strokeWidth={2.2} className="shrink-0 animate-spin text-violet" />
        )}
        <div className={`min-w-0 flex-1 truncate text-sm font-medium ${t.status === 'failed' ? 'text-coral' : 'text-gray-900'}`}>{head}</div>
        {t.status === 'active' && <span className="shrink-0 text-xs text-gray-500">{formatSpeed(t.speed)} {formatEta(t.total - t.done, t.speed)}</span>}
        {!finished && (
          <IconButton label="Cancel" className="h-7 w-7" onClick={() => void client.call('cancel', t.id)}>
            <X size={14} strokeWidth={2} />
          </IconButton>
        )}
      </div>
      {!finished && (
        <div className="mt-2.5">
          <ProgressBar value={t.status === 'active' || t.status === 'paused' ? (t.total ? t.done / t.total : 0) : -1} tone={t.status === 'paused' ? 'muted' : 'violet'} />
        </div>
      )}
      <ul className="mt-2.5 max-h-72 space-y-2 overflow-auto">
        {t.files.map((f, i) => {
          const s = fileStatus(t, i);
          return (
            <li key={i} className="flex items-center gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate text-gray-800">{f.name}</span>
                  <span className={`shrink-0 ${s.done ? 'text-mint' : 'text-gray-500'}`}>
                    {s.done ? <Check size={13} strokeWidth={2.5} className="inline" /> : s.text} <span className="text-gray-400">{formatBytes(f.size)}</span>
                  </span>
                </div>
                {!s.done && s.pct > 0 && (
                  <div className="mt-1">
                    <ProgressBar value={s.pct} />
                  </div>
                )}
              </div>
            </li>
          );
        })}
        {n > t.files.length && <li className="text-xs text-gray-500">and {n - t.files.length} more</li>}
      </ul>
    </div>
  );
}

export function SendPanel({ state, initialTo }: { state: EngineState; initialTo?: string }) {
  const client = useClient();
  const targets = state.devices.filter((d) => d.paired || d.online);
  const [to, setTo] = useState<string>(initialTo ?? '');
  const [text, setText] = useState('');
  const [over, setOver] = useState(false);
  const [note, setNote] = useState('');
  const [staged, setStaged] = useState<OutItem[]>([]);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);
  const pickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Default target: the first online device, else the first saved one.
  const target = targets.find((d) => d.code === to) ?? targets.find((d) => d.online) ?? targets[0];
  const total = staged.reduce((a, i) => a + i.file.size, 0);
  const mine = sent.map((id) => state.transfers.find((t) => t.id === id)).filter((t): t is Transfer => !!t);
  const allFinished = mine.every((t) => ['done', 'failed', 'cancelled', 'declined'].includes(t.status));

  /** Adds picked or dropped files to the list; the same file is never added twice. */
  const stage = (items: OutItem[]) => {
    setPicking(false);
    if (!items.length) return;
    setNote('');
    setStaged((prev) => {
      const seen = new Set(prev.map(keyOf));
      return [...prev, ...items.filter((i) => !seen.has(keyOf(i)) && seen.add(keyOf(i)))];
    });
  };

  // The browser's file picker gives no signal while an iPhone prepares videos; show that we are waiting.
  const openPicker = (input: HTMLInputElement | null) => {
    if (!input) return;
    setPicking(true);
    if (pickTimer.current) clearTimeout(pickTimer.current);
    pickTimer.current = setTimeout(() => setPicking(false), 5 * 60 * 1000);
    input.click();
  };
  useEffect(() => {
    const inputs = [fileRef.current, dirRef.current];
    const cancel = () => setPicking(false);
    for (const i of inputs) i?.addEventListener('cancel', cancel);
    return () => {
      for (const i of inputs) i?.removeEventListener('cancel', cancel);
      if (pickTimer.current) clearTimeout(pickTimer.current);
    };
  }, []);

  const sendStaged = async () => {
    if (!target || !staged.length || sending) return;
    setSending(true);
    try {
      const id = await client.sendFiles(target.code, staged);
      setSent((s) => [id, ...s]);
      setStaged([]);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };
  const sendText = async () => {
    if (!target || !text.trim()) return;
    await client.call('sendText', target.code, text);
    setText('');
    setNote(`Sent to ${deviceLabel(target)}`);
  };

  return (
    <section>
      <Tag>Send</Tag>
      <Card>
        {targets.length === 0 ? (
          <p className="text-sm text-gray-500">Add a device (or add this one on the other device) to start sending.</p>
        ) : (
          <>
            <div className="mb-2 text-xs font-medium text-gray-500">To</div>
            <div role="radiogroup" aria-label="Send to" className="flex flex-wrap gap-2">
              {targets.map((d) => {
                const on = d.code === target?.code;
                return (
                  <button
                    key={d.code}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setTo(d.code)}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition ${FOCUS} ${on ? 'border-violet bg-violet/[0.06] font-medium text-gray-900' : 'border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                  >
                    <Dot on={d.online} />
                    <DeviceIcon platform={d.platform} size={14} />
                    {deviceLabel(d)}
                  </button>
                );
              })}
            </div>
          </>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const dt = e.dataTransfer;
            if (dt.files.length) void itemsFromDrop(dt).then(stage);
            else {
              const t = textFromDrop(dt);
              if (t) setText(t);
            }
          }}
          className={`mt-4 rounded-xl border-2 border-dashed transition ${over ? 'border-violet bg-violet/[0.06]' : 'border-gray-200 bg-gray-50/60'} ${staged.length ? 'p-3' : 'grid place-items-center px-4 py-8 text-center'}`}
        >
          {picking && !staged.length ? (
            <div className="flex flex-col items-center" role="status">
              <Loader2 size={28} strokeWidth={2} className="animate-spin text-violet" />
              <div className="mt-2 text-sm font-medium text-gray-900">Getting your files…</div>
              <div className="mt-0.5 max-w-xs text-xs text-gray-500">
                {IOS ? 'Your iPhone prepares videos before handing them over. Large videos can take a minute.' : 'Choose files in the window that opened.'}
              </div>
            </div>
          ) : staged.length ? (
            <>
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="text-sm font-medium text-gray-900">
                  {staged.length} file{staged.length === 1 ? '' : 's'} · {formatBytes(total)}
                </div>
                <button type="button" className="text-xs font-medium text-gray-500 hover:text-gray-900" onClick={() => setStaged([])}>
                  Clear
                </button>
              </div>
              <ul className="mt-2 max-h-80 space-y-1.5 overflow-auto">
                {staged.map((it) => (
                  <li key={keyOf(it)} className="flex items-center gap-2.5 rounded-lg bg-white p-1.5">
                    <Thumb file={it.file} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm text-gray-900">{it.dir ? `${it.dir}/` : ''}{it.file.name}</div>
                      <div className="text-xs text-gray-500">{formatBytes(it.file.size)}</div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${it.file.name}`}
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 ${FOCUS}`}
                      onClick={() => setStaged((s) => s.filter((x) => keyOf(x) !== keyOf(it)))}
                    >
                      <X size={15} strokeWidth={2} />
                    </button>
                  </li>
                ))}
                {picking && (
                  <li className="flex items-center gap-2 p-1.5 text-xs text-gray-500" role="status">
                    <Loader2 size={14} className="animate-spin text-violet" /> Getting more files…
                  </li>
                )}
              </ul>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <Button onClick={() => openPicker(fileRef.current)}>
                  <Plus size={15} strokeWidth={2} /> Add more
                </Button>
                <PrimaryButton className="flex-1 !w-auto" disabled={!target || sending} onClick={() => void sendStaged()}>
                  {sending ? <Loader2 size={16} className="animate-spin" /> : <SendIcon size={15} strokeWidth={2} />}
                  Send {staged.length} file{staged.length === 1 ? '' : 's'}
                  {target ? ` to ${deviceLabel(target)}` : ''}
                </PrimaryButton>
              </div>
              {target && !target.online && <p className="mt-2 px-1 text-xs text-gray-500">{deviceLabel(target)} is offline. The files go as soon as it comes online, while this page stays open.</p>}
            </>
          ) : (
            <>
              <UploadCloud size={30} strokeWidth={1.8} className="text-gray-400" aria-hidden="true" />
              <div className="mt-2 text-sm font-medium text-gray-900">{IOS ? 'Choose photos, videos or files' : 'Drop files or folders here'}</div>
              <div className="mt-0.5 text-xs text-gray-500">Any size. Sent directly to the device, never stored on a server.</div>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                <Button tone="violet" onClick={() => openPicker(fileRef.current)} disabled={!target}>
                  <FilePlus2 size={15} strokeWidth={2} /> Choose files
                </Button>
                {!IOS && (
                  <Button onClick={() => openPicker(dirRef.current)} disabled={!target}>
                    <FolderUp size={15} strokeWidth={2} /> Choose a folder
                  </Button>
                )}
              </div>
            </>
          )}
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              stage(itemsFromInput(e.target.files));
              e.target.value = '';
            }}
          />
          <input
            ref={dirRef}
            type="file"
            hidden
            webkitdirectory=""
            onChange={(e) => {
              stage(itemsFromInput(e.target.files));
              e.target.value = '';
            }}
          />
        </div>

        {mine.length > 0 && (
          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-gray-500">{allFinished ? 'Finished' : 'Sending now'}</div>
              {allFinished && (
                <button type="button" className="text-xs font-medium text-gray-500 hover:text-gray-900" onClick={() => setSent([])}>
                  Hide
                </button>
              )}
            </div>
            {mine.map((t) => (
              <Outgoing key={t.id} t={t} />
            ))}
          </div>
        )}

        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void sendText();
          }}
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void sendText();
            }}
            rows={2}
            placeholder="Or paste a link or text…"
            aria-label="Text or link to send"
            className={`min-h-[2.75rem] flex-1 resize-y py-2 ${INPUT}`}
          />
          <Button tone="violet" type="submit" disabled={!target || !text.trim()} className="self-stretch px-3" aria-label="Send text">
            <SendIcon size={15} strokeWidth={2} />
          </Button>
        </form>
        {note && <p className="mt-2 text-xs text-gray-500">{note}</p>}
      </Card>
    </section>
  );
}
