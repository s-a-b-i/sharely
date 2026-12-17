import { Check, File as FileIcon, FilePlus2, FolderUp, Loader2, Plus, Send as SendIcon, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { OutItem } from '../../core/engine';
import { formatBytes, formatEta, formatSpeed } from '../../core/format';
import type { EngineState, Transfer } from '../../core/types';
import { useClient } from '../../ui/client';
import { itemsFromDrop, itemsFromInput, textFromDrop } from '../../ui/files';
import { DeviceIcon, deviceLabel } from './bits';
import { Button, FOCUS, Hint, IconButton, INPUT, Panel, PrimaryButton, ProgressBar, TextButton } from './components';

// iPhones and iPads cannot pick folders from a web page.
const IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const keyOf = (i: OutItem) => `${i.dir}/${i.file.name}|${i.file.size}|${i.file.lastModified}`;
const ext = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? '').toUpperCase();
const ACTIVE = ['queued', 'offered', 'active', 'paused'];

/** Square preview: the picture or the video's first frame; the file type for anything else. */
function Preview({ file, name, type }: { file?: File; name: string; type: string }) {
  const kind = type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'video' : 'other';
  const ref = useRef<HTMLImageElement & HTMLVideoElement>(null);
  // The object URL is set on the element directly and freed when the preview goes away.
  useEffect(() => {
    const el = ref.current;
    if (!el || !file || kind === 'other') return;
    const u = URL.createObjectURL(file);
    el.src = kind === 'video' ? `${u}#t=0.1` : u;
    return () => URL.revokeObjectURL(u);
  }, [file, kind]);
  return (
    <div className="absolute inset-0 grid place-items-center bg-gray-100 text-gray-400">
      <div className="flex flex-col items-center gap-1">
        <FileIcon size={22} strokeWidth={1.6} />
        {ext(name) && <span className="text-[10px] font-semibold tracking-wide text-gray-500">{ext(name)}</span>}
      </div>
      {file && kind === 'image' && <img ref={ref} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      {file && kind === 'video' && <video ref={ref} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />}
    </div>
  );
}

function Tile({ file, name, size, type, progress, state, onRemove }: { file?: File; name: string; size: number; type: string; progress?: number; state?: 'next' | 'moving' | 'done' | 'stopped'; onRemove?: () => void }) {
  return (
    <li className="min-w-0">
      <div className="relative aspect-square overflow-hidden rounded-xl border border-gray-200">
        <Preview file={file} name={name} type={type} />
        {state === 'done' && (
          <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-emerald-500 text-white" aria-label="Sent">
            <Check size={14} strokeWidth={3} />
          </span>
        )}
        {state === 'next' && <span className="absolute inset-0 bg-white/40" aria-hidden="true" />}
        {onRemove && (
          <button
            type="button"
            aria-label={`Remove ${name}`}
            onClick={onRemove}
            className={`absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80 ${FOCUS}`}
          >
            <X size={14} strokeWidth={2.5} />
          </button>
        )}
        {state === 'moving' && progress !== undefined && (
          <div className="absolute inset-x-0 bottom-0 bg-white/90 p-1.5">
            <ProgressBar value={progress} />
          </div>
        )}
      </div>
      <div className="mt-1.5 truncate text-xs font-medium text-gray-900" title={name}>
        {name}
      </div>
      <div className="text-[11px] text-gray-500">
        {state === 'moving' && progress !== undefined ? `${Math.floor(progress * 100)}% of ${formatBytes(size)}` : state === 'next' ? `Up next, ${formatBytes(size)}` : state === 'stopped' ? 'Not sent' : formatBytes(size)}
      </div>
    </li>
  );
}

const GRID = 'grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-4 xl:grid-cols-5';

/** One outgoing transfer: a summary line and a tile per file. */
function Outgoing({ t, files }: { t: Transfer; files?: OutItem[] }) {
  const client = useClient();
  const finished = !ACTIVE.includes(t.status);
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
              ? 'Paused until the connection is back'
              : t.error || 'Not sent';
  return (
    <div className="rounded-xl border border-gray-200 p-4">
      <div className="flex items-center gap-3">
        {finished ? (
          t.status === 'done' ? <Check size={18} strokeWidth={2.5} className="shrink-0 text-emerald-600" /> : <X size={18} strokeWidth={2.5} className="shrink-0 text-red-600" />
        ) : (
          <Loader2 size={18} strokeWidth={2.2} className="shrink-0 animate-spin text-violet" />
        )}
        <div className="min-w-0 flex-1">
          <div className={`truncate text-sm font-semibold ${t.status === 'failed' ? 'text-red-600' : 'text-gray-900'}`}>{head}</div>
          {(t.status === 'active' || t.status === 'paused') && (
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
      {!finished && <ProgressBar className="mt-3" value={t.status === 'active' || t.status === 'paused' ? (t.total ? t.done / t.total : 0) : -1} tone={t.status === 'paused' ? 'muted' : 'violet'} />}
      <ul className={`mt-4 ${GRID}`}>
        {t.files.map((f, i) => {
          const done = t.status === 'done' || (f.size > 0 && f.done >= f.size);
          const state = done ? 'done' : finished ? 'stopped' : f.done > 0 ? 'moving' : 'next';
          return <Tile key={i} file={files?.[i]?.file} name={f.name} size={f.size} type={f.mime} state={state} progress={f.size ? f.done / f.size : 0} />;
        })}
      </ul>
      {n > t.files.length && <Hint className="mt-3 text-xs">and {n - t.files.length} more files</Hint>}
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
  const [sent, setSent] = useState<Record<string, OutItem[]>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);
  const pickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Default target: the first online device, else the first saved one.
  const target = targets.find((d) => d.code === to) ?? targets.find((d) => d.online) ?? targets[0];
  const total = staged.reduce((a, i) => a + i.file.size, 0);
  // Every outgoing file transfer still moving, plus the finished ones sent from here (until hidden).
  const outgoing = state.transfers.filter((t) => t.direction === 'out' && t.kind === 'files' && (ACTIVE.includes(t.status) || t.id in sent));
  const allFinished = outgoing.every((t) => !ACTIVE.includes(t.status));

  /** Adds picked or dropped files; the same file is never added twice. */
  const stage = (items: OutItem[]) => {
    setPicking(false);
    if (!items.length) return;
    setNote('');
    setStaged((prev) => {
      const seen = new Set(prev.map(keyOf));
      return [...prev, ...items.filter((i) => !seen.has(keyOf(i)) && seen.add(keyOf(i)))];
    });
  };

  // The picker gives no signal while an iPhone prepares videos; show that we are waiting for them.
  const openPicker = (input: HTMLInputElement | null) => {
    if (!input) return;
    setPicking(true);
    if (pickTimer.current) clearTimeout(pickTimer.current);
    pickTimer.current = setTimeout(() => setPicking(false), 10 * 60 * 1000);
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
      const items = staged;
      const id = await client.sendFiles(target.code, items);
      setSent((s) => ({ [id]: items, ...s }));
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
    setNote(`Sent to ${deviceLabel(target)}.`);
  };

  const devicePicker =
    targets.length > 0 ? (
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
              className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${FOCUS} ${on ? 'border-violet bg-violet text-white' : 'border-gray-300 text-gray-800 hover:bg-gray-50'}`}
            >
              <DeviceIcon platform={d.platform} size={15} />
              <span>{deviceLabel(d)}</span>
              {!d.online && <span className={`text-xs font-normal ${on ? 'text-white/80' : 'text-gray-500'}`}>offline</span>}
            </button>
          );
        })}
      </div>
    ) : undefined;

  return (
    <Panel title="Send" action={devicePicker}>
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
        className={`rounded-xl border-2 border-dashed transition ${over ? 'border-violet bg-violet/[0.05]' : 'border-gray-300'} ${staged.length ? 'p-4' : 'px-5 py-10 text-center sm:py-14'}`}
      >
        {picking && !staged.length ? (
          <div className="flex flex-col items-center" role="status">
            <Loader2 size={30} strokeWidth={2} className="animate-spin text-violet" />
            <div className="mt-3 text-base font-semibold text-gray-900">Waiting for your files</div>
            <Hint className="mt-1 max-w-sm text-sm">
              {IOS ? 'iOS is preparing the videos you picked. Long or iCloud videos can take minutes; they appear here as soon as iOS hands them over.' : 'Choose files in the window that opened.'}
            </Hint>
          </div>
        ) : staged.length ? (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-gray-900">
                {staged.length} file{staged.length === 1 ? '' : 's'}, {formatBytes(total)}
              </div>
              <div className="flex items-center gap-5">
                <TextButton className="inline-flex items-center gap-1" onClick={() => openPicker(fileRef.current)}>
                  <Plus size={15} strokeWidth={2.2} /> Add more
                </TextButton>
                <TextButton className="text-gray-500" onClick={() => setStaged([])}>
                  Clear
                </TextButton>
              </div>
            </div>
            <ul className={GRID}>
              {staged.map((it) => (
                <Tile
                  key={keyOf(it)}
                  file={it.file}
                  name={it.dir ? `${it.dir}/${it.file.name}` : it.file.name}
                  size={it.file.size}
                  type={it.file.type}
                  onRemove={() => setStaged((s) => s.filter((x) => keyOf(x) !== keyOf(it)))}
                />
              ))}
              {picking && (
                <li className="min-w-0" role="status">
                  <div className="grid aspect-square place-items-center rounded-xl border border-dashed border-gray-300 text-violet">
                    <Loader2 size={20} className="animate-spin" />
                  </div>
                  <div className="mt-1.5 text-xs text-gray-500">Waiting for more</div>
                </li>
              )}
            </ul>
            <PrimaryButton className="mt-5" disabled={!target || sending} onClick={() => void sendStaged()}>
              {sending ? <Loader2 size={17} className="animate-spin" /> : <SendIcon size={16} strokeWidth={2} />}
              Send {staged.length} file{staged.length === 1 ? '' : 's'}
              {target ? ` to ${deviceLabel(target)}` : ''}
            </PrimaryButton>
            {!target && <Hint className="mt-2 text-xs">Add a device first.</Hint>}
            {target && !target.online && <Hint className="mt-2 text-xs">{deviceLabel(target)} is offline. The files go as soon as it is back, while this page stays open.</Hint>}
          </>
        ) : (
          <>
            <div className="text-lg font-bold tracking-[-0.02em] text-gray-900">{IOS ? 'Choose photos, videos or any file' : 'Drop files or folders here'}</div>
            <Hint className="mt-1">Any type and any size. Files go straight to the other device.</Hint>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Button tone="violet" onClick={() => openPicker(fileRef.current)} disabled={!target} className="h-11 px-4 text-[15px]">
                <FilePlus2 size={16} strokeWidth={2} /> Choose files
              </Button>
              {!IOS && (
                <Button onClick={() => openPicker(dirRef.current)} disabled={!target} className="h-11 px-4 text-[15px]">
                  <FolderUp size={16} strokeWidth={2} /> Choose a folder
                </Button>
              )}
            </div>
            {!target && <Hint className="mt-3 text-xs">Add a device first.</Hint>}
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

      {IOS && !staged.length && !picking && (
        <div className="mt-4 rounded-xl bg-gray-50 p-4 text-sm leading-relaxed text-gray-600">
          <span className="font-semibold text-gray-900">Sending videos from an iPhone.</span> When you pick from Photos, iOS prepares every video before Sharely receives it, which can take a few minutes for long or iCloud videos. For the fastest start and the original quality, save the videos to the Files app, then tap Choose files and pick Choose File (or Browse).
        </div>
      )}

      {outgoing.length > 0 && (
        <div className="mt-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-900">{allFinished ? 'Finished' : 'Sending now'}</h3>
            {allFinished && (
              <TextButton className="text-gray-500" onClick={() => setSent({})}>
                Hide
              </TextButton>
            )}
          </div>
          {outgoing.map((t) => (
            <Outgoing key={t.id} t={t} files={sent[t.id]} />
          ))}
        </div>
      )}

      <form
        className="mt-6 flex gap-2 border-t border-gray-100 pt-5"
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
          rows={1}
          placeholder="Or paste a link or some text"
          aria-label="Text or link to send"
          className={`min-h-[2.75rem] flex-1 resize-y py-2.5 ${INPUT}`}
        />
        <Button tone="violet" type="submit" disabled={!target || !text.trim()} className="!h-auto self-stretch px-4">
          Send
        </Button>
      </form>
      {note && <Hint className="mt-2 text-xs">{note}</Hint>}
    </Panel>
  );
}
