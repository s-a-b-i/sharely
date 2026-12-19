import { Check, X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { DeviceIcon } from './bits';

/**
 * DropKiwi's one animation: a thread leaves a device, loops and tangles on its way through the air, reaches the other
 * device and is pulled tight like soft elastic, drawing the two together; then a check settles on it, the devices hop
 * and bits of paper fly. On the full-screen version flat violet washes over the whole screen from that check. An arrow
 * leads the thread when devices connect, a sheet of paper when a file was sent. When a device drops, it snaps.
 *
 * It is computed frame by frame from one clock, with springs instead of fixed curves, so nothing starts or stops
 * abruptly. The Android app has the same numbers in ui/Thread.kt: change both together.
 */
export const THREAD = { draw: 0.35, drawFor: 1.05, pull: 1.4, check: 1.78, text: 2, out: 3.5, end: 3.95 };

export interface Look {
  /** Diameter of a device. */
  dev: number;
  /** Distance of the devices from the middle, before and after the pull. */
  from: number;
  to: number;
  /** Height of the loops. */
  loop: number;
  /** Thickness of the thread. */
  line: number;
  /** Diameter of the check. */
  mark: number;
  /** How far the bits of paper fly; 0 = none. */
  bits: number;
}
export const STAGE: Look = { dev: 84, from: 122, to: 92, loop: 104, line: 7, mark: 54, bits: 230 };
export const STAGE_LARGE: Look = { dev: 124, from: 210, to: 148, loop: 170, line: 10, mark: 78, bits: 420 };
export const CARD: Look = { dev: 52, from: 104, to: 74, loop: 46, line: 4.5, mark: 34, bits: 120 };
export const ISLAND: Look = { dev: 42, from: 54, to: 54, loop: 17, line: 3.5, mark: 26, bits: 0 };
export const ISLAND_LARGE: Look = { dev: 60, from: 82, to: 82, loop: 26, line: 5, mark: 36, bits: 0 };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** From 1 to 0 like a soft spring: starts gently, swings a little past 0 and settles. */
const settle = (t: number, speed = 5, swing = 8) => (t <= 0 ? 1 : Math.exp(-speed * t) * (Math.cos(swing * t) + (speed / swing) * Math.sin(swing * t)));
const glide = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);

/** A point of the thread, s from 0 (first device) to 1. `tangle` 1 = two loops, 0 = a straight line. */
function point(s: number, tangle: number, gap: number, loop: number): [number, number] {
  const a = 4 * Math.PI * s;
  return [-gap + 2 * gap * s + tangle * 0.36 * gap * Math.sin(a), (-tangle * loop * (1 - Math.cos(a)) * (s < 0.5 ? 1 : -0.82)) / 2];
}

/** The bits of paper: direction in turns, distance, size, and which of three colours. The same in ui/Thread.kt. */
const BITS = Array.from({ length: 18 }, (_, i) => ({ turn: i / 18 + ((i * 7) % 5) * 0.011, far: 0.5 + ((i * 11) % 10) / 20, size: 0.7 + ((i * 5) % 4) * 0.2, tone: ['thr-bit0', 'thr-bit1', 'thr-bit2'][i % 3] }));

function path(points: [number, number][]) {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
}

export function ThreadScene({ look, me, other, lead = 'arrow', back = false, broken = false, wash = false }: {
  look: Look;
  me: string;
  other: string;
  lead?: 'arrow' | 'file';
  /** The other device sends: the thread runs from right to left. */
  back?: boolean;
  /** The connection was lost: the thread snaps. */
  broken?: boolean;
  /** Flat violet fills the screen at the check. */
  wash?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const q = <T extends Element>(name: string) => el.querySelector<T>(`[data-t="${name}"]`) as T;
    const [line, tip, a, b, mark, ring] = [q<SVGPathElement>('line'), q<SVGGElement>('tip'), q<HTMLElement>('a'), q<HTMLElement>('b'), q<HTMLElement>('mark'), q<HTMLElement>('ring')];
    const flood = q<SVGCircleElement>('wash');
    const bits = [...el.querySelectorAll<SVGRectElement>('[data-t="bit"]')];
    const dir = back ? -1 : 1;
    const whole = Math.hypot(innerWidth, innerHeight) * 0.62;

    const frame = (t: number) => {
      const pulled = t - THREAD.pull;
      const gap = broken ? look.to : look.to + (look.from - look.to) * settle(pulled, 5.5, 7);
      let d: string;
      let reach = 1;
      if (broken) {
        const cut = t < 0.5 ? 0 : 1 - Math.exp(-6 * (t - 0.5));
        tip.setAttribute('transform', 'scale(0)');
        const half = (side: number) => Array.from({ length: 16 }, (_, i): [number, number] => {
          const u = i / 15;
          return [side * gap * (1 - u * (1 - cut * 0.62)), cut * look.loop * 0.7 * u * u];
        });
        d = path(half(-1)) + path(half(1));
      } else {
        reach = glide(clamp((t - THREAD.draw) / THREAD.drawFor));
        const tangle = settle(pulled);
        const n = Math.max(2, Math.ceil(96 * reach));
        d = path(Array.from({ length: n + 1 }, (_, i) => point((i / n) * reach, tangle, gap, look.loop)).map(([x, y]) => [x * dir, y]));
        const [x, y] = point(reach, tangle, gap, look.loop);
        const [x0, y0] = point(Math.max(0, reach - 0.012), tangle, gap, look.loop);
        const angle = (Math.atan2(y - y0, (x - x0) * dir) * 180) / Math.PI;
        const size = clamp(reach * 9) * clamp((1 - reach) * 12);
        tip.setAttribute('transform', `translate(${x * dir} ${y}) rotate(${lead === 'arrow' ? angle : Math.sin(reach * 12) * 14}) scale(${(size * look.dev) / 84})`);
      }
      line.setAttribute('d', d);
      // Devices swell in; the one that is reached gets a soft knock.
      const swell = (from: number) => (broken ? 1 : Math.max(0, 1 - settle(t - from, 7, 9)));
      const knock = pulled > 0 && !broken ? 1 + 0.13 * Math.exp(-6 * pulled) * Math.sin(15 * pulled) : 1;
      // Both hop for joy, one after the other.
      const hop = (late: number) => (broken ? 0 : -look.dev * (look.bits ? 0.24 : 0.07) * Math.sin(Math.PI * clamp((t - THREAD.check - late) / 0.42)));
      a.style.transform = `translate(${-gap}px, ${hop(0.05)}px) scale(${swell(0.04) * (back ? knock : 1)})`;
      b.style.transform = `translate(${gap}px, ${hop(0.16)}px) scale(${swell(0.16) * (back ? 1 : knock)})`;
      const since = t - (broken ? 0.75 : THREAD.check);
      mark.style.transform = `scale(${since <= 0 ? 0 : 1 - settle(since, 8, 12)})`;
      if (wash) {
        flood.setAttribute('r', String(since <= 0 ? 0 : whole * (1 - (1 - clamp(since / 0.75)) ** 3)));
        el.classList.toggle('thr-lit', since > 0.07);
      }
      BITS.slice(0, bits.length).forEach((b, i) => {
        const p = clamp(since / 1.25);
        const r = look.dev * 0.3 + look.bits * b.far * (1 - (1 - p) ** 3);
        const a = b.turn * 2 * Math.PI;
        const grown = since <= 0 ? 0 : clamp(since * 12) * (1 - p ** 3) * b.size * (look.dev / 84);
        bits[i]!.setAttribute('transform', `translate(${Math.cos(a) * r} ${Math.sin(a) * r * 0.85 + look.bits * 0.35 * p * p}) rotate(${b.turn * 720 + p * 260}) scale(${grown})`);
      });
      const bloomed = broken ? 0 : clamp(since / 1.1);
      const out = 1 - (1 - bloomed) ** 3;
      ring.style.transform = `scale(${0.5 + 1.5 * out})`;
      ring.style.opacity = String(bloomed <= 0 ? 0 : 0.7 * (1 - bloomed));
    };

    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      frame(9);
      return;
    }
    let id = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.max(0, now - start) / 1000;
      frame(t);
      if (t < THREAD.end + 0.5) id = requestAnimationFrame(tick);
    };
    frame(0);
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [look, lead, back, broken, wash]);

  const at = (size: number) => ({ width: size, height: size, margin: -size / 2 });
  return (
    <div ref={root} className={`thr ${broken ? 'thr-off' : ''}`} aria-hidden="true" style={{ height: look.dev }}>
      <svg width="1" height="1">
        <circle data-t="wash" r="0" className="thr-wash" />
        {!broken && look.bits > 0 && BITS.map((b, i) => <rect key={i} data-t="bit" x="-8" y="-5" width="16" height="10" rx="4" className={b.tone} transform="scale(0)" />)}
        <path data-t="line" fill="none" className="thr-line" strokeWidth={look.line} strokeLinecap="round" strokeLinejoin="round" />
        <g data-t="tip">
          {lead === 'arrow' ? (
            <path d="M-13 -13 L6 0 L-13 13" fill="none" className="thr-tip" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <g>
              <rect x="-16" y="-20" width="32" height="40" rx="8" className="thr-paper" />
              <path d="M-8 -7 H8 M-8 1 H8 M-8 9 H2" fill="none" className="thr-tip" strokeWidth={3} strokeLinecap="round" />
            </g>
          )}
        </g>
      </svg>
      <span data-t="ring" className="thr-ring" style={at(look.dev * 1.5)} />
      <span data-t="a" className="thr-dev thr-me" style={at(look.dev)}>
        <DeviceIcon platform={me} size={Math.round(look.dev * 0.44)} />
      </span>
      <span data-t="b" className="thr-dev" style={at(look.dev)}>
        <DeviceIcon platform={other} size={Math.round(look.dev * 0.44)} />
      </span>
      <span data-t="mark" className="thr-mark" style={at(look.mark)}>
        {broken ? <X size={look.mark * 0.54} strokeWidth={3.2} /> : <Check size={look.mark * 0.56} strokeWidth={3.4} />}
      </span>
    </div>
  );
}

/** The full-screen version: the plain page colour, then violet. Never blocks clicks. */
export function Stage({ large, title, name, detail, ...scene }: { large: boolean; title: string; name: string; detail?: string } & Omit<Parameters<typeof ThreadScene>[0], 'look'>) {
  return (
    <div className="stage" role="status" aria-live="polite">
      <ThreadScene look={large ? STAGE_LARGE : STAGE} wash {...scene} />
      <div className="stage-text">
        <div className="stage-title">{title}</div>
        <div className="stage-name">{name}</div>
        {detail && <div className="stage-detail">{detail}</div>}
      </div>
    </div>
  );
}
