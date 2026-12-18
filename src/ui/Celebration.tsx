import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Transfer } from '../core/types';
import { useClient } from './client';
import { transferTitle } from './Transfers';

/**
 * Completion animation, in two sizes. On a phone or a small window, a card rises at the bottom of the screen, a
 * paper plane flies along a curved trail and lands as a check with a ring and a small confetti burst. On a large
 * screen it takes the whole stage: the screen dims, a big plane flies a long hopping trail, and the check lands
 * with a glow, rays, shock rings and a full confetti burst. Plain CSS and SVG (the keyframes are in theme.css).
 * It never blocks clicks, and it is still for people who ask for less motion.
 */
interface Item {
  key: string;
  direction: 'in' | 'out';
  title: string;
  who: string;
}

const SHOW_MS = 3200;
const SHOW_MS_LARGE = 3700;
/** Screens that get the large version. The extension popup and phones are always below this. */
const LARGE = '(min-width: 1024px) and (min-height: 620px)';
// The flight path inside the 320 x 96 scene; both end at the centre (160, 52), where the check appears.
const PATH_OUT = 'M 14 86 C 70 6, 214 -4, 160 52';
const PATH_IN = 'M 306 10 C 250 -6, 96 18, 160 52';
const CONFETTI = ['#6c4cf5', '#10b981', '#f59e0b', '#f43f5e', '#3d8bff', '#a78bfa', '#34d399', '#fb7185'];

function useLargeScreen() {
  const [large, setLarge] = useState(() => typeof matchMedia === 'function' && matchMedia(LARGE).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(LARGE);
    const on = () => setLarge(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return large;
}

function PaperPlane({ size = 40 }: { size?: number }) {
  // Two facets and a fold line give the plane its 3D look; the drop shadow lifts it off the card.
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{ filter: `drop-shadow(0 ${size / 7}px ${size / 7}px rgb(76 50 200 / 0.38))` }}>
      <path d="M44 4 4 21l15 6z" fill="var(--primary)" />
      <path d="M44 4 19 27l6 16z" fill="var(--primary-edge)" />
      <path d="M44 4 19 27l-1 11 7-5z" fill="#ffffff" opacity="0.85" />
      <path d="M44 4 19 27" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

function CelebrationCard({ item }: { item: Item }) {
  const path = item.direction === 'out' ? PATH_OUT : PATH_IN;
  return (
    <div className="cel-card card3d pointer-events-none w-[min(340px,calc(100vw-2rem))] overflow-hidden p-0" role="status" aria-live="polite">
      <div className="relative mx-auto h-24 w-[320px] max-w-full">
        <svg className="absolute inset-0" width="320" height="96" viewBox="0 0 320 96" aria-hidden="true">
          <path className="cel-trail" d={path} pathLength={1} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="0.012 0.02" />
        </svg>
        <span className="cel-plane absolute left-0 top-0" style={{ offsetPath: `path('${path}')` }}>
          <PaperPlane />
        </span>
        <span className="absolute left-[160px] top-[52px] -translate-x-1/2 -translate-y-1/2">
          <span className="cel-ring absolute inset-0 rounded-full border-[3px] border-emerald-500" />
          {CONFETTI.map((c, i) => {
            const a = (i / CONFETTI.length) * Math.PI * 2;
            return (
              <span
                key={i}
                className="cel-dot absolute left-1/2 top-1/2 h-2 w-2 rounded-[2px]"
                style={{ background: c, ['--x' as string]: `${Math.cos(a) * 46}px`, ['--y' as string]: `${Math.sin(a) * 34}px`, ['--r' as string]: `${i * 47}deg` }}
              />
            );
          })}
          <span className="cel-check relative grid h-12 w-12 place-items-center rounded-full bg-emerald-500 text-white shadow-[0_3px_0_#047857,0_8px_18px_rgb(16_185_129/0.35)]">
            <Check size={26} strokeWidth={3.2} />
          </span>
        </span>
      </div>
      <div className="cel-text px-5 pb-4 text-center">
        <div className="text-[17px] font-extrabold tracking-[-0.02em] text-fg">{item.direction === 'out' ? `Sent to ${item.who}` : `Received from ${item.who}`}</div>
        <div className="mt-0.5 truncate text-[14px] text-muted">{item.title}</div>
      </div>
    </div>
  );
}

// The large stage: a 640 x 300 scene; both paths end at the centre of the check (320, 168).
const BIG_OUT = 'M 28 286 C 120 40, 520 -30, 320 168';
const BIG_IN = 'M 612 26 C 500 -16, 150 52, 320 168';
const TRAIL_DOTS = 6;
const RAYS = 14;
// Confetti: colour, shape and an even spread round the circle, with a little fixed variety per piece.
const BIG_CONFETTI = Array.from({ length: 40 }, (_, i) => {
  const a = (i / 40) * Math.PI * 2 + (i % 3) * 0.09;
  const d = 150 + ((i * 37) % 110);
  return {
    color: CONFETTI[i % CONFETTI.length],
    shape: i % 4 === 0 ? 'h-3 w-3 rounded-full' : i % 4 === 1 ? 'h-4 w-[6px] rounded-[2px]' : 'h-3 w-3 rounded-[3px]',
    x: Math.cos(a) * d * 1.35,
    y: Math.sin(a) * d * 0.8,
    fall: 40 + ((i * 53) % 70),
    r: (i * 67) % 540,
    delay: (i % 5) * 0.02,
  };
});

function CelebrationStage({ item }: { item: Item }) {
  const path = item.direction === 'out' ? BIG_OUT : BIG_IN;
  return (
    <div className="celx-stage pointer-events-none fixed inset-0 grid place-items-center" role="status" aria-live="polite">
      <div className="celx-backdrop absolute inset-0" />
      <div className="relative flex flex-col items-center">
        <div className="relative h-[300px] w-[640px]">
          <span className="celx-glow absolute left-[320px] top-[168px] h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2 rounded-full" />
          <svg className="absolute inset-0 overflow-visible" width="640" height="300" viewBox="0 0 640 300" aria-hidden="true">
            <path className="celx-trail" d={path} pathLength={1} fill="none" stroke="var(--primary)" strokeWidth="4" strokeLinecap="round" strokeDasharray="0.008 0.016" />
          </svg>
          {Array.from({ length: TRAIL_DOTS }, (_, i) => (
            <span
              key={i}
              className="celx-hop absolute left-0 top-0 rounded-full bg-primary"
              style={{ offsetPath: `path('${path}')`, width: 14 - i * 1.6, height: 14 - i * 1.6, animationDelay: `${0.2 + (i + 1) * 0.07}s` }}
            />
          ))}
          <span className="celx-plane absolute left-0 top-0" style={{ offsetPath: `path('${path}')` }}>
            <PaperPlane size={84} />
          </span>
          <span className="absolute left-[320px] top-[168px] -translate-x-1/2 -translate-y-1/2">
            {Array.from({ length: RAYS }, (_, i) => (
              <span key={i} className="absolute left-1/2 top-1/2 h-0 w-0" style={{ transform: `rotate(${(i / RAYS) * 360}deg)` }}>
                <span className={`celx-ray absolute -left-[3px] w-[6px] rounded-full ${i % 2 ? 'h-7 bg-amber-400' : 'h-11 bg-primary'}`} />
              </span>
            ))}
            {[0, 1, 2].map((i) => (
              <span key={i} className="celx-ring absolute inset-0 rounded-full border-4 border-emerald-500" style={{ animationDelay: `${1.12 + i * 0.16}s` }} />
            ))}
            {BIG_CONFETTI.map((c, i) => (
              <span
                key={i}
                className={`celx-dot absolute left-1/2 top-1/2 ${c.shape}`}
                style={{
                  background: c.color,
                  animationDelay: `${1.12 + c.delay}s`,
                  ['--x' as string]: `${c.x}px`,
                  ['--y' as string]: `${c.y}px`,
                  ['--f' as string]: `${c.fall}px`,
                  ['--r' as string]: `${c.r}deg`,
                }}
              />
            ))}
            <span className="celx-check relative grid h-[120px] w-[120px] place-items-center rounded-full bg-emerald-500 text-white shadow-[0_7px_0_#047857,0_22px_44px_rgb(16_185_129/0.45),inset_0_3px_0_rgb(255_255_255/0.3)]">
              <Check size={64} strokeWidth={3.4} />
            </span>
          </span>
        </div>
        <div className="celx-text -mt-2 flex max-w-[680px] flex-col items-center px-6 text-center">
          <div className="text-[40px] font-extrabold leading-tight tracking-[-0.035em] text-fg">
            {item.direction === 'out' ? `Sent to ${item.who}` : `Received from ${item.who}`}
          </div>
          <div className="mt-3 max-w-full truncate rounded-full border border-line-strong bg-surface px-4 py-1.5 text-[17px] font-semibold text-muted shadow-[0_2px_0_var(--border-strong)]">
            {item.title}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Celebration() {
  const client = useClient();
  const [items, setItems] = useState<Item[]>([]);
  const seen = useRef(new Map<string, Transfer['status']>());
  const since = useRef(0);
  const large = useLargeScreen();
  const largeRef = useRef(large);
  useEffect(() => {
    largeRef.current = large;
  }, [large]);

  useEffect(() => {
    since.current = Date.now();
    return client.subscribe((state) => {
        const fresh: Item[] = [];
        for (const t of state.transfers) {
          const before = seen.current.get(t.id);
          seen.current.set(t.id, t.status);
          // Celebrate a transfer that finished while this page was open: one we saw moving, or one that
          // appeared already finished after the page opened (a short text from a saved device).
          const finishedNow = t.status === 'done' && (before ? before !== 'done' : t.createdAt >= since.current);
          if (finishedNow) fresh.push({ key: `${t.id}-${Date.now()}`, direction: t.direction, title: transferTitle(t), who: t.peerName });
        }
        if (!fresh.length) return;
        setItems((list) => [...list, ...fresh].slice(-2));
        const ms = largeRef.current ? SHOW_MS_LARGE : SHOW_MS;
        for (const f of fresh) setTimeout(() => setItems((list) => list.filter((x) => x.key !== f.key)), ms);
      });
  }, [client]);

  if (!items.length) return null;
  const newest = items[items.length - 1];
  if (large && newest) {
    // One stage at a time: the newest finished transfer takes it.
    const it = newest;
    return (
      <div className="pointer-events-none fixed inset-0 z-[60]" data-celebration>
        <CelebrationStage key={it.key} item={it} />
      </div>
    );
  }
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex flex-col items-center gap-3 px-4" data-celebration>
      {items.map((it) => (
        <CelebrationCard key={it.key} item={it} />
      ))}
    </div>
  );
}
