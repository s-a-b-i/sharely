import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Device, EngineState } from '../core/types';
import { playSound } from '../core/sound';
import { DeviceIcon, deviceLabel } from './bits';
import { platformName } from '../core/format';

/**
 * Shows the moment a device connects or drops, the same way on the website, in the extension and in the Android app
 * (ui/Connect.kt there). The first time a device connects: the stage (.stg-*), two devices spiral in on orbits, a beam
 * joins them and a check lands with a burst. Later reconnects and drops: a small dark island at the top (.isl-*).
 * Keyframes are in theme.css. Neither blocks clicks.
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
const SHOW = { first: 3700, on: 3200, off: 2600 };

/** Connected for real: saved on both sides and reachable now. */
export const isLinked = (d: Device) => d.paired && d.pairedBack && d.online;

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
        if (d.paired) {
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
  if (!note) return null;
  if (note.kind === 'first') return <ConnectionStage key={note.key} name={note.name} platform={note.platform} />;
  const on = note.kind === 'on';
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-3" role="status" aria-live="polite" data-connection={note.kind}>
      <div key={note.key} className={`isl ${on ? 'isl-on' : 'isl-off'}`}>
        <div className="isl-scene" aria-hidden="true">
          <span className="isl-dev isl-dev-a">
            <DeviceIcon platform={platformName()} size={22} />
          </span>
          <span className="isl-line">
            <span className="isl-fill" />
            <span className="isl-spark" />
            <span className="isl-mark">{on ? <Check size={15} strokeWidth={3.4} /> : <X size={15} strokeWidth={3.2} />}</span>
          </span>
          <span className="isl-dev isl-dev-b">
            <DeviceIcon platform={note.platform} size={22} />
          </span>
        </div>
        <div className="isl-text">
          <div className="isl-name">{note.name}</div>
          <div className="isl-sub">{on ? 'Connected' : 'Disconnected'}</div>
        </div>
      </div>
    </div>
  );
}

const SPARKS = Array.from({ length: 14 }, (_, i) => i);

/** The big moment. Every element's resting style is its final state, so without motion it is simply there. */
function ConnectionStage({ name, platform }: { name: string; platform: string }) {
  return (
    <div className="stg" role="status" aria-live="polite" data-connection="on" data-stage>
      <div className="stg-scene" aria-hidden="true">
        <span className="stg-orbit stg-orbit-1" />
        <span className="stg-orbit stg-orbit-2" />
        <span className="stg-orbit stg-orbit-3" />
        {(['a', 'b'] as const).map((side) => (
          <span key={side}>
            {[3, 2, 1].map((n) => (
              <span key={n} className={`stg-arm stg-arm-${side} stg-ghost`} style={{ animationDelay: `${0.15 + n * 0.055}s`, ['--n' as string]: n }}>
                <span />
              </span>
            ))}
          </span>
        ))}
        <span className="stg-beam" />
        {[0, 1, 2].map((i) => (
          <span key={i} className="stg-wave" style={{ animationDelay: `${1.5 + i * 0.17}s` }} />
        ))}
        {SPARKS.map((i) => (
          <span key={i} className="stg-spark" style={{ ['--a' as string]: `${(i / SPARKS.length) * 360}deg` }} />
        ))}
        <span className="stg-arm stg-arm-a">
          <span className="stg-dev stg-dev-me">
            <DeviceIcon platform={platformName()} size={38} />
          </span>
        </span>
        <span className="stg-arm stg-arm-b">
          <span className="stg-dev">
            <DeviceIcon platform={platform} size={38} />
          </span>
        </span>
        <span className="stg-check">
          <Check size={26} strokeWidth={3.6} />
        </span>
      </div>
      <div className="stg-text">
        <div className="stg-title">Connected</div>
        <div className="stg-name">{name}</div>
      </div>
    </div>
  );
}
