import { Download, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { formatBytes } from '../core/format';
import { useEngineState } from '../ui/client';
import { Button, IconButton } from '../ui/components';
import { getWaiting, isMedia, load, nextBatch, onWaiting, save, settle, type Waiting } from './save';

const count = (n: number, media: boolean) => (media ? `${n} ${n === 1 ? 'item' : 'photos and videos'}` : `${n} ${n === 1 ? 'file' : 'files'}`);

/**
 * iPhone and iPad: one bar at the bottom for everything that arrived, instead of one browser download per file. It
 * waits until nothing is coming in any more, so ten files mean one tap, not ten.
 */
export function SaveTray() {
  const waiting = useSyncExternalStore(onWaiting, getWaiting);
  const state = useEngineState();
  const receiving = !!state?.transfers.some((t) => t.direction === 'in' && (t.status === 'active' || t.status === 'paused'));
  const [ready, setReady] = useState<{ of: Waiting[]; list: { item: Waiting; file: File }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const show = waiting.length > 0 && !receiving;

  useEffect(() => {
    if (!show) return;
    let alive = true;
    const batch = nextBatch(waiting);
    void load(batch).then((list) => {
      if (!alive) return;
      const missing = batch.filter((w) => !list.some((l) => l.item === w));
      if (missing.length) settle(missing); // removed from the browser's storage meanwhile
      else setReady({ of: waiting, list });
    });
    return () => {
      alive = false;
    };
  }, [show, waiting]);

  if (!show) return null;
  const batch = nextBatch(waiting);
  const media = batch.every(isMedia);
  // Files loaded for an earlier list don't count: something arrived or was saved since.
  const files = ready?.of === waiting ? ready.list : null;
  const more = batch.length < waiting.length;
  return (
    <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+60px)] z-[55] flex justify-center px-3" data-save-tray>
      <div className="card3d w-full max-w-md p-4" role="status">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[17px] font-extrabold tracking-[-0.02em] text-fg">
              {waiting.length === 1 ? waiting[0]?.name : `${waiting.length} files received`}
            </div>
            <div className="mt-0.5 text-[14px] leading-snug text-muted">
              {formatBytes(waiting.reduce((a, w) => a + w.size, 0))}.{' '}
              {more ? (media && waiting.some((w) => !isMedia(w)) ? 'Photos and videos first, then the other files.' : `Saved in parts. This one is ${count(batch.length, media)}.`) : media ? 'Tap Save, then pick Save Images or Save to Files.' : 'Tap Save, then pick Save to Files.'}
            </div>
          </div>
          <IconButton label="Not now" className="!h-9 !w-9" onClick={() => settle(waiting)}>
            <X size={15} strokeWidth={2.2} />
          </IconButton>
        </div>
        <Button
          tone="violet"
          className="mt-3 w-full"
          disabled={!files || busy}
          onClick={() => {
            if (!files) return;
            setBusy(true);
            void save(files)
              .then((done) => done && settle(files.map((f) => f.item)))
              .finally(() => setBusy(false));
          }}
        >
          <Download size={17} strokeWidth={2.2} /> {busy ? 'Saving…' : batch.length === 1 ? 'Save' : `Save ${count(batch.length, media)}`}
        </Button>
      </div>
    </div>
  );
}
