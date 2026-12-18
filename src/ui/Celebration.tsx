import { useEffect, useRef, useState } from 'react';
import { platformName } from '../core/format';
import type { Transfer } from '../core/types';
import { useLargeScreen } from './bits';
import { useClient } from './client';
import { CARD, Stage, ThreadScene } from './Thread';
import { transferTitle } from './Transfers';

/**
 * A transfer finished: the thread carries a sheet of paper from one device to the other (Thread.tsx). A card near the
 * top on a phone or in the popup, the whole screen on a large one. Never blocks clicks.
 */
interface Item {
  key: string;
  direction: 'in' | 'out';
  title: string;
  who: string;
  platform: string;
}

const SHOW_MS = 3950;

export function Celebration() {
  const client = useClient();
  const [items, setItems] = useState<Item[]>([]);
  const seen = useRef(new Map<string, Transfer['status']>());
  const since = useRef(0);
  const large = useLargeScreen();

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
          if (finishedNow) fresh.push({ key: `${t.id}-${Date.now()}`, direction: t.direction, title: transferTitle(t), who: t.peerName, platform: state.devices.find((d) => d.code === t.peer)?.platform ?? '' });
        }
        if (!fresh.length) return;
        setItems((list) => [...list, ...fresh].slice(-2));
        for (const f of fresh) setTimeout(() => setItems((list) => list.filter((x) => x.key !== f.key)), SHOW_MS);
      });
  }, [client]);

  const it = items[items.length - 1];
  if (!it) return null;
  // One at a time: the newest finished transfer takes it.
  const sent = it.direction === 'out';
  const scene = { me: platformName(), other: it.platform, lead: 'file' as const, back: !sent };
  return (
    <div className="pointer-events-none fixed inset-0 z-[60]" data-celebration>
      {large ? (
        <Stage key={it.key} large title={sent ? 'Sent' : 'Received'} name={`${sent ? 'To' : 'From'} ${it.who}`} detail={it.title} {...scene} />
      ) : (
        <div className="absolute inset-x-0 top-20 flex justify-center px-4">
          <div key={it.key} className="cel-card card3d w-full max-w-[360px] overflow-hidden px-5 pb-4 pt-12 text-center" role="status" aria-live="polite">
            <ThreadScene look={CARD} {...scene} />
            <div className="stage-text !mt-9">
              <div className="text-[17px] font-extrabold tracking-[-0.02em] text-fg">{sent ? `Sent to ${it.who}` : `Received from ${it.who}`}</div>
              <div className="mt-0.5 truncate text-[14px] text-muted">{it.title}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
