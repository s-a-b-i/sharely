import { FilePlus2, Link2, Maximize2 } from 'lucide-react';
import { useState } from 'react';
import { formatCode, qrText } from '../core/codes';
import type { Device, EngineState } from '../core/types';
import { Celebration } from './Celebration';
import { ConnectionIsland } from './Connection';
import { CopyButton, DeviceIcon, deviceLabel, Loader, Logo, Qr, StatusChip } from './bits';
import { useClient, useEngineState } from './client';
import { IconButton, Status } from './components';
import { AddDevice, NearbyList, PairRequests, siteFor } from './Devices';
import { itemsFromDrop, textFromDrop } from './files';
import { MiniTransfer, Requests, isActive } from './Transfers';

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
      className={`card3d flex items-center gap-3 py-2.5 pl-4 pr-2.5 ${over ? '!border-primary' : ''}`}
    >
      <span className="shrink-0 text-muted">
        <DeviceIcon platform={d.platform} size={21} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-bold text-fg">{deviceLabel(d)}</div>
        <div className="flex min-w-0 items-center gap-2 [&>span:first-child]:shrink-0">
          {note ? (
            <Status tone="ok">{note}</Status>
          ) : over ? (
            <Status tone="muted">Drop to send</Status>
          ) : (
            <Status tone={d.online ? 'ok' : 'muted'}>
              {d.online ? 'Online' : 'Offline'}
            </Status>
          )}
          {!note && !over && d.platform && <span className="min-w-0 truncate text-[12.5px] text-muted">{d.platform}</span>}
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

/** This device: its QR code for a phone camera, and the code to type. */
function ThisDevice({ state }: { state: EngineState }) {
  const code = formatCode(state.me.code);
  return (
    <section className="card3d p-3">
      <div className="flex items-center gap-3.5">
        <Qr text={qrText(siteFor(state), state.me.code, state.me.key ?? '')} size={104} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-bold text-fg">{state.me.name}</div>
          <div className="mt-0.5 text-[12.5px] leading-snug text-muted">Scan with a phone camera, or type the code.</div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="select-all whitespace-nowrap font-mono text-[17px] font-semibold tracking-[0.04em] text-fg" aria-label="Your device code">
              {code}
            </span>
            <CopyButton text={code} label="Copy code" className="!h-9 !w-9" />
          </div>
        </div>
      </div>
      {state.me.error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{state.me.error}</p>}
    </section>
  );
}

export function Popup() {
  const client = useClient();
  const state = useEngineState();
  if (!state) {
    return (
      <main className="grid h-72 place-items-center bg-page">
        <Loader />
      </main>
    );
  }
  const devices = state.devices.filter((d) => d.paired);
  const active = state.transfers.filter(isActive);
  const recent = state.transfers.filter((t) => !isActive(t) && t.status !== 'requested').slice(0, 3);

  return (
    <main className="w-full bg-page">
      <header className="sticky top-0 z-30 flex items-center gap-2.5 border-b border-line bg-page px-4 py-2.5">
        <Logo />
        <div className="ml-auto flex items-center gap-2">
          <StatusChip me={state.me} />
          <IconButton label="Open DropKiwi" onClick={() => client.openApp?.()}>
            <Maximize2 size={16} strokeWidth={2} />
          </IconButton>
        </div>
      </header>

      <div className="space-y-4 p-4">
        <ThisDevice state={state} />

        <Requests state={state} />
        <PairRequests state={state} />

        {active.length > 0 && (
          <section>
            <SectionTitle>Moving now</SectionTitle>
            <ul className="space-y-2.5">
              {active.slice(0, 4).map((t) => (
                <MiniTransfer key={t.id} t={t} />
              ))}
            </ul>
          </section>
        )}

        <section>
          <SectionTitle>{devices.length ? 'Send to' : 'Connect a device'}</SectionTitle>
          {devices.length ? (
            <>
              <ul className="space-y-2.5">
                {devices.map((d) => (
                  <DeviceRow key={d.code} d={d} />
                ))}
              </ul>
              <p className="mt-2 text-[12.5px] text-muted">Drop files on a device to send them.</p>
            </>
          ) : (
            <div>
              <p className="mb-3 text-sm text-muted">Open DropKiwi on your other computer or phone and type its code here.</p>
              <AddDevice autoFocus />
            </div>
          )}
        </section>

        {recent.length > 0 && (
          <section>
            <SectionTitle>Recent</SectionTitle>
            <ul className="space-y-2.5">
              {recent.map((t) => (
                <MiniTransfer key={t.id} t={t} />
              ))}
            </ul>
          </section>
        )}


        {state.nearby.length > 0 && (
          <section>
            <NearbyList state={state} compact />
          </section>
        )}
      </div>
      {/* Always in reach: the popup is at most 600 px high and scrolls. */}
      <footer className="sticky bottom-0 z-30 border-t border-line bg-page px-4 py-3">
        <button type="button" className="btn btn-primary btn-block" onClick={() => client.openApp?.()}>
          Open DropKiwi
        </button>
      </footer>
      <Celebration />
      <ConnectionIsland state={state} />
    </main>
  );
}
