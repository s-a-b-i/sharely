import { ArrowDown, ArrowUp, Download, ExternalLink, FolderOpen, RotateCcw, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { formatBytes, formatSpeed, isUrl, timeAgo } from '../core/format';
import type { EngineState, Transfer } from '../core/types';
import { useClient, useEngineState } from './client';
import { useDialog } from './Dialog';
import { CopyButton } from './bits';
import { Button, FOCUS, Hint, IconButton, Panel, ProgressBar, TextButton } from './components';

const ACTIVE = new Set(['queued', 'offered', 'active', 'paused']);
export const isActive = (t: Transfer) => ACTIVE.has(t.status);
const count = (t: Transfer) => t.fileCount ?? t.files.length;

export function transferTitle(t: Transfer) {
  if (t.kind === 'text') return isUrl(t.text ?? '') ? (t.text ?? 'Link') : (t.text ?? '').split('\n')[0]?.slice(0, 80) || 'Text';
  const n = count(t);
  const first = t.files[0];
  if (n === 1 && first) return first.name;
  const folder = first?.dir.split('/')[0];
  const sameFolder = folder && t.files.every((f) => f.dir.split('/')[0] === folder);
  return sameFolder ? `${folder} (${n} files)` : `${n} files`;
}

/** Things another device wants to send: shown first, with Accept and Decline. */
export function Requests({ state }: { state: EngineState }) {
  const client = useClient();
  const list = state.transfers.filter((t) => t.status === 'requested');
  if (!list.length) return null;
  return (
    <>
      {list.map((t) => {
        const known = state.devices.find((d) => d.code === t.peer)?.paired;
        const what = t.kind === 'text' ? (isUrl(t.text ?? '') ? 'a link' : 'some text') : count(t) === 1 ? (t.files[0]?.name ?? 'a file') : `${count(t)} files`;
        return (
          <Panel key={t.id} tone="attention" className="!p-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-fg">
                  {t.peerName} wants to send you {what}
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  {t.kind === 'files' ? formatBytes(t.total) : 'You see it after you accept.'}
                  {!known && ' This device is not in your list.'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <TextButton className="text-muted" onClick={() => void client.call('respond', t.id, false, false)}>
                  Decline
                </TextButton>
                {!known && <Button onClick={() => void client.call('respond', t.id, true, true)}>Accept and add device</Button>}
                <Button tone="violet" onClick={() => void client.call('respond', t.id, true, false)}>
                  Accept
                </Button>
              </div>
            </div>
          </Panel>
        );
      })}
    </>
  );
}

/** Which way it went: green and down for what arrived, violet and up for what was sent. */
function Way({ t, small = false }: { t: Transfer; small?: boolean }) {
  const into = t.direction === 'in';
  const Icon = into ? ArrowDown : ArrowUp;
  return (
    <span className={`grid shrink-0 place-items-center rounded-full text-white ${small ? 'h-7 w-7' : 'h-11 w-11'} ${into ? 'bg-emerald-600' : 'bg-[#6c4cf5]'}`}>
      <Icon size={small ? 15 : 21} strokeWidth={2.6} aria-hidden="true" />
    </span>
  );
}

/** How many files of an opened stack are drawn. */
const FANNED = 60;

/** One transfer as a raised card. Several files at once are one stack of cards that opens. */
export function MiniTransfer({ t, removable = false }: { t: Transfer; removable?: boolean }) {
  const client = useClient();
  const [open, setOpen] = useState(false);
  const active = isActive(t);
  const link = t.kind === 'text' && isUrl(t.text ?? '');
  const n = count(t);
  const many = t.kind === 'files' && n > 1;
  const into = t.direction === 'in';
  const got = into && t.status === 'done';
  const failed = t.status === 'failed' || t.status === 'cancelled' || t.status === 'declined';
  const line =
    t.status === 'active'
      ? `${formatBytes(t.done)} of ${formatBytes(t.total)}${t.speed > 0 ? `, ${formatSpeed(t.speed)}` : ''}`
      : t.status === 'queued'
        ? `Waiting for ${t.peerName}`
        : t.status === 'offered'
          ? `Waiting for ${t.peerName} to accept`
          : t.status === 'paused'
            ? 'Paused until the connection is back'
            : t.status === 'done'
              ? `${timeAgo(t.finishedAt ?? t.createdAt)}${t.kind === 'files' ? `, ${formatBytes(t.total)}` : ''}`
              : t.error || 'Not sent';
  const head = (
    <>
      <span className="block truncate text-[15px] font-bold text-fg" title={transferTitle(t)}>
        {transferTitle(t)}
      </span>
      <span className={`block truncate text-[13.5px] font-semibold ${into ? 'text-emerald-700 dark:text-emerald-400' : 'text-primary'}`}>
        {into ? (t.status === 'done' ? 'Received from' : 'From') : t.status === 'done' ? 'Sent to' : 'To'} {t.peerName}
      </span>
      <span className={`block truncate text-[13px] ${failed ? 'text-red-600 dark:text-red-400' : 'text-muted'}`}>{line}</span>
    </>
  );
  return (
    <li data-way={t.direction}>
      <div className="card3d relative z-[1] p-3">
        <div className="flex items-center gap-3">
          <Way t={t} />
          {many ? (
            <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`min-w-0 flex-1 rounded-lg text-left ${FOCUS}`}>
              {head}
            </button>
          ) : (
            <div className="min-w-0 flex-1">{head}</div>
          )}
          <div className="flex shrink-0 items-center gap-1.5">
            {active && (
              <IconButton label="Cancel" onClick={() => void client.call('cancel', t.id)}>
                <X size={15} strokeWidth={2} />
              </IconButton>
            )}
            {t.kind === 'files' && got &&
              (client.kind === 'extension' ? (
                <IconButton label="Show in folder" onClick={() => client.openFile(t, 0, true)}>
                  <FolderOpen size={15} strokeWidth={2} />
                </IconButton>
              ) : (
                <IconButton label={many ? 'Save all' : 'Save'} tone="violet" onClick={() => client.saveAll?.(t)}>
                  <Download size={15} strokeWidth={2} />
                </IconButton>
              ))}
            {t.kind === 'text' && t.status === 'done' && (
              <>
                <CopyButton text={t.text ?? ''} />
                {link && (
                  <IconButton label="Open link" onClick={() => window.open(t.text, '_blank', 'noopener')}>
                    <ExternalLink size={15} strokeWidth={2} />
                  </IconButton>
                )}
              </>
            )}
            {!into && failed && (
              <IconButton label="Try again" onClick={() => void client.call('retry', t.id)}>
                <RotateCcw size={15} strokeWidth={2} />
              </IconButton>
            )}
            {removable && !active && (
              <button
                type="button"
                aria-label="Remove from list"
                title="Remove from list"
                className={`grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-alt hover:text-fg ${FOCUS}`}
                onClick={() => void client.call('removeTransfer', t.id)}
              >
                <Trash2 size={16} strokeWidth={1.8} />
              </button>
            )}
          </div>
        </div>
        {(t.status === 'active' || t.status === 'paused') && t.kind === 'files' && (
          <ProgressBar className="mt-3" value={t.total ? t.done / t.total : 0} tone={t.status === 'paused' ? 'muted' : 'violet'} />
        )}
        {(t.status === 'queued' || t.status === 'offered') && <ProgressBar className="mt-3" value={-1} tone="muted" />}
      </div>
      {many && !open && (
        // The cards underneath.
        <button type="button" tabIndex={-1} aria-hidden="true" className="stack-edges" onClick={() => setOpen(true)}>
          <span />
          <span />
        </button>
      )}
      {many && open && (
        <ul className="fan mt-3 space-y-2.5 pl-4">
          {t.files.slice(0, FANNED).map((f, i) => (
            <li key={i} className="card3d flex items-center gap-2.5 p-2" style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }}>
              <Way t={t} small />
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-fg" title={f.dir ? `${f.dir}/${f.name}` : f.name}>
                {f.name}
              </span>
              <span className="shrink-0 text-[13px] tabular-nums text-muted">{formatBytes(f.size)}</span>
              {got && client.kind === 'web' && (
                <IconButton label={`Save ${f.name}`} onClick={() => client.openFile(t, i, false)}>
                  <Download size={15} strokeWidth={2} />
                </IconButton>
              )}
            </li>
          ))}
          {n > Math.min(t.files.length, FANNED) && <li className="pl-2 text-[13px] text-muted">and {n - Math.min(t.files.length, FANNED)} more files</li>}
        </ul>
      )}
    </li>
  );
}

/** Empties the list, after asking. Transfers that are still running stay. */
function useClearAll() {
  const client = useClient();
  const dialog = useDialog();
  return () =>
    void dialog
      .confirm({
        title: 'Clear all?',
        message:
          client.kind === 'web'
            ? 'This empties the list and frees the space. Received files you have not saved yet are deleted from this browser.'
            : 'This empties the list. Files in your Downloads folder stay where they are.',
        confirmLabel: 'Clear all',
        danger: true,
      })
      .then((yes) => {
        if (yes) void client.call('clearHistory');
      });
}

/** Everything, as cards (shown in the pop-up behind "View all"). Live: it reads the state itself. */
export function ActivityList() {
  const clearAll = useClearAll();
  const state = useEngineState();
  if (!state) return null;
  const list = state.transfers.filter((t) => t.status !== 'requested');
  if (!list.length) return <Hint>What you send or receive appears here.</Hint>;
  return (
    <div className="px-1 pb-2">
      {list.some((t) => !isActive(t)) && (
        <div className="mb-3 flex justify-end">
          <TextButton className="text-muted" onClick={clearAll}>
            Clear all
          </TextButton>
        </div>
      )}
      <ul className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        {list.slice(0, 200).map((t) => (
          <MiniTransfer key={t.id} t={t} removable />
        ))}
      </ul>
    </div>
  );
}

/** Today's numbers, counted from the history. */
function Today({ transfers }: { transfers: Transfer[] }) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const today = transfers.filter((t) => t.status === 'done' && (t.finishedAt ?? t.createdAt) >= start.getTime());
  const files = (dir: 'in' | 'out') => today.filter((t) => t.direction === dir).reduce((a, t) => a + (t.kind === 'files' ? count(t) : 1), 0);
  const bytes = today.reduce((a, t) => a + t.total, 0);
  if (!today.length) return null;
  return (
    <p className="mt-5 border-t border-line pt-4 text-[14px] text-muted">
      Today: {files('out')} sent, {files('in')} received, {formatBytes(bytes)}
    </p>
  );
}

/** How many transfers Recent shows on a phone before the rest goes behind "View all". */
const STACK = 3;

/**
 * Third column: what arrived and went lately; "View all" opens the full list. On a wide screen the column scrolls
 * inside. On a phone a long list would push everything else away, so it shows the newest few and a button for the rest.
 */
export function RecentPanel({ state, className = '', scroll = false }: { state: EngineState; className?: string; scroll?: boolean }) {
  const dialog = useDialog();
  const clearAll = useClearAll();
  const finished = state.transfers.some((t) => !isActive(t) && t.status !== 'requested');
  // Outgoing files still moving are shown in the Send panel instead.
  const list = state.transfers.filter((t) => t.status !== 'requested' && !(t.direction === 'out' && t.kind === 'files' && isActive(t)));
  const stacked = !scroll && list.length > STACK;
  // Transfers that are running always stay visible, then the newest.
  const shown = stacked ? [...list.filter(isActive), ...list.filter((t) => !isActive(t))].slice(0, STACK) : list.slice(0, 40);
  const viewAll = () => void dialog.show({ title: 'Activity', message: 'Everything sent and received on this device.', body: <ActivityList />, wide: true });
  return (
    <Panel
      title="Recent"
      subtitle="Sent and received"
      className={className}
      scroll={scroll}
      action={
        state.transfers.length > 0 ? (
          <div className="flex shrink-0 items-center gap-4">
            {finished && (
              <TextButton className="text-muted" onClick={clearAll}>
                Clear all
              </TextButton>
            )}
            {!stacked && <TextButton onClick={viewAll}>View all</TextButton>}
          </div>
        ) : undefined
      }
    >
      {list.length ? (
        <>
          <ul className="space-y-3.5">
            {shown.map((t) => (
              <MiniTransfer key={t.id} t={t} />
            ))}
          </ul>
          {stacked && (
            <div data-stack>
              <Button className="mt-4 w-full" onClick={viewAll}>
                View all {list.length}
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="grid place-items-center py-10 text-center">
          <div className="text-[15px] font-semibold text-fg">Nothing sent or received yet</div>
          <Hint className="mt-1 max-w-[16rem]">It shows up here when you do.</Hint>
        </div>
      )}
      <div className="mt-auto pb-1">
        <Today transfers={state.transfers} />
      </div>
    </Panel>
  );
}
