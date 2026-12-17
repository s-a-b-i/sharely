import { ArrowLeft, Settings as Cog } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatCode, normalizeCode } from '../core/codes';
import { Logo, StatusChip } from './bits';
import { useClient, useEngineState } from './client';
import { Card, IconButton } from './components';
import { DeviceList, NearbyDevices, PairRequests } from './Devices';
import { MeCard } from './MeCard';
import type { OutItem } from '../core/engine';
import { SharedTray } from './SharedTray';
import { SendPanel } from './Send';
import { SettingsPanel } from './SettingsPanel';
import { Requests, TransferList } from './Transfers';

/** The full Hopdrop page: the extension's tab and the website are the same screen. */
export function AppPage({ initialTo, invite, shared }: { initialTo?: string; invite?: string; shared?: { items: OutItem[]; text: string } | null }) {
  const client = useClient();
  const state = useEngineState();
  const [view, setView] = useState<'home' | 'settings'>(location.hash === '#settings' ? 'settings' : 'home');
  const [banner, setBanner] = useState('');
  // Shared items stay until sent or dismissed.
  const [dismissed, setDismissed] = useState<typeof shared>(null);
  const tray = shared && shared !== dismissed ? shared : null;
  const invited = useRef(false);

  // An invite link (#c=CODE) adds that device once.
  useEffect(() => {
    if (!state || invited.current || !invite) return;
    invited.current = true;
    const code = normalizeCode(invite);
    if (!code || code === state.me.code) return;
    void client
      .call('addDevice', code)
      .then(() => setBanner(`Added device ${formatCode(code)}. It shows as online when it is open.`))
      .catch((e) => setBanner(e instanceof Error ? e.message : String(e)));
    history.replaceState(null, '', location.pathname + location.search);
  }, [state, invite, client]);

  useEffect(() => {
    const pending = state?.transfers.filter((t) => t.status === 'requested').length ?? 0;
    const active = state?.transfers.find((t) => t.status === 'active');
    document.title = pending ? `(${pending}) Hopdrop` : active && active.total ? `${Math.floor((active.done / active.total) * 100)}% · Hopdrop` : 'Hopdrop';
  }, [state]);

  if (!state) {
    return (
      <main className="grid min-h-screen place-items-center">
        <div className="animate-pulse">
          <Logo size="lg" />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {client.kind === 'web' ? (
            <a href="./" aria-label="Hopdrop home">
              <Logo size="lg" />
            </a>
          ) : (
            <Logo size="lg" />
          )}
          <StatusChip me={state.me} />
        </div>
        {view === 'home' ? (
          <IconButton label="Settings" className="h-10 w-10" onClick={() => setView('settings')}>
            <Cog size={17} strokeWidth={2} />
          </IconButton>
        ) : (
          <IconButton label="Back" className="h-10 w-10" onClick={() => setView('home')}>
            <ArrowLeft size={17} strokeWidth={2} />
          </IconButton>
        )}
      </header>

      {banner && (
        <Card tone="success" className="flex items-center justify-between gap-2 !py-2.5">
          <span className="text-sm text-gray-800">{banner}</span>
          <button type="button" className="text-sm font-medium text-gray-600 hover:text-gray-900" onClick={() => setBanner('')}>
            OK
          </button>
        </Card>
      )}

      {view === 'settings' ? (
        <div className="mx-auto max-w-xl">
          <SettingsPanel state={state} />
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="space-y-5">
            <MeCard state={state} />
            <PairRequests state={state} />
      <NearbyDevices state={state} />
            <DeviceList state={state} />
          </div>
          {/* On phones the columns stack: once devices exist, sending comes first. */}
          <div className={`space-y-5 ${state.devices.some((d) => d.paired) ? 'order-first lg:order-none' : ''}`}>
            {tray && <SharedTray state={state} items={tray.items} text={tray.text} onDone={() => setDismissed(shared)} />}
            <Requests state={state} />
            <SendPanel state={state} initialTo={initialTo} />
            <TransferList state={state} />
          </div>
        </div>
      )}
      {client.kind === 'web' && (
        <p className="pb-4 text-center text-xs text-gray-400">Keep this page open while sending or receiving. Files go straight between devices.</p>
      )}
    </main>
  );
}
