import { Activity, ArrowDown, ArrowUp, Download, ExternalLink, FileText, FolderOpen, Link2, RotateCcw, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { formatBytes, formatEta, formatSpeed, isUrl, timeAgo } from '../core/format';
import type { EngineState, Transfer } from '../core/types';
import { useClient } from './client';
import { CopyButton } from './bits';
import { Button, Hint, IconButton, Panel, ProgressBar, Status, TextButton } from './components';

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

function statusLine(t: Transfer): { text: string; tone: 'ok' | 'bad' | 'muted' } {
  const who = t.direction === 'in' ? `from ${t.peerName}` : `to ${t.peerName}`;
  switch (t.status) {
    case 'queued':
      return { text: `Waiting for ${t.peerName} to come online`, tone: 'muted' };
    case 'offered':
      return { text: t.direction === 'out' ? `Waiting for ${t.peerName} to accept` : 'Starting', tone: 'muted' };
    case 'requested':
      return { text: `${t.peerName} wants to send this`, tone: 'muted' };
    case 'active':
      return { text: `${t.direction === 'in' ? 'Receiving' : 'Sending'} ${who}`, tone: 'muted' };
    case 'paused':
      return { text: 'Paused until the connection is back', tone: 'muted' };
    case 'done':
      return { text: `${t.direction === 'in' ? 'Received' : 'Sent'} ${who} ${timeAgo(t.finishedAt ?? t.createdAt)}`, tone: 'muted' };
    case 'declined':
      return { text: t.error || 'Declined', tone: 'bad' };
    case 'cancelled':
      return { text: t.error || 'Cancelled', tone: 'bad' };
    case 'failed':
      return { text: t.error || 'Failed', tone: 'bad' };
  }
}

function KindIcon({ t }: { t: Transfer }) {
  const icon =
    t.kind === 'text' ? (
      isUrl(t.text ?? '') ? <Link2 size={17} strokeWidth={1.8} /> : <FileText size={17} strokeWidth={1.8} />
    ) : t.direction === 'in' ? (
      <ArrowDown size={17} strokeWidth={1.8} />
    ) : (
      <ArrowUp size={17} strokeWidth={1.8} />
    );
  return <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-alt text-muted">{icon}</span>;
}

// Activity table columns (wide screens): item, device, status, size, when, actions.
const COLS = 'md:grid md:grid-cols-[minmax(0,2.4fr)_minmax(0,1.3fr)_minmax(0,1.7fr)_88px_112px_124px] md:items-center md:gap-4';

function when(t: Transfer) {
  return timeAgo(t.finishedAt ?? t.createdAt);
}

function shortStatus(t: Transfer): { text: string; tone: 'ok' | 'bad' | 'muted' } {
  switch (t.status) {
    case 'done':
      return { text: t.direction === 'in' ? 'Received' : 'Sent', tone: 'ok' };
    case 'active':
      return { text: `${t.direction === 'in' ? 'Receiving' : 'Sending'} ${t.total ? Math.floor((t.done / t.total) * 100) : 0}%`, tone: 'muted' };
    case 'queued':
      return { text: 'Waiting for the device', tone: 'muted' };
    case 'offered':
      return { text: t.direction === 'out' ? 'Waiting to be accepted' : 'Starting', tone: 'muted' };
    case 'paused':
      return { text: 'Paused', tone: 'muted' };
    case 'requested':
      return { text: 'Asks to send', tone: 'muted' };
    default:
      return statusLine(t);
  }
}

/** One transfer as a row of the activity table. */
function ActivityRow({ t }: { t: Transfer }) {
  const client = useClient();
  const [open, setOpen] = useState(false);
  const active = isActive(t);
  const n = count(t);
  const failed = t.status === 'failed' || t.status === 'cancelled' || t.status === 'declined';
  const st = shortStatus(t);
  const link = t.kind === 'text' && isUrl(t.text ?? '');
  return (
    <li className="py-4 first:pt-0 last:pb-0 md:py-3.5">
      <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${COLS}`}>
        {/* Item */}
        <div className="flex min-w-0 flex-1 basis-full items-center gap-3 md:basis-auto">
          <KindIcon t={t} />
          <div className="min-w-0">
            <div className="truncate text-base font-bold text-fg" title={transferTitle(t)}>
              {transferTitle(t)}
            </div>
            <div className="truncate text-[13.5px] text-muted">{t.kind === 'text' ? (link ? 'Link' : 'Text') : n > 1 ? `${n} files` : t.files[0]?.mime || 'File'}</div>
          </div>
        </div>
        {/* Device */}
        <div className="min-w-0 text-[15px] text-fg md:truncate">
          <span className="text-muted md:hidden">{t.direction === 'in' ? 'From ' : 'To '}</span>
          <span className="hidden text-muted md:inline">{t.direction === 'in' ? 'From ' : 'To '}</span>
          <span className="font-semibold">{t.peerName}</span>
        </div>
        {/* Status */}
        <div className="min-w-0 md:block">
          <Status tone={failed ? 'bad' : st.tone} dot>
            <span className="truncate">{failed ? t.error || st.text : st.text}</span>
          </Status>
          {(t.status === 'active' || t.status === 'paused') && t.kind === 'files' && (
            <div className="mt-1.5 w-40 md:w-full">
              <ProgressBar value={t.total ? t.done / t.total : 0} tone={t.status === 'paused' ? 'muted' : 'violet'} />
              {t.status === 'active' && t.speed > 0 && <div className="mt-1 text-xs text-muted">{formatSpeed(t.speed)}, {formatEta(t.total - t.done, t.speed) || 'almost done'}</div>}
            </div>
          )}
          {(t.status === 'offered' || t.status === 'queued') && <ProgressBar className="mt-1.5 w-40 md:w-full" value={-1} tone="muted" />}
        </div>
        {/* Size */}
        <div className="text-[15px] tabular-nums text-muted">{t.kind === 'files' ? formatBytes(t.total) : ''}</div>
        {/* When */}
        <div className="text-[15px] text-muted">{when(t)}</div>
        {/* Actions */}
        <div className="ml-auto flex items-center justify-end gap-2 md:ml-0">
          {t.kind === 'files' && n > 1 && (
            <TextButton onClick={() => setOpen((o) => !o)}>{open ? 'Hide' : 'Files'}</TextButton>
          )}
          {t.kind === 'text' && t.status === 'done' && (
            <>
              <CopyButton text={t.text ?? ''} />
              {link && (
                <IconButton label="Open link" onClick={() => window.open(t.text, '_blank', 'noopener')}>
                  <ExternalLink size={16} strokeWidth={2} />
                </IconButton>
              )}
            </>
          )}
          {t.kind === 'files' && t.direction === 'in' && t.status === 'done' &&
            (client.kind === 'extension' ? (
              <IconButton label="Show in folder" onClick={() => client.openFile(t, 0, true)}>
                <FolderOpen size={16} strokeWidth={2} />
              </IconButton>
            ) : (
              <IconButton label={n > 1 ? 'Save all' : 'Save'} tone="violet" onClick={() => t.files.forEach((_, i) => client.openFile(t, i, false))}>
                <Download size={16} strokeWidth={2} />
              </IconButton>
            ))}
          {active && (
            <IconButton label="Cancel" onClick={() => void client.call('cancel', t.id)}>
              <X size={16} strokeWidth={2} />
            </IconButton>
          )}
          {!active && t.direction === 'out' && failed && (
            <IconButton label="Try again" onClick={() => void client.call('retry', t.id)}>
              <RotateCcw size={16} strokeWidth={2} />
            </IconButton>
          )}
          {!active && (
            <button
              type="button"
              aria-label="Remove from list"
              title="Remove from list"
              className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-alt hover:text-fg"
              onClick={() => void client.call('removeTransfer', t.id)}
            >
              <Trash2 size={16} strokeWidth={1.8} />
            </button>
          )}
        </div>
      </div>
      {t.kind === 'text' && t.status === 'done' && !link && (t.text ?? '').length > 80 && (
        <p className="mt-3 line-clamp-4 whitespace-pre-wrap break-words rounded-lg bg-alt p-3 text-[15px] text-fg md:ml-14">{t.text}</p>
      )}
      {open && (
        <ul className="mt-3 max-h-56 divide-y divide-line overflow-auto rounded-xl border border-line px-4 md:ml-14">
          {t.files.map((f, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2.5 text-[15px]">
              <span className="min-w-0 truncate text-fg">
                {f.dir ? `${f.dir}/` : ''}
                {f.name}
              </span>
              <span className="flex shrink-0 items-center gap-3 tabular-nums text-muted">
                {formatBytes(f.size)}
                {t.direction === 'in' && t.status === 'done' && client.kind === 'web' && (
                  <TextButton onClick={() => client.openFile(t, i, false)}>Save</TextButton>
                )}
              </span>
            </li>
          ))}
          {n > t.files.length && <li className="py-2.5 text-sm text-muted">and {n - t.files.length} more</li>}
        </ul>
      )}
    </li>
  );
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

export function TransferList({ state, limit = 24 }: { state: EngineState; limit?: number }) {
  const client = useClient();
  // Outgoing files still moving are shown in the Send panel instead.
  const list = state.transfers.filter((t) => t.status !== 'requested' && !(t.direction === 'out' && t.kind === 'files' && isActive(t)));
  const shown = list.slice(0, limit);
  const finished = list.filter((t) => !isActive(t)).length;
  return (
    <Panel icon={<Activity size={22} strokeWidth={2} />} title="Activity" subtitle="Files, links and text you send or receive" action={finished > 0 ? <TextButton className="text-muted" onClick={() => void client.call('clearHistory')}>Clear finished</TextButton> : undefined}>
      {shown.length ? (
        <>
          <div className={`mb-1 hidden border-b border-line pb-3 text-[13.5px] font-semibold text-muted ${COLS}`} aria-hidden="true">
            <div className="pl-14">Item</div>
            <div>Device</div>
            <div>Status</div>
            <div>Size</div>
            <div>When</div>
            <div className="text-right">Actions</div>
          </div>
          <ul className="divide-y divide-line">
            {shown.map((t) => (
              <ActivityRow key={t.id} t={t} />
            ))}
          </ul>
        </>
      ) : (
        <Hint>Nothing yet. What you send or receive appears here.</Hint>
      )}
      {list.length > limit && <Hint className="mt-3 text-xs">{list.length - limit} older items are not shown.</Hint>}
    </Panel>
  );
}
