import { Check, FileText, FilePlus2, Film, FolderUp, Loader2, Plus, Send as SendIcon, UploadCloud, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { OutItem } from '../core/engine';
import { formatBytes, formatEta, formatSpeed } from '../core/format';
import type { EngineState, Transfer } from '../core/types';
import { DeviceIcon, deviceLabel } from './bits';
import { useClient } from './client';
import { Button, FOCUS, Hint, IconButton, INPUT, PrimaryButton, ProgressBar, Section, TextButton } from './components';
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
  if (kind === 'video')
    return (
      <span className={`${box} relative grid place-items-center text-gray-400`}>
        <Film size={16} strokeWidth={2} />
        <video ref={ref} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
      </span>
    );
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
        ? `Sending to ${t.peerName}`
        : t.status === 'queued'
          ? `Waiting for ${t.peerName} to come online`
          : t.status === 'offered'
            ? `Waiting for ${t.peerName} to accept`
            : t.status === 'paused'
              ? `Paused: ${t.error ?? 'connection lost'}`
              : t.error || 'Not sent';
  return (
    <div className="rounded-xl border border-gray-200 p-3.5">
      <div className="flex items-center gap-2">
        {finished ? (
          t.status === 'done' ? <Check size={16} strokeWidth={2.5} className="shrink-0 text-emerald-600" /> : <X size={16} strokeWidth={2.5} className="shrink-0 text-red-600" />
        ) : (
          <Loader2 size={16} strokeWidth={2.2} className="shrink-0 animate-spin text-violet" />
        )}
        <div className="min-w-0 flex-1">
          <div className={`truncate text-sm font-medium ${t.status === 'failed' ? 'text-red-600' : 'text-gray-900'}`}>{head}</div>
          {t.status === 'active' && (
            <div className="truncate text-xs text-gray-500">
              {formatBytes(t.done)} of {formatBytes(t.total)}
              {t.speed > 0 && `, ${formatSpeed(t.speed)}`}
              {t.speed > 0 && formatEta(t.total - t.done, t.speed) && `, ${formatEta(t.total - t.done, t.speed)}`}
            </div>
          )}
        </div>
        {!finished && (
          <IconButton label="Cancel" className="h-9 w-9" onClick={() => void client.call('cancel', t.id)}>
            <X size={15} strokeWidth={2} />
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
                  <span className={`shrink-0 ${s.done ? 'text-emerald-600' : 'text-gray-500'}`}>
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
  // Every outgoing transfer still moving (also ones started from the popup or right-click menu), plus the ones
  // sent from here that finished, until hidden.
  const mine = state.transfers.filter((t) => t.direction === 'out' && t.kind === 'files' && (['queued', 'offered', 'active', 'paused'].includes(t.status) || sent.includes(t.id)));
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
    <Section title="Send">
        {targets.length === 0 ? (
          <Hint>Add a device first. Then pick files here.</Hint>
        ) : (
          <>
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
                    className={`flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition ${FOCUS} ${on ? 'border-violet bg-violet text-white' : 'border-gray-300 text-gray-800 hover:bg-gray-50'}`}
                  >
                    <DeviceIcon platform={d.platform} size={15} />
                    <span>{deviceLabel(d)}</span>
                    {!d.online && <span className={`text-xs ${on ? 'text-white/80' : 'text-gray-500'}`}>offline</span>}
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
                  {staged.length} file{staged.length === 1 ? '' : 's'}, {formatBytes(total)}
                </div>
                <div className="flex items-center gap-4">
                  <TextButton className="inline-flex items-center gap-1" onClick={() => openPicker(fileRef.current)}>
                    <Plus size={15} strokeWidth={2.2} /> Add more
                  </TextButton>
                  <TextButton className="text-gray-500" onClick={() => setStaged([])}>
                    Clear
                  </TextButton>
                </div>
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
              <div className="mt-3">
                <PrimaryButton disabled={!target || sending} onClick={() => void sendStaged()}>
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
              <div className="mt-0.5 text-xs text-gray-500">Any size. Files go straight to the other device.</div>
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
              {IOS && (
                <p className="mt-4 max-w-sm text-xs leading-relaxed text-gray-500">
                  After you tap Done, iOS prepares each video first (a small circle fills on the thumbnail). Videos kept in iCloud take longer. Picking a few at a time starts the transfer sooner.
                </p>
              )}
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
    </Section>
  );
}
