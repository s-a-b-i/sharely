import { Check, MapPin } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { platformName } from '../core/format';
import { farText, HERE, way } from '../core/place';
import type { EngineState, Transfer } from '../core/types';
import { DeviceIcon, deviceLabel, useLargeScreen } from './bits';
import { FOCUS } from './components';
import { isLinked } from './Connection';
import { City, House, tall } from './City';
import { LOT, route, seeded, smooth, toLot, toScreen, way as line, type Lot, type Point } from './lots';
import { stateOf } from './status';
import { transferTitle } from './Transfers';

/** A device files can go to: a saved one, or a new one found on the same network. */
export interface Star {
  code: string;
  name: string;
  platform: string;
  kind: 'linked' | 'saved' | 'nearby';
  /** Saved here, but the other side has not accepted yet. */
  waiting: boolean;
  /** What is going on with it, in a few words. */
  text?: string;
  moving?: Transfer;
  /** How far away it is and in which direction, when both sides share their location. */
  far?: { km: number; deg: number };
}

/** More than this do not fit on one screen; the rest is in the send panel. */
export const maxStars = (large: boolean) => (large ? 8 : 5);

export function starsOf(state: EngineState): Star[] {
  return [
    ...state.devices
      .filter((d) => d.paired)
      .map((d): Star => ({
        code: d.code,
        name: deviceLabel(d),
        platform: d.platform,
        kind: isLinked(d) ? 'linked' : 'saved',
        waiting: d.online && !d.pairedBack,
        text: stateOf(d, state.me).short,
        moving: state.transfers.find((t) => t.peer === d.code && t.status === 'active'),
        far: state.me.place && d.place ? way(state.me.place, d.place) : undefined,
      }))
      .sort((a, b) => Number(b.kind === 'linked') - Number(a.kind === 'linked')),
    ...(state.settings.discoverable ? state.nearby : []).map((d): Star => ({ code: d.code, name: d.name, platform: d.platform, kind: 'nearby', waiting: false })),
  ];
}

const describe = (s: Star) =>
  s.kind === 'nearby' ? `Connect to ${s.name}` : `Send to ${s.name}, ${s.kind === 'linked' ? 'connected' : (s.text ?? 'not connected').toLowerCase()}`;

/** What is going on with a device, in words. */
function story(s: Star) {
  if (s.moving) return `${s.moving.direction === 'in' ? 'Receiving' : 'Sending'} ${transferTitle(s.moving)}`;
  if (s.kind === 'linked') return s.far ? farText(s.far.km) : 'Connected';
  if (s.kind === 'nearby') return 'Tap to connect';
  return s.text ?? 'Offline';
}

/** Room for the houses and names at the edges, and how far out the devices lie: connected ones close by. */
const SIZE = {
  large: { side: 92, top: 112, under: 72, linked: 0.68, saved: 0.86, nearby: 1 },
  small: { side: 50, top: 52, under: 32, linked: 0.86, saved: 1, nearby: 1 },
};
/** The sign with the device's picture, above its house. */
const SIGN = { large: 23, small: 14 };

/** A device in a key is its code, its kind and, if known, its direction and distance: "K7QM2XPAlinked:90:2.4". */
const kindOf = (k: string) => k.slice(8).split(':')[0] as Star['kind'];

/** Moves directions that are too close together apart, so that no device covers another. */
function spread(angles: number[]) {
  const n = angles.length;
  const gap = Math.min(0.95, ((Math.PI * 2) / n) * 0.82);
  const order = angles.map((_, i) => i).sort((a, b) => (angles[a] as number) - (angles[b] as number));
  for (let round = 0; n > 1 && round < 80; round++)
    order.forEach((i, at) => {
      const j = order[(at + 1) % n] as number;
      const short = gap - ((angles[j] as number) + (at === n - 1 ? Math.PI * 2 : 0) - (angles[i] as number));
      if (short <= 0) return;
      angles[i] = (angles[i] as number) - short / 2;
      angles[j] = (angles[j] as number) + short / 2;
    });
}

/** Written out, because the style sheet only keeps names it can find in the code. */
const STREET = { linked: 'street-linked', saved: 'street-saved', nearby: 'street-nearby' };

type Box = [x0: number, y0: number, x1: number, y1: number];
/** What a device covers: its sign and house, and its name below. */
const covers = ([x, y]: Point, kind: Star['kind'] | 'me', large: boolean, far: boolean): Box[] =>
  large
    ? [[x - 36, y - tall(kind, true) - 68, x + 36, y + 14], [x - 72, y + 12, x + 72, y + (kind === 'me' ? 40 : 66)]]
    : [[x - 19, y - tall(kind, false) - 38, x + 19, y + 8], [x - (far ? 50 : 38), y + 6, x + (far ? 50 : 38), y + (far ? 42 : 29)]];
const shared = (a: Box[], b: Box[]) =>
  a.reduce((sum, p) => sum + b.reduce((s, q) => s + Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1])), 0), 0);

/** Where everything lies in the city, and the streets to it. `corners`: which corners hold text. */
function grow(key: string, w: number, h: number, large: boolean, corners: string) {
  const z = large ? SIZE.large : SIZE.small;
  const list = key ? key.split(',') : [];
  const mid: Point = [Math.round(w / 2), Math.round((z.top + h - z.under) / 2)];
  const rx = w / 2 - z.side;
  const ry = Math.max(20, (h - z.under - z.top) / 2);
  const lot = LOT[large ? 'large' : 'small'];
  const used = new Set(['0,0']);
  const full: Box[] = covers(mid, 'me', large, false);
  if (corners.includes('a')) full.push([0, 0, large ? 225 : 140, large ? 50 : 40]);
  if (corners.includes('b')) full.push([w - 124, 0, w, 34]);
  if (corners.includes('c')) full.push([w - 168, h - 48, w, h]);
  const outAt = (km: number) => z.linked + (1 - z.linked) * Math.min(1, Math.log10(1 + km) / 3);
  const low = large ? 0.86 : 0.95;
  // A device whose place is known lies in its real direction, north is up.
  const angles = list.map((k, i) => {
    const deg = k.split(':')[1];
    const turn = deg ? Number(deg) / 360 - 0.25 : -0.62 + i / list.length + (seeded(k.slice(0, 8))() - 0.5) * 0.045;
    return (((turn + 1.5) % 1) - 0.5) * Math.PI * 2;
  });
  if (list.some((k) => k.includes(':'))) spread(angles);
  const cells = list.map((k, i) => {
    const own = seeded(k.slice(0, 8));
    own();
    const a = angles[i] as number;
    const km = k.split(':')[2];
    // Further away in the world is further out here; 1000 km and more lie at the edge.
    const far = km ? outAt(Number(km)) : z[kindOf(k)] - (large ? own() * 0.05 : 0);
    const wish: Point = [mid[0] + Math.cos(a) * rx * far, mid[1] + Math.sin(a) * ry * Math.max(far, km && h > 240 ? 0 : low)];
    // On the nearest lot where neither its house nor its name covers another one.
    const [ci, cj] = toLot(mid, lot, wish);
    let spot: Lot = [ci, cj];
    let best = Infinity;
    for (let i = ci - 6; i <= ci + 6; i++)
      for (let j = cj - 6; j <= cj + 6; j++) {
        const p = toScreen(mid, lot, [i, j]);
        if (used.has(`${i},${j}`) || p[0] < z.side - 14 || p[0] > w - z.side + 14 || p[1] < z.top - 6 || p[1] > h - z.under + 8) continue;
        const cost = Math.hypot(p[0] - wish[0], p[1] - wish[1]) + shared(covers(p, kindOf(k), large, !!km || kindOf(k) === 'saved'), full) * (large ? 0.12 : 0.3);
        if (cost < best) [best, spot] = [cost, [i, j]];
      }
    used.add(spot.join());
    full.push(...covers(toScreen(mid, lot, spot), kindOf(k), large, !!km || kindOf(k) === 'saved'));
    const turns = route(spot);
    const street = smooth(turns.map((t) => toScreen(mid, lot, t)));
    return { at: toScreen(mid, lot, spot), lot: spot, turns, line: street, back: [...street].reverse() };
  });
  return { mid, cells, lots: cells.map((c): Lot => c.lot), streets: cells.map((c) => c.turns) };
}

/** What runs along which nerve. `moves`: in, out or nothing for each device; `on`: the chosen codes. */
function impulses(net: ReturnType<typeof grow>, key: string, moves: string, on: string, large: boolean) {
  const dir = moves.split(',');
  const out = net.cells.flatMap((c, i) => {
    const s = key.split(',')[i] ?? '';
    const size = large ? 4.2 : 2.6;
    if (dir[i]) return [0, 0.25, 0.5, 0.75].map((at) => ({ line: dir[i] === 'in' ? c.back : c.line, color: dir[i] === 'in' ? '#16a35a' : '#3f22c4', every: 1.6, speed: 1.1, size, at, ring: dir[i] === 'in' ? '#16a35a' : '#6c4cf5' }));
    if (on.includes(s.slice(0, 8))) return [{ line: c.line, color: '#ffffff', every: 1.9, speed: 1.2, size: size * 0.62, at: i * 0.31, ring: '#6c4cf5' }];
    const near = kindOf(s) === 'nearby';
    if (kindOf(s) === 'saved') return [];
    // Connected devices answer each other; new ones nearby call from outside.
    return [{ line: i % 2 || near ? c.back : c.line, color: near ? '#8f79f5' : '#6c4cf5', every: 3.4, speed: 1.7, size: size * 0.8, at: i * 0.37, ring: i % 2 || near ? '' : '#8b74ff' }];
  });
  return out;
}

/** Something that happens once: an impulse to a device that was just chosen, or the burst when its files have arrived. */
interface Shot {
  line: Point[];
  color: string;
  kind: 'choose' | 'done';
  from: number;
}

/**
 * The impulses: lights that run along the streets and make a small ripple where they arrive. Drawn on one canvas, at most 60
 * times a second, so that they cost next to nothing.
 */
function Impulses({ w, h, large, runs, shots }: { w: number; h: number; large: boolean; runs: ReturnType<typeof impulses>; shots: RefObject<Shot[]> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const g = el?.getContext('2d');
    if (!el || !g || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const scale = Math.min(2, devicePixelRatio || 1);
    el.width = w * scale;
    el.height = h * scale;
    const cell = large ? 40 : 21;
    const spot = (line: Point[], u: number): Point => {
      const f = Math.min(1, Math.max(0, u)) * (line.length - 1);
      const a = line[Math.floor(f)] as Point;
      const b = line[Math.ceil(f)] as Point;
      return [a[0] + (b[0] - a[0]) * (f % 1), a[1] + (b[1] - a[1]) * (f % 1)];
    };
    // A short tail behind the head, thicker towards the front.
    const spark = (line: Point[], p: number, size: number, tail: number) => {
      for (let i = 0; i < tail; i++) {
        const u = p - i * 0.022;
        if (u < 0) break;
        const [x, y] = spot(line, u);
        g.globalAlpha = (1 - i / tail) * Math.min(1, p * 8, (1 - p) * 8);
        g.beginPath();
        g.arc(x, y, size * Math.max(0.2, 1 - i * 0.08), 0, 7);
        g.fill();
      }
    };
    const ripple = (at: Point, t: number, far: number, strength: number) => {
      if (t <= 0 || t >= 1) return;
      g.globalAlpha = strength * (1 - t) ** 1.5;
      g.lineWidth = (large ? 3 : 2) * (1 - t * 0.6);
      g.beginPath();
      const r = cell + far * (1 - (1 - t) ** 3);
      g.ellipse(at[0], at[1], r, r / 2, 0, 0, 7); // flat on the ground
      g.stroke();
    };
    let id = 0;
    let last = 0;
    // Off screen (the visitor scrolled on): no frames until it is back in view.
    let seen = true;
    const view = new IntersectionObserver(([e]) => {
      const was = seen;
      seen = !!e?.isIntersecting;
      if (seen && !was) {
        cancelAnimationFrame(id);
        id = requestAnimationFrame(draw);
      }
    });
    view.observe(el);
    const draw = (now: number) => {
      if (!seen) return;
      // Nothing runs and nothing bursts: stop until something changes (choosing a device or a transfer ending
      // starts this again), instead of clearing an empty canvas 60 times a second.
      if (!runs.length && !shots.current.length) {
        g.clearRect(0, 0, el.width, el.height);
        return;
      }
      id = requestAnimationFrame(draw);
      if (now - last < 14) return;
      last = now;
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.clearRect(0, 0, w, h);
      for (const r of runs) {
        const age = ((now / 1000 / r.every + r.at) % 1) * r.every;
        g.fillStyle = r.color;
        if (age < r.speed) spark(r.line, age / r.speed, r.size, r.ring ? 9 : 5);
        else if (r.ring) {
          g.strokeStyle = r.ring;
          ripple(r.line[r.line.length - 1] as Point, (age - r.speed) / 0.8, large ? 15 : 9, 0.5);
        }
      }
      const list = shots.current;
      for (const s of list) {
        const t = (now - s.from) / 1000;
        const end = s.line[s.line.length - 1] as Point;
        g.fillStyle = g.strokeStyle = s.color;
        if (s.kind === 'choose') {
          if (t < 0.42) spark(s.line, t / 0.42, large ? 8 : 5, 14);
          ripple(end, (t - 0.38) / 0.75, large ? 34 : 20, 0.9);
        } else {
          for (const late of [0, 0.16, 0.32]) ripple(end, (t - late) / 1, large ? 52 : 30, 0.9);
          // Sparks fly off in all directions.
          const p = Math.min(1, Math.max(0, t / 0.9));
          g.globalAlpha = 1 - p;
          for (let k = 0; k < 12; k++) {
            const far = cell + (large ? 46 : 26) * (1 - (1 - p) ** 3) * (0.75 + (k % 3) * 0.2);
            g.beginPath();
            g.arc(end[0] + Math.cos((k / 12) * Math.PI * 2 + 0.2) * far, end[1] + Math.sin((k / 12) * Math.PI * 2 + 0.2) * far, (large ? 4 : 2.6) * (1 - p * 0.6), 0, 7);
            g.fill();
          }
        }
      }
      if (list.length) shots.current = list.filter((s) => now - s.from < 1500);
      g.globalAlpha = 1;
    };
    id = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(id);
      view.disconnect();
    };
  }, [w, h, large, runs, shots]);
  return <canvas ref={ref} className="net-layer" style={{ width: w, height: h }} aria-hidden="true" />;
}

/**
 * The devices as houses in a small city. This device is the one in the middle, and a street leads to every other. Where
 * locations are shared they lie in their real direction, further out the further away they are.
 * A nerve leads to each: full colour when the device is chosen, filling up while
 * files go through it. Impulses run along the nerves, quickly and to exactly those devices that get something.
 */
export function DeviceMap({ stars, chosen, onTap, onMe, onAll, onDropOn, onLocate, located = false, caption }: { stars: Star[]; chosen: string[]; onTap: (s: Star) => void; onMe: () => void; onAll: (codes: string[]) => void; onDropOn: (s: Star, dt: DataTransfer) => void; /** Turns distances on or off; `located`: they are on. */ onLocate?: () => void; located?: boolean; caption?: [string, string] }) {
  const large = useLargeScreen();
  const [over, setOver] = useState('');
  const [[w, h], setBox] = useState<Point>([0, 0]);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setBox((b) => (b[0] === el.clientWidth && b[1] === el.clientHeight ? b : [el.clientWidth, el.clientHeight]));
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const shown = stars.slice(0, maxStars(large));
  const linked = stars.filter((s) => s.kind === 'linked').map((s) => s.code);
  const key = `${shown.map((s) => s.code + s.kind + (s.far && s.far.km >= HERE ? `:${Math.round(s.far.deg / 5) * 5}:${Number(s.far.km.toPrecision(2))}` : '')).join()}`;

  // Where everything lies. Only when the devices or the size change, not while files are moving.
  const corners = `${caption && (large || h > 380) ? 'a' : ''}${large ? (linked.length > 1 ? 'b' : '') + (onLocate ? 'c' : '') : onLocate ? 'b' : ''}`;
  const net = useMemo(() => grow(key, w, h, large, corners), [key, w, h, large, corners]);

  const moves = `${shown.map((s) => (s.moving ? s.moving.direction : '')).join()}`;
  const on = `${chosen.join()}`;
  const runs = useMemo(() => impulses(net, key, moves, on, large), [net, key, moves, on, large]);

  // An impulse shoots to every device that was just chosen, and bursts where files have just arrived.
  const shots = useRef<Shot[]>([]);
  const before = useRef({ on: '', moves: {} as Record<string, string> });
  useEffect(() => {
    const kinds = key.split(',');
    const dirs = moves.split(',');
    const now: Record<string, string> = {};
    kinds.forEach((k, i) => {
      const code = k.slice(0, 8);
      const c = net.cells[i];
      now[code] = dirs[i] ?? '';
      if (!c) return;
      if (on.includes(code) && !before.current.on.includes(code)) shots.current.push({ line: c.line, color: '#6c4cf5', kind: 'choose', from: performance.now() });
      if (before.current.moves[code] && !dirs[i]) shots.current.push({ line: before.current.moves[code] === 'in' ? c.back : c.line, color: '#16a35a', kind: 'done', from: performance.now() });
    });
    before.current = { on, moves: now };
  }, [key, on, moves, net]);

  const all = linked.length > 0 && linked.every((c) => chosen.includes(c));
  return (
    <div
      className="net"
      ref={box}
    >
      {w > 0 && (
        <>
          <City w={w} h={h} large={large} mid={net.mid} lots={net.lots} streets={net.streets} />
          <svg className="net-layer" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            {/* Connected streets after the others and chosen ones last, so that they lie on top where streets share a stretch. */}
            {shown
              .map((s, i) => ({ s, c: net.cells[i], picked: chosen.includes(s.code) }))
              .sort((a, b) => Number(a.picked) - Number(b.picked) || Number(a.s.kind === 'linked') - Number(b.s.kind === 'linked'))
              .map(({ s, c, picked }) => {
                if (!c) return null;
                const back = s.moving?.direction === 'in';
                const part = s.moving?.total ? Math.max(0.03, s.moving.done / s.moving.total) : 0;
                return (
                  <g key={s.code} className={`street ${STREET[s.kind]} ${picked ? 'street-on' : ''}`}>
                    <path d={line(c.line)} className="street-edge" />
                    <path d={line(c.line)} className="street-top" />
                    {s.moving && <path d={line(back ? c.back : c.line)} pathLength={100} strokeDasharray={`${part * 100} 100`} className={`street-part ${back ? 'street-in' : ''}`} />}
                  </g>
                );
              })}
          </svg>
          <Impulses w={w} h={h} large={large} runs={runs} shots={shots} />
          <svg className="net-layer" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            {[
              { key: 'me', at: net.mid, el: <House key="me" at={net.mid} large={large} kind="me" /> },
              ...shown.map((s, i) => {
                const at = net.cells[i]?.at ?? net.mid;
                return { key: s.code, at, el: <House key={s.code} at={at} large={large} kind={s.kind} picked={chosen.includes(s.code)} part={s.moving?.total ? s.moving.done / s.moving.total : undefined} incoming={s.moving?.direction === 'in'} wait={120 + i * 70} /> };
              }),
            ]
              .sort((a, b) => a.at[1] - b.at[1])
              .map((x) => x.el)}
          </svg>
          <button type="button" className={`net-me ${FOCUS}`} style={{ left: net.mid[0], top: net.mid[1], '--tall': `${tall('me', large) + SIGN[large ? 'large' : 'small'] + (large ? 18 : 8)}px` } as CSSProperties} onClick={onMe} aria-label="This device. Show its QR code">
            <span className="net-soma">
              <DeviceIcon platform={platformName()} size={large ? 28 : 17} />
            </span>
            <span className="net-name">This device</span>
          </button>
          {shown.map((s, i) => {
            const c = net.cells[i];
            if (!c) return null;
            const picked = chosen.includes(s.code);
            return (
              <button
                key={s.code}
                type="button"
                aria-label={describe(s)}
                aria-pressed={s.kind === 'nearby' ? undefined : picked}
                data-star={s.kind}
                className={`net-cell ${picked ? 'star-on' : ''} ${over === s.code ? 'net-over' : ''}`}
                style={{ left: c.at[0], top: c.at[1], animationDelay: `${200 + i * 70}ms`, '--tall': `${tall(s.kind, large) + SIGN[large ? 'large' : 'small'] + (large ? 16 : 7)}px` } as CSSProperties}
                onClick={() => onTap(s)}
                onDragEnter={() => setOver(s.code)}
                onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver('')}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOver('');
                  onDropOn(s, e.dataTransfer);
                }}
              >
                <span className="net-soma">
                  <DeviceIcon platform={s.platform} size={large ? 24 : 15} />
                  {picked && (
                    <span className="net-check">
                      <Check size={large ? 14 : 10} strokeWidth={3.6} />
                    </span>
                  )}
                </span>
                <span className="net-name">
                  <span className="truncate">{s.name}</span>
                  {s.moving && <b>{Math.floor((s.moving.total ? s.moving.done / s.moving.total : 0) * 100)}%</b>}
                </span>
                {(large || s.far || s.kind === 'saved') && <span className="net-story">{story(s)}</span>}
              </button>
            );
          })}
          {!shown.length && (
            <div className="net-empty" role="status">
              Looking for devices nearby
            </div>
          )}
          {shown.some((s) => s.far && s.far.km >= HERE) && (
            <span className="net-north" aria-hidden="true">
              N
            </span>
          )}
          {caption && (large || h > 380) && (
            <p className="net-caption">
              <b>{caption[0]}</b>
              {caption[1]}
            </p>
          )}
          {onLocate && (
            <button type="button" aria-pressed={located} className={`net-locate ${FOCUS}`} onClick={onLocate}>
              <MapPin size={large ? 16 : 13} strokeWidth={2.2} /> {located ? 'Hide distances' : 'Show distances'}
            </button>
          )}
          {linked.length > 1 && (
            <button type="button" className={`net-all ${FOCUS}`} onClick={() => onAll(all ? [] : linked)}>
              {all ? 'Select none' : 'Select all'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
