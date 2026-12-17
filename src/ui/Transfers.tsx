import { ArrowDown, ArrowUp, Check, Download, ExternalLink, FileText, FolderOpen, Link2, RotateCcw, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { formatBytes, formatEta, formatSpeed, isUrl, timeAgo } from '../core/format';
import type { EngineState, Transfer } from '../core/types';
import { CopyButton } from './bits';
import { useClient } from './client';
import { Button, Card, IconButton, ProgressBar, Tag } from './components';

const ACTIVE = new Set(['queued', 'offered', 'active', 'paused']);
export const isActive = (t: Transfer) => ACTIVE.has(t.status);

function title(t: Transfer) {
  if (t.kind === 'text') return isUrl(t.text ?? '') ? 'Link' : 'Text';
  const n = t.fileCount ?? t.files.length;
  const first = t.files[0];
  if (n === 1 && first) return first.dir ? `${first.dir.split('/')[0]}/${first.name}` : first.name;
  const folder = first?.dir.split('/')[0];
  const sameFolder = folder && t.files.every((f) => f.dir.split('/')[0] === folder);
  return sameFolder ? `${folder} (${n} files)` : `${n} files`;
}

function statusText(t: Transfer) {
  switch (t.status) {
    case 'queued':
      return 'Waiting for the device to come online';
    case 'offered':
      return t.direction === 'out' ? 'Waiting for the other device to accept' : 'Starting';
    case 'requested':
      return 'Wants to send you this';
    case 'active':
      return `${formatBytes(t.done)} of ${formatBytes(t.total)} · ${formatSpeed(t.speed)} ${formatEta(t.total - t.done, t.speed)}`;
    case 'paused':
      return t.error || 'Paused';
    case 'done':
      return `${t.kind === 'files' ? `${formatBytes(t.total)} · ` : ''}${t.direction === 'in' ? 'received' : 'sent'} ${timeAgo(t.finishedAt ?? t.createdAt)}`;
    case 'declined':
      return t.error || 'Declined';
    case 'cancelled':
      return t.error || 'Cancelled';
    case 'failed':
      return t.error || 'Failed';
  }
}

function Direction({ t }: { t: Transfer }) {
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-600" title={t.direction === 'in' ? `From ${t.peerName}` : `To ${t.peerName}`}>
      {t.kind === 'text' ? isUrl(t.text ?? '') ? <Link2 size={16} strokeWidth={2} /> : <FileText size={16} strokeWidth={2} /> : t.direction === 'in' ? <ArrowDown size={16} strokeWidth={2} /> : <ArrowUp size={16} strokeWidth={2} />}
    </span>
  );
}

export function TransferRow({ t, compact = false }: { t: Transfer; compact?: boolean }) {
  const client = useClient();
  const [open, setOpen] = useState(false);
  const active = isActive(t);
  const n = t.fileCount ?? t.files.length;
  const failed = t.status === 'failed' || t.status === 'cancelled' || t.status === 'declined';
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2.5">
        <Direction t={t} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium text-gray-900" title={title(t)}>
              {title(t)}
            </span>
            {t.status === 'done' && <Check size={14} strokeWidth={2.5} className="shrink-0 text-mint" aria-label="Done" />}
          </div>
          <div className={`truncate text-xs ${failed ? 'text-coral' : 'text-gray-500'}`}>
            {t.direction === 'in' ? 'From ' : 'To '}{t.peerName} · {statusText(t)}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {t.kind === 'text' && t.status === 'done' && (
            <>
              <CopyButton text={t.text ?? ''} />
              {isUrl(t.text ?? '') && (
                <IconButton label="Open link" className="h-8 w-8" onClick={() => window.open(t.text, '_blank', 'noopener')}>
                  <ExternalLink size={14} strokeWidth={2} />
                </IconButton>
              )}
            </>
          )}
          {t.kind === 'files' && t.direction === 'in' && t.status === 'done' && (
            <>
              {client.kind === 'extension' ? (
                <IconButton label="Show in folder" className="h-8 w-8" onClick={() => client.openFile(t, 0, true)}>
                  <FolderOpen size={14} strokeWidth={2} />
                </IconButton>
              ) : (
                <IconButton label={n > 1 ? 'Save all' : 'Save'} tone="violet" className="h-8 w-8" onClick={() => t.files.forEach((_, i) => client.openFile(t, i, false))}>
                  <Download size={14} strokeWidth={2} />
                </IconButton>
              )}
            </>
          )}
          {active && (
            <IconButton label="Cancel" className="h-8 w-8" onClick={() => void client.call('cancel', t.id)}>
              <X size={15} strokeWidth={2} />
            </IconButton>
          )}
          {!active && t.direction === 'out' && failed && (
            <IconButton label="Try again" className="h-8 w-8" onClick={() => void client.call('retry', t.id)}>
              <RotateCcw size={14} strokeWidth={2} />
            </IconButton>
          )}
          {!active && !compact && (
            <IconButton label="Remove from list" className="h-8 w-8" onClick={() => void client.call('removeTransfer', t.id)}>
              <Trash2 size={13} strokeWidth={2} />
            </IconButton>
          )}
        </div>
      </div>
      {(t.status === 'active' || t.status === 'paused') && t.kind === 'files' && (
        <div className="mt-2">
          <ProgressBar value={t.total ? t.done / t.total : 1} tone={t.status === 'paused' ? 'muted' : 'violet'} />
        </div>
      )}
      {(t.status === 'offered' || t.status === 'queued') && (
        <div className="mt-2">
          <ProgressBar value={-1} tone="muted" />
        </div>
      )}
      {t.kind === 'text' && t.status === 'done' && !compact && !isUrl(t.text ?? '') && (
        <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-2.5 font-sans text-sm text-gray-800">{t.text}</pre>
      )}
      {t.kind === 'files' && n > 1 && !compact && (
        <button type="button" className="mt-1.5 text-xs font-medium text-violet hover:underline" onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide files' : `Show ${n} files`}
        </button>
      )}
      {open && (
        <ul className="mt-1.5 max-h-48 space-y-1 overflow-auto rounded-lg bg-gray-50 p-2.5">
          {t.files.map((f, i) => (
            <li key={i} className="flex items-center justify-between gap-2 text-xs text-gray-700">
              <span className="truncate">{f.dir ? `${f.dir}/` : ''}{f.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-gray-500">
                {formatBytes(f.size)}
                {t.direction === 'in' && t.status === 'done' && client.kind === 'web' && (
                  <button type="button" className="font-medium text-violet hover:underline" onClick={() => client.openFile(t, i, false)}>
                    save
                  </button>
                )}
              </span>
            </li>
          ))}
          {n > t.files.length && <li className="text-xs text-gray-500">and {n - t.files.length} more</li>}
        </ul>
      )}
    </li>
  );
}

export function Requests({ state }: { state: EngineState }) {
  const client = useClient();
  const list = state.transfers.filter((t) => t.status === 'requested');
  if (!list.length) return null;
  return (
    <section>
      <Tag>Incoming</Tag>
      <div className="space-y-2.5">
        {list.map((t) => {
          const known = state.devices.find((d) => d.code === t.peer)?.paired;
          return (
            <Card key={t.id} tone="highlight">
              <div className="text-sm font-medium text-gray-900">
                {t.peerName} wants to send {t.kind === 'text' ? (isUrl(t.text ?? '') ? 'a link' : 'text') : title(t)}
              </div>
              <div className="mt-0.5 text-xs text-gray-500">
                {t.kind === 'files' ? `${formatBytes(t.total)} · ${t.fileCount ?? t.files.length} file${(t.fileCount ?? t.files.length) === 1 ? '' : 's'}` : 'Shown after you accept'}
                {!known && ' · not one of your devices'}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button tone="violet" onClick={() => void client.call('respond', t.id, true, false)}>
                  <Check size={14} strokeWidth={2.5} /> Accept
                </Button>
                {!known && (
                  <Button onClick={() => void client.call('respond', t.id, true, true)}>
                    Accept and add device
                  </Button>
                )}
                <Button onClick={() => void client.call('respond', t.id, false, false)}>
                  <X size={14} strokeWidth={2.5} /> Decline
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

export function TransferList({ state, limit, compact = false, title: heading = 'Transfers' }: { state: EngineState; limit?: number; compact?: boolean; title?: string }) {
  const client = useClient();
  const list = state.transfers.filter((t) => t.status !== 'requested');
  const shown = limit ? list.slice(0, limit) : list;
  const finished = list.filter((t) => !isActive(t)).length;
  return (
    <section>
      <div className="flex items-start justify-between">
        <Tag>{heading}</Tag>
        {!compact && finished > 0 && (
          <button type="button" className="mb-2 text-xs font-medium text-gray-500 hover:text-gray-900" onClick={() => void client.call('clearHistory')}>
            Clear finished
          </button>
        )}
      </div>
      <Card>
        {shown.length ? (
          <ul className="divide-y divide-gray-100">
            {shown.map((t) => (
              <TransferRow key={t.id} t={t} compact={compact} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-500">Nothing sent or received yet. Files you send and receive show up here.</p>
        )}
        {limit && list.length > limit && (
          <div className="mt-3 border-t border-gray-100 pt-2 text-center text-xs text-gray-500">+{list.length - limit} more</div>
        )}
      </Card>
    </section>
  );
}
