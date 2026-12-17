import { ArrowDown, ArrowUp, Check, Download, ExternalLink, FileText, FolderOpen, Link2, RotateCcw, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { formatBytes, formatEta, formatSpeed, isUrl, timeAgo } from '../core/format';
import type { EngineState, Transfer } from '../core/types';
import { CopyButton } from './bits';
import { useClient } from './client';
import { Button, Card, Chip, IconButton, ProgressBar, Tag } from './components';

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
    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border-2 border-ink ${t.direction === 'in' ? 'bg-mint' : 'bg-sky text-white'}`} title={t.direction === 'in' ? `From ${t.peerName}` : `To ${t.peerName}`}>
      {t.kind === 'text' ? isUrl(t.text ?? '') ? <Link2 size={15} strokeWidth={2.8} /> : <FileText size={15} strokeWidth={2.8} /> : t.direction === 'in' ? <ArrowDown size={16} strokeWidth={3} /> : <ArrowUp size={16} strokeWidth={3} />}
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
    <li className="py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2.5">
        <Direction t={t} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-extrabold" title={title(t)}>
              {title(t)}
            </span>
            {t.status === 'done' && <Check size={14} strokeWidth={3.2} className="shrink-0 text-mint" aria-label="Done" />}
          </div>
          <div className={`truncate text-[11px] font-bold ${failed ? 'text-coral' : 'opacity-65'}`}>
            <span className="font-mono">{t.direction === 'in' ? '← ' : '→ '}{t.peerName}</span> · {statusText(t)}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {t.kind === 'text' && t.status === 'done' && (
            <>
              <CopyButton text={t.text ?? ''} />
              {isUrl(t.text ?? '') && (
                <IconButton label="Open link" className="h-8 w-8" onClick={() => window.open(t.text, '_blank', 'noopener')}>
                  <ExternalLink size={14} strokeWidth={2.8} />
                </IconButton>
              )}
            </>
          )}
          {t.kind === 'files' && t.direction === 'in' && t.status === 'done' && (
            <>
              {client.kind === 'extension' ? (
                <IconButton label="Show in folder" className="h-8 w-8" onClick={() => client.openFile(t, 0, true)}>
                  <FolderOpen size={14} strokeWidth={2.8} />
                </IconButton>
              ) : (
                <IconButton label={n > 1 ? 'Save all' : 'Save'} tone="violet" className="h-8 w-8" onClick={() => t.files.forEach((_, i) => client.openFile(t, i, false))}>
                  <Download size={14} strokeWidth={2.8} />
                </IconButton>
              )}
            </>
          )}
          {active && (
            <IconButton label="Cancel" className="h-8 w-8" onClick={() => void client.call('cancel', t.id)}>
              <X size={15} strokeWidth={3} />
            </IconButton>
          )}
          {!active && t.direction === 'out' && failed && (
            <IconButton label="Try again" className="h-8 w-8" onClick={() => void client.call('retry', t.id)}>
              <RotateCcw size={14} strokeWidth={2.8} />
            </IconButton>
          )}
          {!active && !compact && (
            <IconButton label="Remove from list" className="h-8 w-8" onClick={() => void client.call('removeTransfer', t.id)}>
              <Trash2 size={13} strokeWidth={2.8} />
            </IconButton>
          )}
        </div>
      </div>
      {(t.status === 'active' || t.status === 'paused') && t.kind === 'files' && (
        <div className="mt-2">
          <ProgressBar value={t.total ? t.done / t.total : 1} tone={t.status === 'paused' ? 'sun' : t.direction === 'in' ? 'mint' : 'violet'} />
        </div>
      )}
      {(t.status === 'offered' || t.status === 'queued') && (
        <div className="mt-2">
          <ProgressBar value={-1} tone="sun" />
        </div>
      )}
      {t.kind === 'text' && t.status === 'done' && !compact && !isUrl(t.text ?? '') && (
        <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg border-2 border-ink bg-paper p-2 font-mono text-xs">{t.text}</pre>
      )}
      {t.kind === 'files' && n > 1 && !compact && (
        <button type="button" className="mt-1 text-[11px] font-extrabold underline decoration-2 underline-offset-2" onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide files' : `Show ${n} files`}
        </button>
      )}
      {open && (
        <ul className="mt-1.5 max-h-48 space-y-1 overflow-auto rounded-lg border-2 border-ink bg-paper p-2">
          {t.files.map((f, i) => (
            <li key={i} className="flex items-center justify-between gap-2 text-[11px] font-bold">
              <span className="truncate">{f.dir ? `${f.dir}/` : ''}{f.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 font-mono opacity-70">
                {formatBytes(f.size)}
                {t.direction === 'in' && t.status === 'done' && client.kind === 'web' && (
                  <button type="button" className="underline" onClick={() => client.openFile(t, i, false)}>
                    save
                  </button>
                )}
              </span>
            </li>
          ))}
          {n > t.files.length && <li className="text-[11px] font-bold opacity-60">and {n - t.files.length} more</li>}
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
      <Tag tone="coral">Incoming</Tag>
      <div className="space-y-2.5">
        {list.map((t) => {
          const known = state.devices.find((d) => d.code === t.peer)?.paired;
          return (
            <Card key={t.id} tone="sun">
              <div className="text-sm font-extrabold">
                {t.peerName} wants to send {t.kind === 'text' ? (isUrl(t.text ?? '') ? 'a link' : 'text') : title(t)}
              </div>
              <div className="mt-0.5 text-xs font-bold opacity-75">
                {t.kind === 'files' ? `${formatBytes(t.total)} · ${t.fileCount ?? t.files.length} file${(t.fileCount ?? t.files.length) === 1 ? '' : 's'}` : 'Shown after you accept'}
                {!known && ' · not one of your devices'}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button tone="violet" onClick={() => void client.call('respond', t.id, true, false)}>
                  <Check size={13} strokeWidth={3} /> Accept
                </Button>
                {!known && (
                  <Button tone="mint" onClick={() => void client.call('respond', t.id, true, true)}>
                    Accept and add device
                  </Button>
                )}
                <Button onClick={() => void client.call('respond', t.id, false, false)}>
                  <X size={13} strokeWidth={3} /> Decline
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
          <button type="button" className="font-mono text-[11px] font-extrabold underline decoration-2 underline-offset-2" onClick={() => void client.call('clearHistory')}>
            Clear finished
          </button>
        )}
      </div>
      <Card>
        {shown.length ? (
          <ul className="divide-y-2 divide-dashed divide-ink">
            {shown.map((t) => (
              <TransferRow key={t.id} t={t} compact={compact} />
            ))}
          </ul>
        ) : (
          <p className="text-xs font-medium opacity-70">Nothing sent or received yet. Files you send and receive show up here.</p>
        )}
        {limit && list.length > limit && (
          <div className="mt-2 border-t-2 border-dashed border-ink pt-2 text-center">
            <Chip tone="card">+{list.length - limit} more</Chip>
          </div>
        )}
      </Card>
    </section>
  );
}
