import { ArrowDown, ArrowUp, Check, X } from 'lucide-react';
import { useState } from 'react';
import { formatBytes, formatEta, formatSpeed, timeAgo } from '../core/format';
import type { EngineState, Transfer } from '../core/types';
import { useClient, useEngineState } from './client';
import { Button, FOCUS, Hint, IconButton, ProgressBar, TextButton } from './components';
import { useDialog } from './Dialog';
import { count, isActive, MiniTransfer, transferTitle, useClearAll, Way } from './Transfers';

/** How many files of a running transfer are listed one by one. */
const LISTED = 4;

/** A transfer that is running or waiting: how far it is, how fast, and what happens to each file. `brief`: on the pile. */
function Moving({ t, brief = false }: { t: Transfer; brief?: boolean }) {
  const client = useClient();
  const into = t.direction === 'in';
  const running = t.status === 'active';
  const n = count(t);
  const pct = t.total ? Math.floor((t.done / t.total) * 100) : 0;
  const ready = t.files.filter((f) => f.size > 0 && f.done >= f.size).length;
  // The file being worked on first, then the next ones; finished files only fill what is left.
  const open = t.files.filter((f) => f.done < f.size);
  const listed = [...open, ...t.files.filter((f) => f.done >= f.size)].slice(0, LISTED);
  const eta = formatEta(t.total - t.done, t.speed);
  const line = running
    ? [`${formatBytes(t.done)} of ${formatBytes(t.total)}`, t.speed > 0 && formatSpeed(t.speed), t.speed > 0 && eta].filter(Boolean).join(', ')
    : t.status === 'paused'
      ? 'Paused until the connection is back'
      : t.status === 'offered'
        ? `Waiting for ${t.peerName} to accept`
        : `Waiting for ${t.peerName}`;
  return (
    <div className={`card3d relative ${brief ? 'p-4' : 'p-5 sm:p-6'}`} data-moving={t.direction}>
      <div className="flex items-center gap-3">
        <Way t={t} />
        <div className="min-w-0 flex-1">
          <div className={`truncate text-[14px] font-semibold ${into ? 'text-emerald-700' : 'text-primary'}`}>
            {into ? 'Receiving from' : 'Sending to'} {t.peerName}
          </div>
          <div className="truncate text-[1.05rem] font-bold tracking-[-0.02em] text-fg" title={transferTitle(t)}>
            {transferTitle(t)}
          </div>
        </div>
        {running && <div className="text-[1.35rem] font-bold leading-none tabular-nums tracking-[-0.03em] text-fg">{pct}%</div>}
        <IconButton label="Cancel" onClick={() => void client.call('cancel', t.id)}>
          <X size={16} strokeWidth={2.2} />
        </IconButton>
      </div>
      <ProgressBar className={`!h-2.5 ${brief ? 'mt-3.5' : 'mt-5'}`} value={running || t.status === 'paused' ? (t.total ? t.done / t.total : 0) : -1} tone={running ? (into ? 'ok' : 'violet') : 'muted'} />
      <div className="mt-2.5 flex flex-wrap justify-between gap-x-4 text-[13.5px] text-muted">
        <span>{line}</span>
        {n > 1 && running && (
          <span className={brief ? 'hidden sm:inline' : ''}>
            {ready} of {n} files done
          </span>
        )}
      </div>
      {n > 1 && !brief && (
        <ul className="mt-4 space-y-2.5 border-t border-line pt-4 text-[14px]">
          {listed.map((f, i) => (
            <li key={`${f.dir}/${f.name}${i}`} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate font-medium text-fg">{f.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 tabular-nums text-muted">
                {f.done >= f.size ? (
                  <>
                    <Check size={15} strokeWidth={2.6} className="text-emerald-600" /> Done
                  </>
                ) : f.done > 0 ? (
                  `${Math.floor((f.done / f.size) * 100)}% of ${formatBytes(f.size)}`
                ) : (
                  `Up next, ${formatBytes(f.size)}`
                )}
              </span>
            </li>
          ))}
          {n > listed.length && <li className="text-muted">and {n - listed.length} more</li>}
        </ul>
      )}
    </div>
  );
}

type Which = 'all' | 'in' | 'out';

/** Running transfers first, then the newest. */
function listOf(state: EngineState, which: Which) {
  const known = state.transfers.filter((t) => t.status !== 'requested' && (which === 'all' || t.direction === which));
  return [...known.filter(isActive), ...known.filter((t) => !isActive(t))];
}

/** All, received or sent, with how many there are. */
function Tabs({ state, which, onPick }: { state: EngineState; which: Which; onPick: (w: Which) => void }) {
  return (
    <div className="flex gap-1.5" role="tablist" aria-label="Files">
      {(['all', 'in', 'out'] as const).map((w) => (
        <button
          key={w}
          type="button"
          role="tab"
          aria-selected={which === w}
          onClick={() => onPick(w)}
          className={`flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-semibold transition-colors ${FOCUS} ${which === w ? 'bg-fg text-white shadow-[0_3px_0_#3d3a4c]' : 'bg-surface text-muted shadow-[inset_0_0_0_1px_#e4e1ee,0_3px_0_#dcd8e8] hover:text-fg'}`}
        >
          {w === 'in' && <ArrowDown size={14} strokeWidth={2.8} />}
          {w === 'out' && <ArrowUp size={14} strokeWidth={2.8} />}
          {w === 'all' ? 'All' : w === 'in' ? 'Received' : 'Sent'}
          <span className="tabular-nums opacity-65">{listOf(state, w).length}</span>
        </button>
      ))}
    </div>
  );
}

/** Everything, as cards that come out of the pile (the pop-up behind "View all"). Live: it reads the state itself. */
function AllFiles({ from }: { from: Which }) {
  const clearAll = useClearAll();
  const state = useEngineState();
  const [which, setWhich] = useState<Which>(from);
  if (!state) return null;
  const list = listOf(state, which);
  return (
    <div className="px-1 pb-3">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs state={state} which={which} onPick={setWhich} />
        {state.transfers.some((t) => !isActive(t)) && (
          <TextButton className="!text-muted" onClick={clearAll}>
            Clear all
          </TextButton>
        )}
      </div>
      {list.length ? (
        <ul key={which} className="fan grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
          {list.slice(0, 200).map((t, i) => (
            <li key={t.id} className={isActive(t) ? 'lg:col-span-2' : ''} style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
              {isActive(t) ? (
                <Moving t={t} />
              ) : (
                <ul>
                  <MiniTransfer t={t} removable />
                </ul>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Hint>Nothing here yet.</Hint>
      )}
    </div>
  );
}

/** On phones: the newest transfer in one row, which opens all of them. */
function OneRow({ t, count, onOpen }: { t: Transfer; count: number; onOpen: () => void }) {
  const part = t.total ? Math.floor((t.done / t.total) * 100) : 0;
  return (
    <button type="button" data-files-row onClick={onOpen} className={`card3d card3d-tap relative flex w-full items-center gap-3 overflow-hidden px-3.5 py-2.5 text-left sm:hidden ${FOCUS}`}>
      <Way t={t} tiny />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-fg">{transferTitle(t)}</span>
        <span className="block truncate text-[12.5px] text-muted">
          {t.status === 'active' ? `${t.direction === 'in' ? 'Receiving from' : 'Sending to'} ${t.peerName}, ${part}%` : isActive(t) ? `Waiting for ${t.peerName}` : `${t.direction === 'in' ? 'From' : 'To'} ${t.peerName}, ${t.status === 'done' ? timeAgo(t.finishedAt ?? t.createdAt) : 'not sent'}`}
        </span>
      </span>
      <span className="shrink-0 text-[13.5px] font-semibold text-primary">{count > 1 ? `All ${count}` : 'Open'}</span>
      {t.status === 'active' && <span className="absolute inset-x-0 bottom-[5px] h-[3px] origin-left bg-primary transition-transform duration-500" style={{ transform: `scaleX(${part / 100})` }} />}
    </button>
  );
}

/** How many cards the pile shows. */
const PILE = 5;

/**
 * The latest transfers as one pile: what is running or newest lies on top, the next ones look out below it with their
 * name. "View all" opens the pile.
 */
export function Activity({ state }: { state: EngineState }) {
  const dialog = useDialog();
  const [which, setWhich] = useState<Which>('all');
  const list = listOf(state, which);
  const [top, ...under] = list.slice(0, PILE);
  const viewAll = () => void dialog.show({ title: 'Your files', body: <AllFiles from={which} />, wide: true });
  return (
    <section aria-label="Your files" className="files">
      {top && <OneRow t={top} count={list.length} onOpen={viewAll} />}
      <div className={top ? 'max-sm:hidden' : ''}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[1.1rem] font-bold tracking-[-0.02em] text-fg sm:hidden">Your files</h2>
        <div className="hidden sm:block">
          <Tabs state={state} which={which} onPick={setWhich} />
        </div>
        {top && (
          <Button className="!h-9 !px-4" onClick={viewAll} data-view-all>
            View all<span className="tabular-nums text-muted sm:hidden">{list.length}</span>
          </Button>
        )}
      </div>
      {top ? (
          <ul data-pile>
            {isActive(top) ? (
              <li className="relative z-10">
                <Moving t={top} brief />
              </li>
            ) : (
              <li className="relative z-10">
                <ul>
                  <MiniTransfer t={top} onOpen={viewAll} />
                </ul>
              </li>
            )}
            {under.map((t, i) => (
              <li key={t.id} className="pile-under relative" style={{ zIndex: 9 - i, margin: `-26px ${(i + 1) * 7}px 0` }}>
                <button type="button" onClick={viewAll} className={`card3d flex w-full items-center gap-2.5 px-4 pb-2.5 pt-[37px] text-left ${FOCUS}`}>
                  <Way t={t} tiny />
                  <span className="min-w-0 flex-1 truncate text-[13.5px] text-muted">
                    <span className="font-semibold text-fg">{transferTitle(t)}</span> {t.direction === 'in' ? 'from' : 'to'} {t.peerName}
                  </span>
                  <span className="shrink-0 text-[12.5px] tabular-nums text-muted">
                    {t.status === 'active' ? `${t.total ? Math.floor((t.done / t.total) * 100) : 0}%` : isActive(t) ? 'Waiting' : t.status === 'done' ? timeAgo(t.finishedAt ?? t.createdAt) : 'Not sent'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
      ) : (
        <div className="rounded-[24px] border border-dashed border-line-strong px-5 py-8 text-center">
          <Hint>{which === 'out' ? 'Files you send show up here.' : which === 'in' ? 'Files you receive show up here.' : 'Files you send and receive show up here.'}</Hint>
        </div>
      )}
      </div>
    </section>
  );
}
