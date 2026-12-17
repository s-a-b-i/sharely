import { ArrowDown, ArrowUp, Download, ExternalLink, FileText, FolderOpen, Link2, RotateCcw, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { formatBytes, formatEta, formatSpeed, isUrl, timeAgo } from '../core/format';
import type { EngineState, Transfer } from '../core/types';
import { CopyButton } from './bits';
import { useClient } from './client';
import { Button, Hint, IconButton, Panel, ProgressBar, Section, Status, TextButton } from './components';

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

/** One plain sentence about where the transfer stands. */
function statusLine(t: Transfer): { text: string; tone: 'ok' | 'bad' | 'muted' } {
  const to = t.direction === 'in' ? `from ${t.peerName}` : `to ${t.peerName}`;
  switch (t.status) {
    case 'queued':
      return { text: `Waiting for ${t.peerName} to come online`, tone: 'muted' };
    case 'offered':
      return { text: t.direction === 'out' ? `Waiting for ${t.peerName} to accept` : 'Starting', tone: 'muted' };
    case 'requested':
      return { text: `${t.peerName} wants to send this`, tone: 'muted' };
    case 'active':
      return { text: `${t.direction === 'in' ? 'Receiving' : 'Sending'} ${to}, ${formatBytes(t.done)} of ${formatBytes(t.total)}`, tone: 'muted' };
    case 'paused':
      return { text: 'Paused until the connection is back', tone: 'muted' };
    case 'done':
      return { text: `${t.direction === 'in' ? 'Received' : 'Sent'} ${to} ${timeAgo(t.finishedAt ?? t.createdAt)}`, tone: 'muted' };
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
  return <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-600">{icon}</span>;
}

export function TransferRow({ t, compact = false }: { t: Transfer; compact?: boolean }) {
  const client = useClient();
  const [open, setOpen] = useState(false);
  const active = isActive(t);
  const n = count(t);
  const failed = t.status === 'failed' || t.status === 'cancelled' || t.status === 'declined';
  const line = statusLine(t);
  const link = t.kind === 'text' && isUrl(t.text ?? '');
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <KindIcon t={t} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-gray-900" title={transferTitle(t)}>
            {transferTitle(t)}
          </div>
          <div className="truncate">
            <Status tone={line.tone}>{line.text}</Status>
          </div>
        </div>
        {t.kind === 'files' && !active && !compact && <span className="hidden shrink-0 text-xs text-gray-500 sm:block">{formatBytes(t.total)}</span>}
        <div className="flex shrink-0 items-center gap-2">
          {t.kind === 'text' && t.status === 'done' && (
            <>
              <CopyButton text={t.text ?? ''} />
              {link && (
                <IconButton label="Open link" className="h-9 w-9" onClick={() => window.open(t.text, '_blank', 'noopener')}>
                  <ExternalLink size={15} strokeWidth={2} />
                </IconButton>
              )}
            </>
          )}
          {t.kind === 'files' && t.direction === 'in' && t.status === 'done' &&
            (client.kind === 'extension' ? (
              <IconButton label="Show in folder" className="h-9 w-9" onClick={() => client.openFile(t, 0, true)}>
                <FolderOpen size={15} strokeWidth={2} />
              </IconButton>
            ) : (
              <Button tone="violet" onClick={() => t.files.forEach((_, i) => client.openFile(t, i, false))}>
                <Download size={15} strokeWidth={2} /> {n > 1 ? 'Save all' : 'Save'}
              </Button>
            ))}
          {active && (
            <IconButton label="Cancel" className="h-9 w-9" onClick={() => void client.call('cancel', t.id)}>
              <X size={16} strokeWidth={2} />
            </IconButton>
          )}
          {!active && t.direction === 'out' && failed && (
            <IconButton label="Try again" className="h-9 w-9" onClick={() => void client.call('retry', t.id)}>
              <RotateCcw size={15} strokeWidth={2} />
            </IconButton>
          )}
          {!active && !compact && (
            <button
              type="button"
              aria-label="Remove from list"
              title="Remove from list"
              className="grid h-9 w-9 place-items-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              onClick={() => void client.call('removeTransfer', t.id)}
            >
              <Trash2 size={15} strokeWidth={1.8} />
            </button>
          )}
        </div>
      </div>
      {(t.status === 'active' || t.status === 'paused') && t.kind === 'files' && (
        <div className="ml-[52px] mt-2">
          <ProgressBar value={t.total ? t.done / t.total : 1} tone={t.status === 'paused' ? 'muted' : 'violet'} />
          {t.status === 'active' && t.speed > 0 && (
            <div className="mt-1 text-xs text-gray-500">
              {formatSpeed(t.speed)}, {formatEta(t.total - t.done, t.speed) || 'almost done'}
            </div>
          )}
        </div>
      )}
      {(t.status === 'offered' || t.status === 'queued') && (
        <div className="ml-[52px] mt-2">
          <ProgressBar value={-1} tone="muted" />
        </div>
      )}
      {t.kind === 'text' && t.status === 'done' && !compact && !link && (t.text ?? '').length > 80 && (
        <pre className="ml-[52px] mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 font-sans text-sm text-gray-800">{t.text}</pre>
      )}
      {t.kind === 'files' && n > 1 && !compact && (
        <TextButton className="ml-[52px] mt-1.5 text-xs" onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide files' : `Show the ${n} files`}
        </TextButton>
      )}
      {open && (
        <ul className="ml-[52px] mt-1.5 max-h-56 divide-y divide-gray-100 overflow-auto rounded-lg border border-gray-200 px-3">
          {t.files.map((f, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2 text-xs">
              <span className="truncate text-gray-800">
                {f.dir ? `${f.dir}/` : ''}
                {f.name}
              </span>
              <span className="flex shrink-0 items-center gap-3 text-gray-500">
                {formatBytes(f.size)}
                {t.direction === 'in' && t.status === 'done' && client.kind === 'web' && <TextButton className="text-xs" onClick={() => client.openFile(t, i, false)}>Save</TextButton>}
              </span>
            </li>
          ))}
          {n > t.files.length && <li className="py-2 text-xs text-gray-500">and {n - t.files.length} more</li>}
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
    <div className="space-y-2">
      {list.map((t) => {
        const known = state.devices.find((d) => d.code === t.peer)?.paired;
        const what = t.kind === 'text' ? (isUrl(t.text ?? '') ? 'a link' : 'some text') : count(t) === 1 ? (t.files[0]?.name ?? 'a file') : `${count(t)} files`;
        return (
          <Panel key={t.id} tone="attention" className="p-4">
            <div className="text-sm font-medium text-gray-900">
              {t.peerName} wants to send you {what}
            </div>
            <div className="mt-0.5 text-xs text-gray-500">
              {t.kind === 'files' ? formatBytes(t.total) : 'You see it after you accept.'}
              {!known && ' This device is not in your list.'}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <Button tone="violet" onClick={() => void client.call('respond', t.id, true, false)}>
                Accept
              </Button>
              {!known && <Button onClick={() => void client.call('respond', t.id, true, true)}>Accept and add device</Button>}
              <TextButton className="ml-1 text-gray-500" onClick={() => void client.call('respond', t.id, false, false)}>
                Decline
              </TextButton>
            </div>
          </Panel>
        );
      })}
    </div>
  );
}

export function TransferList({ state, limit, title = 'Activity', skipSending = false }: { state: EngineState; limit?: number; title?: string; skipSending?: boolean }) {
  const client = useClient();
  // skipSending: outgoing files still moving are shown in the Send section instead.
  const list = state.transfers.filter((t) => t.status !== 'requested' && !(skipSending && t.direction === 'out' && t.kind === 'files' && isActive(t)));
  const shown = limit ? list.slice(0, limit) : list;
  const finished = list.filter((t) => !isActive(t)).length;
  return (
    <Section title={title} action={finished > 0 ? <TextButton className="text-gray-500" onClick={() => void client.call('clearHistory')}>Clear finished</TextButton> : undefined}>
      {shown.length ? (
        <ul className="-mt-3 divide-y divide-gray-100">
          {shown.map((t) => (
            <TransferRow key={t.id} t={t} />
          ))}
        </ul>
      ) : (
        <Hint>Files, links and text you send or receive show up here.</Hint>
      )}
      {limit && list.length > limit && <Hint className="mt-2 text-xs">{list.length - limit} older items are not shown.</Hint>}
    </Section>
  );
}
