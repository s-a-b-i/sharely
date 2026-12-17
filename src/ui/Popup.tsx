import { FilePlus2, Link2, Maximize2 } from 'lucide-react';
import { useState } from 'react';
import { formatCode } from '../core/codes';
import type { Device } from '../core/types';
import { CopyButton, DeviceIcon, deviceLabel, Logo, StatusChip } from './bits';
import { useClient, useEngineState } from './client';
import { Hint, IconButton, PrimaryButton, Section, Status } from './components';
import { AddDevice, PairRequests } from './Devices';
import { itemsFromDrop, textFromDrop } from './files';
import { isActive, Requests, TransferRow } from './Transfers';

/** One device: drop files on it, send this tab's link, or open the full page to pick files. */
function DeviceRow({ d }: { d: Device }) {
  const client = useClient();
  const [over, setOver] = useState(false);
  const [note, setNote] = useState('');
  const flash = (n: string) => {
    setNote(n);
    setTimeout(() => setNote(''), 2000);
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
      className={`-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition ${over ? 'bg-violet/[0.08] ring-2 ring-violet' : ''}`}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-600">
        <DeviceIcon platform={d.platform} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-gray-900">{deviceLabel(d)}</div>
        <div className="truncate">
          {note ? <Status tone="ok">{note}</Status> : over ? <Status tone="muted">Drop to send</Status> : d.online ? <Status tone="ok">Online</Status> : <Status tone="muted">Offline</Status>}
        </div>
      </div>
      <IconButton
        label="Send this tab's link"
        className="h-9 w-9"
        onClick={() =>
          void client.currentTab?.().then((tab) => {
            if (tab?.url) void client.call('sendText', d.code, tab.url).then(() => flash('Link sent'));
          })
        }
      >
        <Link2 size={15} strokeWidth={2} />
      </IconButton>
      <IconButton label="Send files" tone="violet" className="h-9 w-9" onClick={() => client.openApp?.(d.code)}>
        <FilePlus2 size={15} strokeWidth={2} />
      </IconButton>
    </li>
  );
}

export function Popup() {
  const client = useClient();
  const state = useEngineState();
  if (!state) {
    return (
      <main className="grid h-40 place-items-center">
        <Logo />
      </main>
    );
  }
  const devices = state.devices.filter((d) => d.paired);
  const active = state.transfers.filter(isActive);
  const recent = state.transfers.filter((t) => !isActive(t) && t.status !== 'requested').slice(0, 3);

  return (
    <main className="w-full space-y-5 p-4">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Logo />
          <StatusChip me={state.me} />
        </div>
        <IconButton label="Open the full page" className="h-9 w-9" onClick={() => client.openApp?.()}>
          <Maximize2 size={15} strokeWidth={2} />
        </IconButton>
      </header>

      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-gray-500">Code of this device</div>
          <div className="select-all font-mono text-lg font-medium tracking-[0.12em] text-gray-900">{formatCode(state.me.code)}</div>
        </div>
        <CopyButton text={formatCode(state.me.code)} label="Copy code" />
      </div>
      {state.me.error && <p className="text-xs text-red-600">{state.me.error}</p>}

      <Requests state={state} />
      <PairRequests state={state} />

      {active.length > 0 && (
        <Section title="Moving now">
          <ul className="-mt-3 divide-y divide-gray-100">
            {active.slice(0, 4).map((t) => (
              <TransferRow key={t.id} t={t} compact />
            ))}
          </ul>
        </Section>
      )}

      <Section title="Send to">
        {devices.length ? (
          <>
            <ul className="-mt-2">
              {devices.map((d) => (
                <DeviceRow key={d.code} d={d} />
              ))}
            </ul>
            <Hint className="mt-1 text-xs">Drop files on a device to send them.</Hint>
          </>
        ) : (
          <>
            <Hint className="mb-3">Open Sharely on your other computer or phone and type its code here.</Hint>
            <AddDevice autoFocus />
          </>
        )}
      </Section>

      {recent.length > 0 && (
        <Section title="Recent">
          <ul className="-mt-3 divide-y divide-gray-100">
            {recent.map((t) => (
              <TransferRow key={t.id} t={t} compact />
            ))}
          </ul>
        </Section>
      )}

      <PrimaryButton onClick={() => client.openApp?.()}>Open Sharely</PrimaryButton>
    </main>
  );
}
