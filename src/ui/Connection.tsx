import { useEffect, useRef, useState } from 'react';
import type { Device, EngineState } from '../core/types';
import { playSound } from '../core/sound';
import { isAway } from './status';
import { deviceLabel, useLargeScreen } from './bits';
import { ISLAND, ISLAND_LARGE, Stage, ThreadScene } from './Thread';
import { platformName } from '../core/format';

/**
 * Shows the moment a device connects or drops, the same way on the website, in the extension and in the Android app
 * (ui/Connect.kt there). The first time a device connects it fills the screen (Stage); later reconnects and drops are a
 * small island in the middle. Both use the thread (Thread.tsx). Neither blocks clicks.
 */
interface Note {
  key: number;
  kind: 'first' | 'on' | 'off';
  name: string;
  platform: string;
}

/** A drop shorter than this is a network hiccup: the device coming back is not news. */
const HICCUP = 20_000;
/** How long a device must be gone before the drop is shown. */
const GONE = 4_000;
const SHOW = { first: 3950, on: 3600, off: 2700 };

/** Connected for real: saved on both sides and reachable now. */
export const isLinked = (d: Device) => d.paired && d.pairedBack && d.online;

/** Asked to connect, and it has not said yes. Nothing goes to it before that. */
export const isAsked = (d: Device) => d.paired && d.online && !d.pairedBack;

function useConnectionNotes(state: EngineState | null) {
  const [queue, setQueue] = useState<Note[]>([]);
  const known = useRef<Map<string, { linked: boolean; shown: boolean; met: boolean; lostAt: number; timer?: ReturnType<typeof setTimeout> }> | null>(null);
  const nextKey = useRef(1);
  const sounds = useRef(true);

  useEffect(() => {
    if (!state) return;
    sounds.current = state.settings.sounds;
    const push = (kind: Note['kind'], d: Device) => {
      setQueue((q) => [...q, { key: nextKey.current++, kind, name: deviceLabel(d), platform: d.platform }].slice(-3));
      if (kind !== 'off' && sounds.current) playSound('connected');
    };
    // Devices that are already connected when this window opens are not news.
    const first = !known.current;
    const map = (known.current ??= new Map());
    const seen = new Set<string>();
    for (const d of state.devices) {
      seen.add(d.code);
      const linked = isLinked(d);
      const k = map.get(d.code) ?? { linked: false, shown: false, met: first && linked, lostAt: 0 };
      map.set(d.code, k);
      if (linked && !k.linked) {
        clearTimeout(k.timer);
        if (!first && (!k.shown || Date.now() - k.lostAt > HICCUP)) push(k.met ? 'on' : 'first', d);
        k.shown = true;
        k.met = true;
      } else if (!linked && k.linked) {
        k.lostAt = Date.now();
        // A phone that only switched to another app is not gone.
        if (d.paired && !isAway(d)) {
          k.timer = setTimeout(() => {
            if (k.linked) return;
            k.shown = false;
            push('off', d);
          }, GONE);
        }
      }
      k.linked = linked;
    }
    for (const [code, k] of map)
      if (!seen.has(code)) {
        clearTimeout(k.timer);
        map.delete(code);
      }
  }, [state]);

  useEffect(() => () => known.current?.forEach((k) => clearTimeout(k.timer)), []);

  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), SHOW[current.kind]);
    return () => clearTimeout(t);
  }, [current]);
  return current;
}

export function ConnectionIsland({ state }: { state: EngineState | null }) {
  const note = useConnectionNotes(state);
  const large = useLargeScreen();
  if (!note) return null;
  const on = note.kind !== 'off';
  if (note.kind === 'first')
    return (
      <div key={note.key} data-connection="on" data-stage>
        <Stage large={large} title="Connected" name={note.name} me={platformName()} other={note.platform} />
      </div>
    );
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] grid place-items-center px-3" role="status" aria-live="polite" data-connection={note.kind}>
      <div key={note.key} className={`isl ${on ? 'isl-on' : 'isl-off'}`}>
        <ThreadScene look={large ? ISLAND_LARGE : ISLAND} me={platformName()} other={note.platform} broken={!on} />
        <div className="isl-text">
          <div className="isl-name">{note.name}</div>
          <div className="isl-sub">{on ? 'Connected' : 'Disconnected'}</div>
        </div>
      </div>
    </div>
  );
}
