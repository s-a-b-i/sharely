import { Check, File as FileIcon, FolderUp, Image as ImageIcon, Link2, Loader2, Plus, Send as SendIcon, Settings as Cog, Settings2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { OutItem } from '../core/engine';
import { formatBytes, formatEta } from '../core/format';
import type { Device, EngineState } from '../core/types';
import { DeviceIcon, deviceLabel, useLargeScreen } from './bits';
import { useClient } from './client';
import { Button, FOCUS, Hint, IconButton, PrimaryButton, TextButton } from './components';
import { isAsked, isLinked } from './Connection';
import { stateOf } from './status';
import { turnOnLocation } from './location';
import { DeviceMap, maxStars, starsOf } from './DeviceMap';
import { AddDevice } from './Devices';
import { itemsFromDrop, itemsFromInput, textFromDrop } from './files';
import { followMoved } from './follow';
import { useDialog } from './Dialog';
import { Pile } from './Preview';
import { Rise } from './Rise';

// iPhones and iPads cannot pick folders from a web page, and prepare videos before they hand them over.
const IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** Files or text that wait for a device to be tapped: dropped on the page, or shared from another app. */
export interface Held {
  items: OutItem[];
  text: string;
}

/** The saved devices as chips to switch on and off; the chosen ones fill with colour and get a check. */
function Who({ paired, codes, toggle }: { paired: Device[]; codes: string[]; toggle: (code: string) => void }) {
  return (
    <div>
      <div className="flex flex-wrap gap-2.5" role="group" aria-label="Who gets it">
        {paired.map((d) => {
          const on = codes.includes(d.code);
          return (
            <button key={d.code} type="button" aria-pressed={on} disabled={isAsked(d)} onClick={() => toggle(d.code)} className={`who ${on ? 'who-on' : ''} ${FOCUS}`}>
              <span className="who-icon">{on ? <Check size={15} strokeWidth={3.4} /> : <DeviceIcon platform={d.platform} size={17} />}</span>
              <span className="min-w-0 truncate">{deviceLabel(d)}</span>
              {!isLinked(d) && <span className="text-[12.5px] font-medium opacity-70">{stateOf(d).short}</span>}
            </button>
          );
        })}
      </div>
      {paired.some((d) => codes.includes(d.code) && !isLinked(d)) && <Hint className="mt-2.5 text-[13px]">Devices that are not connected get it as soon as they are back, while this page stays open.</Hint>}
      {!codes.length && <Hint className="mt-3">Tap one or more devices.</Hint>}
    </div>
  );
}

/**
 * Sending, the same way as on the Android app's home screen: tap the devices that should get it (one that is alone is
 * chosen already), press Send, say what. Or drop files on a device. Files that arrive first wait in a pile.
 */
export function Share({ state, initial, shared, onShared, initialTo, onDevices, onSettings, onCode, card, quick, files: list }: { state: EngineState; initial?: OutItem[]; shared: Held | null; onShared: () => void; initialTo?: string; onDevices: () => void; onSettings: () => void; onCode: () => void; card: ReactNode; quick: ReactNode; files: ReactNode }) {
  const client = useClient();
  const dialog = useDialog();
  const large = useLargeScreen();
  const [mine, setMine] = useState<Held | null>(() => (initial?.length ? { items: initial, text: '' } : null));
  const [open, setOpen] = useState<'send' | 'add' | null>(initialTo ? 'send' : null);
  // null: nobody has chosen yet.
  const [picks, setPicks] = useState<string[] | null>(() => initialTo?.split(',') ?? null);
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [dragging, setDragging] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const pickFor = useRef<string[] | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const media = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);

  const held = mine ?? shared;
  const paired = state.devices.filter((d) => d.paired);
  const ready = paired.filter((d) => !isAsked(d));
  const linked = paired.filter(isLinked);
  const stars = starsOf(state);
  const running = state.transfers.filter((t) => t.status === 'active');
  const total = running.reduce((a, t) => a + t.total, 0);
  const done = running.reduce((a, t) => a + t.done, 0);
  const only = linked.length === 1 ? linked : paired.length === 1 ? ready : [];
  const chosen = ready.filter((d) => (picks ?? only.map((x) => x.code)).includes(d.code));
  const codes = chosen.map((d) => d.code);
  const toggle = (code: string) => ready.some((d) => d.code === code) && setPicks(codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code]);

  useEffect(() => {
    const inputs = [files.current, media.current, folder.current];
    const cancel = () => {
      pickFor.current = null;
      setWaiting(false);
    };
    for (const i of inputs) i?.addEventListener('cancel', cancel);
    return () => {
      for (const i of inputs) i?.removeEventListener('cancel', cancel);
    };
  }, []);

  const close = () => {
    setOpen(null);
    setWriting(false);
  };
  const send = async (picked: string[], what: Held) => {
    setNote('');
    setPicks(null);
    const to = await followMoved(client, state.devices, picked, dialog.confirm);
    // Each device gets its own transfer; they run side by side.
    const results = await Promise.allSettled(
      to.map(async (code) => {
        if (what.items.length) await client.sendFiles(code, what.items);
        if (what.text.trim()) await client.call('sendText', code, what.text);
      }),
    );
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) setNote(failed.reason instanceof Error ? failed.reason.message : String(failed.reason));
  };
  const letGo = () => {
    if (mine) setMine(null);
    else onShared();
  };
  /** The Send button: what is waiting goes out, otherwise ask who and what. */
  const go = () => {
    if (!held || !codes.length) return setOpen('send');
    close();
    letGo();
    void send(codes, held);
  };
  const hold = (what: Held) => {
    if (what.items.length || what.text.trim()) setMine((m) => ({ items: [...(m?.items ?? []), ...what.items], text: what.text || m?.text || '' }));
  };
  /** What is dropped beside the devices goes to the chosen ones, or waits in the pile. */
  const take = (what: Held) => {
    if (codes.length && (what.items.length || what.text.trim())) void send(codes, what);
    else hold(what);
  };
  const read = async (dt: DataTransfer): Promise<Held> => (dt.files.length ? { items: await itemsFromDrop(dt), text: '' } : { items: [], text: textFromDrop(dt) });
  const pick = (input: HTMLInputElement | null) => {
    pickFor.current = codes;
    setWaiting(true);
    input?.click();
  };
  const picked = (input: HTMLInputElement) => {
    const items = itemsFromInput(input.files);
    const to = pickFor.current;
    pickFor.current = null;
    input.value = '';
    setWaiting(false);
    if (!items.length) return;
    if (to?.length) void send(to, { items, text: '' });
    else hold({ items, text: '' });
  };

  const nearby = stars.some((s) => s.kind === 'nearby');
  const asked = stars.find((s) => s.waiting);
  const first = running[0];
  const who = (list: Device[]) => list.map(deviceLabel).join(', ');
  const title = dragging
    ? paired.length
      ? 'Drop on a device'
      : 'Connect a device first'
    : first
      ? first.direction === 'in'
        ? 'Receiving files'
        : 'Sending files'
      : asked && !linked.length
        ? `Waiting for ${asked.name}`
      : paired.length
        ? 'Send your files'
        : held
          ? 'Connect a device to send'
          : 'Connect your devices';
  const more = stars.length - maxStars(large);
  const eta = first ? formatEta(total - done, running.reduce((a, t) => a + t.speed, 0)) : '';
  // How far away the one chosen device is, or why that is not known.
  const one = chosen.length === 1 && chosen[0] && isLinked(chosen[0]) ? chosen[0] : undefined;
  const apart = !one || !state.me.place ? '' : one.place ? `, ${stateOf(one, state.me).short.replace('Within', 'within')}` : '. It has not shared its location yet.';
  const askedDevice = paired.find((d) => d.code === asked?.code);
  const line =
    state.me.error ||
    (first
      ? `${first.direction === 'in' ? 'From' : 'To'} ${running.length === 1 ? first.peerName : `${new Set(running.map((t) => t.peer)).size} devices`}, ${formatBytes(done)} of ${formatBytes(total)}${eta ? `, ${eta}` : ''}`
      : chosen.length
        ? `${chosen.length > 1 ? `${chosen.length} selected` : 'Selected'}: ${who(chosen)}${apart}`
        : linked.length
        ? nearby && more <= 0
          ? 'Tap who gets them'
          : `Tap who gets them${more > 0 ? `, ${more} more under Send` : ''}`
        : asked
          ? `${stateOf(askedDevice ?? (paired[0] as Device)).long}. Tap Accept on it.`
          : nearby
            ? 'Tap a device nearby. It has to accept you first.'
            : paired.length
          ? paired.length === 1 && paired[0]
            ? `${stateOf(paired[0]).long}. Open DropKiwi on it.`
            : 'None of your devices is connected. Open DropKiwi on one of them.'
          : 'Open DropKiwi on your other phone or computer. On the same Wi-Fi it shows up here.');

  const choices = [
    { text: 'Photos and videos', icon: ImageIcon, input: media },
    { text: 'Files', icon: FileIcon, input: files },
    ...(IOS ? [] : [{ text: 'A whole folder', icon: FolderUp, input: folder }]),
  ];
  const row = `card3d card3d-tap flex w-full items-center gap-4 px-5 py-4 text-left text-base font-semibold text-fg ${FOCUS}`;

  return (
    <div
      className="share"
      onDragEnter={(e) => (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/uri-list')) && setDragging(true)}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDropCapture={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        void read(e.dataTransfer).then(take);
      }}
    >
      <div className="stage-devices">
      <DeviceMap
        stars={stars}
        caption={nearby && !linked.length ? ['Nearby devices', 'Tap one to connect'] : linked.length ? [nearby ? 'Your devices and nearby' : 'Your devices', 'Tap as many as you like'] : undefined}
        chosen={codes}
        onAll={setPicks}
        onMe={onCode}
        located={state.settings.location}
        onLocate={() => {
          setNote('');
          if (state.settings.location) void client.call('updateSettings', { location: false });
          else void turnOnLocation(client).then(setNote);
        }}
        onTap={(s) => {
          if (s.kind !== 'nearby') return toggle(s.code);
          void client.call('addDevice', s.code, s.name);
          setPicks([...codes, s.code]);
        }}
        onDropOn={(s, dt) => {
          // The dropped data can only be read right now.
          const what = read(dt);
          if (s.waiting) void what.then(hold);
          else if (s.kind !== 'nearby') void what.then((w) => send([s.code], w));
          else {
            void client.call('addDevice', s.code, s.name);
            void what.then(hold);
          }
        }}
      />
      </div>

      <div className="share-words">
      <div className="share-title px-2 text-center lg:px-0 lg:text-left" role="status">
        <h1 className="text-balance text-[1.6rem] font-semibold leading-[1.1] tracking-[-0.035em] text-fg lg:text-[clamp(2rem,2.9vw,2.9rem)] lg:tracking-[-0.045em]">{title}</h1>
        <p className={`mx-auto mt-1.5 max-w-[44ch] text-[0.95rem] lg:mx-0 lg:mt-3 lg:text-[1rem] lg:leading-relaxed ${state.me.error ? 'text-red-600' : 'text-muted'}`}>{line}</p>
        {note && <p className="mt-2 text-sm text-red-600">{note}</p>}
      </div>

      {IOS && waiting && (
        <div className="card3d mx-auto mt-4 flex w-full max-w-[440px] lg:mx-0 items-center gap-3.5 p-4" role="status">
          <Loader2 size={22} className="shrink-0 animate-spin text-primary" />
          <Hint className="text-sm">Waiting for your files. iOS prepares videos first; long or iCloud videos can take minutes.</Hint>
        </div>
      )}

      {held && (
        <div className="card3d mx-auto mt-4 flex w-full max-w-[440px] lg:mx-0 items-center gap-5 p-3 pl-4" data-held>
          {held.items.length > 0 && <Pile items={held.items} />}
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-bold text-fg">{held.items.length ? (held.items.length === 1 ? held.items[0]?.file.name : `${held.items.length} files`) : held.text}</div>
            <div className="text-[13.5px] text-muted">{held.items.length ? `${formatBytes(held.items.reduce((a, i) => a + i.file.size, 0))}, ready to send` : 'Ready to send'}</div>
          </div>
          <IconButton label="Don't send" onClick={letGo}>
            <X size={16} strokeWidth={2.2} />
          </IconButton>
        </div>
      )}

      {paired.length > 0 && (
        <div className="actions">
          <Button tone="violet" className="!h-12 !px-5 !text-[0.95rem] max-lg:flex-1 lg:!px-6" onClick={go} data-send>
            <SendIcon size={17} strokeWidth={2.1} /> {chosen.length > 1 ? `Send to ${chosen.length} devices` : 'Send files'}
          </Button>
          <Button aria-label="Add a device" className="!h-12 !px-4 !text-[0.95rem] lg:!px-6" onClick={() => setOpen('add')}>
            <Plus size={18} strokeWidth={2.3} /> <span className="lg:hidden">Add</span>
            <span className="max-lg:hidden">Add a device</span>
          </Button>
          <IconButton label="Settings" className="!h-12 !w-12" onClick={onSettings}>
            <Cog size={19} strokeWidth={2} />
          </IconButton>
        </div>
      )}

      {card}
      </div>
      {quick}
      {list}

      <input ref={files} type="file" multiple hidden onChange={(e) => picked(e.target)} />
      <input ref={media} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => picked(e.target)} />
      <input ref={folder} type="file" hidden webkitdirectory="" onChange={(e) => picked(e.target)} />

      {open === 'send' && (
        <Rise title="Send to" onClose={close}>
          {(shut) =>
            !codes.length ? (
              <Who paired={paired} codes={codes} toggle={toggle} />
            ) : writing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!text.trim()) return;
                  void send(codes, { items: [], text });
                  setText('');
                  shut();
                }}
              >
                <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Write or paste a link or text" aria-label="Text or link to send" className="field resize-none !py-3.5" />
                <PrimaryButton type="submit" className="mt-4" disabled={!text.trim()}>
                  <SendIcon size={17} strokeWidth={2.1} /> Send
                </PrimaryButton>
              </form>
            ) : (
              <div className="space-y-4">
              <Who paired={paired} codes={codes} toggle={toggle} />
              {held ? (
                <PrimaryButton
                  onClick={() => {
                    shut();
                    go();
                  }}
                >
                  <SendIcon size={17} strokeWidth={2.1} /> {codes.length > 1 ? `Send to ${codes.length} devices` : 'Send'}
                </PrimaryButton>
              ) : (
              <div className="fan space-y-3.5">
                {choices.map((c, i) => (
                  <button
                    key={c.text}
                    type="button"
                    className={row}
                    style={{ animationDelay: `${80 + i * 50}ms` }}
                    onClick={() => {
                      shut();
                      pick(c.input.current);
                    }}
                  >
                    <c.icon size={22} strokeWidth={2} className="shrink-0" />
                    {c.text}
                  </button>
                ))}
                <button type="button" className={row} style={{ animationDelay: `${80 + choices.length * 50}ms` }} onClick={() => setWriting(true)}>
                  <Link2 size={22} strokeWidth={2} className="shrink-0" />
                  Text or link
                </button>
                <div className="pt-2 text-center">
                  <TextButton
                    className="inline-flex items-center gap-1.5 !text-muted"
                    onClick={() => {
                      shut();
                      onDevices();
                    }}
                  >
                    <Settings2 size={15} /> Rename or remove devices
                  </TextButton>
                </div>
              </div>
              )}
              </div>
            )
          }
        </Rise>
      )}

      {open === 'add' && (
        <Rise title="Add a device" subtitle="Type the code the other device shows, or scan it." onClose={close}>
          {(shut) => <AddDevice autoFocus onAdded={shut} />}
        </Rise>
      )}
    </div>
  );
}
