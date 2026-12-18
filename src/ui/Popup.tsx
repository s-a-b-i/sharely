import { ArrowDown, ArrowUp, Check, ExternalLink, FileText, FilePlus2, FolderOpen, Link2, Maximize2, X } from 'lucide-react';
import { useState } from 'react';
import { formatCode } from '../core/codes';
import { formatBytes, formatSpeed, isUrl, timeAgo } from '../core/format';
import type { Device, Transfer } from '../core/types';
import { CopyButton, DeviceIcon, deviceLabel, Logo, StatusChip, ThemeToggle } from './bits';
import { useClient, useEngineState } from './client';
import { IconButton, ProgressBar, Status } from './components';
import { AddDevice, NearbyList, PairRequests } from './Devices';
import { itemsFromDrop, textFromDrop } from './files';
import { Requests, isActive, transferTitle } from './Transfers';

/** The extension's toolbar popup: same design as the website, sized for a 380 px window. */

function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between">
      <h2 className="text-[15px] font-extrabold tracking-[-0.02em] text-fg">{children}</h2>
      {action}
    </div>
  );
}

/** One saved device: drop files on it, send the current tab's link, or pick files on the full page. */
function DeviceRow({ d }: { d: Device }) {
  const client = useClient();
  const [over, setOver] = useState(false);
  const [note, setNote] = useState('');
  const flash = (n: string) => {
    setNote(n);
    setTimeout(() => setNote(''), 2200);
  };
  return (
    <li
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const dt = e.dataTransfer;
        if (dt.files.length) void itemsFromDrop(dt).then((items) => client.sendFiles(d.code, items).then(() => flash(`Sending ${items.length} file${items.length === 1 ? '' : 's'}`)));
        else {
          const t = textFromDrop(dt);
          if (t) void client.call('sendText', d.code, t).then(() => flash('Sent'));
        }
      }}
      className={`flex items-center gap-3 rounded-xl border p-2.5 transition ${over ? 'border-primary bg-primary-soft' : 'border-line bg-surface'}`}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-line bg-alt text-muted">
        <DeviceIcon platform={d.platform} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-bold text-fg">{deviceLabel(d)}</div>
        {d.platform && <div className="truncate text-[12.5px] text-muted">{d.platform}</div>}
        <div className="truncate">
          {note ? (
            <Status tone="ok">{note}</Status>
          ) : over ? (
            <Status tone="muted">Drop to send</Status>
          ) : (
            <Status tone={d.online ? 'ok' : 'muted'} dot>
              {d.online ? 'Online' : 'Offline'}
            </Status>
          )}
        </div>
      </div>
      <IconButton
        label="Send this tab's link"
        onClick={() =>
          void client.currentTab?.().then((tab) => {
            if (tab?.url) void client.call('sendText', d.code, tab.url).then(() => flash('Link sent'));
          })
        }
      >
        <Link2 size={16} strokeWidth={2} />
      </IconButton>
      <IconButton label="Choose files to send" tone="violet" onClick={() => client.openApp?.(d.code)}>
        <FilePlus2 size={16} strokeWidth={2} />
      </IconButton>
    </li>
  );
}

/** A transfer in two lines, with progress while it moves and the one action that matters. */
function MiniTransfer({ t }: { t: Transfer }) {
  const client = useClient();
  const active = isActive(t);
  const link = t.kind === 'text' && isUrl(t.text ?? '');
  const icon = t.kind === 'text' ? link ? <Link2 size={16} strokeWidth={1.9} /> : <FileText size={16} strokeWidth={1.9} /> : t.direction === 'in' ? <ArrowDown size={16} strokeWidth={1.9} /> : <ArrowUp size={16} strokeWidth={1.9} />;
  const who = t.direction === 'in' ? `from ${t.peerName}` : `to ${t.peerName}`;
  const line =
    t.status === 'active'
      ? `${formatBytes(t.done)} of ${formatBytes(t.total)}${t.speed > 0 ? `, ${formatSpeed(t.speed)}` : ''}`
      : t.status === 'queued'
        ? `Waiting for ${t.peerName}`
        : t.status === 'offered'
          ? `Waiting for ${t.peerName} to accept`
          : t.status === 'paused'
            ? 'Paused'
            : t.status === 'done'
              ? `${t.direction === 'in' ? 'Received' : 'Sent'} ${who} ${timeAgo(t.finishedAt ?? t.createdAt)}`
              : t.error || 'Not sent';
  const failed = t.status === 'failed' || t.status === 'cancelled' || t.status === 'declined';
  return (
    <li className="py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-line bg-alt text-muted">{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-bold text-fg">{transferTitle(t)}</span>
            {t.status === 'done' && <Check size={14} strokeWidth={2.6} className="shrink-0 text-emerald-500" />}
          </div>
          <div className={`truncate text-[12.5px] ${failed ? 'text-red-600 dark:text-red-400' : 'text-muted'}`}>{line}</div>
        </div>
        {active && (
          <IconButton label="Cancel" className="!h-8 !w-8" onClick={() => void client.call('cancel', t.id)}>
            <X size={15} strokeWidth={2} />
          </IconButton>
        )}
        {!active && t.kind === 'files' && t.direction === 'in' && t.status === 'done' && (
          <IconButton label="Show in folder" className="!h-8 !w-8" onClick={() => client.openFile(t, 0, true)}>
            <FolderOpen size={15} strokeWidth={2} />
          </IconButton>
        )}
        {!active && t.kind === 'text' && t.status === 'done' && (
          <>
            <CopyButton text={t.text ?? ''} className="!h-8 !w-8" />
            {link && (
              <IconButton label="Open link" className="!h-8 !w-8" onClick={() => window.open(t.text, '_blank', 'noopener')}>
                <ExternalLink size={15} strokeWidth={2} />
              </IconButton>
            )}
          </>
        )}
      </div>
      {(t.status === 'active' || t.status === 'paused') && t.kind === 'files' && (
        <div className="ml-12 mt-2">
          <ProgressBar value={t.total ? t.done / t.total : 0} tone={t.status === 'paused' ? 'muted' : 'violet'} />
        </div>
      )}
      {(t.status === 'queued' || t.status === 'offered') && (
        <div className="ml-12 mt-2">
          <ProgressBar value={-1} tone="muted" />
        </div>
      )}
    </li>
  );
}

export function Popup() {
  const client = useClient();
  const state = useEngineState();
  if (!state) {
    return (
      <main className="grid h-48 place-items-center bg-page">
        <Logo />
      </main>
    );
  }
  const devices = state.devices.filter((d) => d.paired);
  const active = state.transfers.filter(isActive);
  const recent = state.transfers.filter((t) => !isActive(t) && t.status !== 'requested').slice(0, 3);

  return (
    <main className="w-full bg-page">
      <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
        <Logo />
        <div className="ml-auto flex items-center gap-2">
          <StatusChip me={state.me} />
          <ThemeToggle />
          <IconButton label="Open Hopdrop" onClick={() => client.openApp?.()}>
            <Maximize2 size={16} strokeWidth={2} />
          </IconButton>
        </div>
      </header>

      <div className="space-y-5 p-4">
        <section>
          <div className="mb-1.5 text-[13px] font-semibold text-muted">Code of this device</div>
          <div className="flex items-center gap-2">
            <div className="field flex h-11 flex-1 select-all items-center justify-center !bg-alt font-mono text-lg font-semibold tracking-[0.14em]" aria-label="Your device code">
              {formatCode(state.me.code)}
            </div>
            <CopyButton text={formatCode(state.me.code)} label="Copy code" className="!h-11 !w-11" />
          </div>
          {state.me.error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{state.me.error}</p>}
        </section>

        <Requests state={state} />
        <PairRequests state={state} />

        {active.length > 0 && (
          <section>
            <SectionTitle>Moving now</SectionTitle>
            <ul className="panel p-3">
              {active.slice(0, 4).map((t) => (
                <MiniTransfer key={t.id} t={t} />
              ))}
            </ul>
          </section>
        )}

        <section>
          <SectionTitle>Send to</SectionTitle>
          {devices.length ? (
            <>
              <ul className="space-y-2">
                {devices.map((d) => (
                  <DeviceRow key={d.code} d={d} />
                ))}
              </ul>
              <p className="mt-2 text-[12.5px] text-muted">Drop files on a device to send them.</p>
            </>
          ) : (
            <div className="panel p-3.5">
              <p className="mb-3 text-sm text-muted">Open Hopdrop on your other computer or phone and type its code here.</p>
              <AddDevice autoFocus />
            </div>
          )}
        </section>

        {state.nearby.length > 0 && (
          <section className="panel p-3.5">
            <NearbyList state={state} compact />
          </section>
        )}

        {recent.length > 0 && (
          <section>
            <SectionTitle>Recent</SectionTitle>
            <ul className="panel p-3">
              {recent.map((t) => (
                <MiniTransfer key={t.id} t={t} />
              ))}
            </ul>
          </section>
        )}

        <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => client.openApp?.()}>
          Open Hopdrop
        </button>
      </div>
    </main>
  );
}
