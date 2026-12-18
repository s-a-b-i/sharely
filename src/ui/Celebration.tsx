import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Transfer } from '../core/types';
import { useClient } from './client';
import { transferTitle } from './Transfers';

/**
 * Completion animation: when a transfer finishes, a card rises at the bottom of the screen, a paper plane flies
 * along a curved trail and lands as a check with a ring and a small confetti burst. Plain CSS and SVG (the
 * keyframes are in theme.css). It never blocks clicks, and it is still for people who ask for less motion.
 */
interface Item {
  key: string;
  direction: 'in' | 'out';
  title: string;
  who: string;
}

const SHOW_MS = 3200;
// The flight path inside the 320 x 96 scene; both end at the centre (160, 52), where the check appears.
const PATH_OUT = 'M 14 86 C 70 6, 214 -4, 160 52';
const PATH_IN = 'M 306 10 C 250 -6, 96 18, 160 52';
const CONFETTI = ['#6c4cf5', '#10b981', '#f59e0b', '#f43f5e', '#3d8bff', '#a78bfa', '#34d399', '#fb7185'];

function PaperPlane() {
  // Two facets and a fold line give the plane its 3D look; the drop shadow lifts it off the card.
  return (
    <svg width="40" height="40" viewBox="0 0 48 48" aria-hidden="true" style={{ filter: 'drop-shadow(0 6px 6px rgb(76 50 200 / 0.35))' }}>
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

export function Celebration() {
  const client = useClient();
  const [items, setItems] = useState<Item[]>([]);
  const seen = useRef(new Map<string, Transfer['status']>());
  const since = useRef(0);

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
        for (const f of fresh) setTimeout(() => setItems((list) => list.filter((x) => x.key !== f.key)), SHOW_MS);
      });
  }, [client]);

  if (!items.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex flex-col items-center gap-3 px-4" data-celebration>
      {items.map((it) => (
        <CelebrationCard key={it.key} item={it} />
      ))}
    </div>
  );
}
