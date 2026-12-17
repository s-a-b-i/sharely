import { ExternalLink, FilePlus2, Link2, Maximize2 } from 'lucide-react';
import { useState } from 'react';
import { formatCode } from '../core/codes';
import type { Device } from '../core/types';
import { CopyButton, DeviceIcon, deviceLabel, Logo, StatusChip } from './bits';
import { useClient, useEngineState } from './client';
import { Card, Dot, IconButton, PrimaryButton, Tag } from './components';
import { AddDevice, PairRequests } from './Devices';
import { itemsFromDrop, textFromDrop } from './files';
import { isActive, Requests, TransferRow } from './Transfers';

/** One device: drop files on it, send this tab, or pick files (in the full page, where the picker is reliable). */
function DeviceTile({ d }: { d: Device }) {
  const client = useClient();
  const [over, setOver] = useState(false);
  const [note, setNote] = useState('');
  const flash = (n: string) => {
    setNote(n);
    setTimeout(() => setNote(''), 1800);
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
      className={`flex items-center gap-2.5 rounded-lg border-2 border-ink p-2 transition ${over ? 'bg-sun' : 'bg-card'}`}
    >
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border-2 border-ink ${d.online ? 'bg-mint' : 'bg-paper'}`}>
        <DeviceIcon platform={d.platform} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-sm font-extrabold">
          <Dot on={d.online} />
          <span className="truncate">{deviceLabel(d)}</span>
        </div>
        <div className="truncate font-mono text-[11px] font-bold opacity-60">{note || (over ? 'Drop to send' : d.online ? 'online · drop files here' : 'offline · queued until online')}</div>
      </div>
      <IconButton
        label="Send this tab's link"
        className="h-8 w-8"
        onClick={() =>
          void client.currentTab?.().then((tab) => {
            if (tab?.url) void client.call('sendText', d.code, tab.url).then(() => flash('Link sent'));
          })
        }
      >
        <Link2 size={14} strokeWidth={2.8} />
      </IconButton>
      <IconButton label="Send files" tone="violet" className="h-8 w-8" onClick={() => client.openApp?.(d.code)}>
        <FilePlus2 size={14} strokeWidth={2.8} />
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
  const recent = state.transfers.filter((t) => !isActive(t) && t.status !== 'requested').slice(0, 4);

  return (
    <main className="w-full space-y-3 p-3">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Logo />
          <StatusChip me={state.me} />
        </div>
        <IconButton label="Open Sharely" className="h-8 w-8" onClick={() => client.openApp?.()}>
          <Maximize2 size={15} strokeWidth={2.8} />
        </IconButton>
      </header>

      <div className="flex items-center gap-2 rounded-lg border-2 border-ink bg-sun px-2.5 py-1.5 shadow-brut-sm">
        <span className="text-[11px] font-extrabold uppercase tracking-wide text-black/70">My code</span>
        <span className="flex-1 select-all font-mono text-lg font-extrabold tracking-[0.18em] text-black">{formatCode(state.me.code)}</span>
        <CopyButton text={formatCode(state.me.code)} label="Copy code" className="h-7 w-7" />
      </div>
      {state.me.error && <p className="rounded-lg border-2 border-ink bg-coral px-2 py-1.5 text-xs font-bold text-white">{state.me.error}</p>}

      <Requests state={state} />
      <PairRequests state={state} />

      {active.length > 0 && (
        <section>
          <Tag tone="violet">Now</Tag>
          <Card className="!p-2.5">
            <ul className="divide-y-2 divide-dashed divide-ink">
              {active.slice(0, 4).map((t) => (
                <TransferRow key={t.id} t={t} compact />
              ))}
            </ul>
          </Card>
        </section>
      )}

      <section>
        <Tag>Send to</Tag>
        {devices.length ? (
          <ul className="space-y-2">
            {devices.map((d) => (
              <DeviceTile key={d.code} d={d} />
            ))}
          </ul>
        ) : (
          <Card>
            <p className="mb-2.5 text-xs font-medium opacity-80">Install Sharely on your other computer (or open the website on your phone) and enter its code:</p>
            <AddDevice autoFocus />
          </Card>
        )}
      </section>

      {recent.length > 0 && (
        <section>
          <Tag>Recent</Tag>
          <Card className="!p-2.5">
            <ul className="divide-y-2 divide-dashed divide-ink">
              {recent.map((t) => (
                <TransferRow key={t.id} t={t} compact />
              ))}
            </ul>
          </Card>
        </section>
      )}

      <PrimaryButton onClick={() => client.openApp?.()}>
        <ExternalLink size={15} strokeWidth={2.8} /> Open Sharely
      </PrimaryButton>
    </main>
  );
}
