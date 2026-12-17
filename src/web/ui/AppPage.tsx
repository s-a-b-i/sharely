import { ArrowLeft, Settings as Cog } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatCode, normalizeCode } from '../../core/codes';
import type { OutItem } from '../../core/engine';
import { useClient, useEngineState } from '../../ui/client';
import { Logo, StatusChip } from './bits';
import { IconButton, Panel, TextButton } from './components';
import { ConnectFirst, DeviceList, PairRequests, ThisDevice } from './Devices';
import { SendPanel } from './Send';
import { SettingsPanel } from './SettingsPanel';
import { SharedTray } from './SharedTray';
import { Requests, TransferList } from './Transfers';

/**
 * The website's app page. Wide screens: Send (8 columns) with Devices and This device beside it (4 columns),
 * Activity across the full width below. Phones: one column in the order Send, Activity, Devices, This device.
 */
export function AppPage({ invite, shared }: { initialTo?: string; invite?: string; shared?: { items: OutItem[]; text: string } | null }) {
  const client = useClient();
  const state = useEngineState();
  const [view, setView] = useState<'home' | 'settings'>(location.hash === '#settings' ? 'settings' : 'home');
  const [banner, setBanner] = useState('');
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
      .then(() => setBanner(`Added device ${formatCode(code)}. It shows as online once Sharely is open on it.`))
      .catch((e) => setBanner(e instanceof Error ? e.message : String(e)));
    history.replaceState(null, '', location.pathname + location.search);
  }, [state, invite, client]);

  useEffect(() => {
    const pending = state?.transfers.filter((t) => t.status === 'requested').length ?? 0;
    const active = state?.transfers.find((t) => t.status === 'active');
    document.title = pending ? `(${pending}) Sharely` : active && active.total ? `${Math.floor((active.done / active.total) * 100)}% Sharely` : 'Sharely';
  }, [state]);

  if (!state) {
    return (
      <main className="grid min-h-screen place-items-center bg-gray-50">
        <Logo size="lg" />
      </main>
    );
  }

  const paired = state.devices.some((d) => d.paired);
  const hasAlerts = !!banner || !!tray || state.transfers.some((t) => t.status === 'requested') || state.devices.some((d) => !d.paired && d.online);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <a href="./" aria-label="Sharely home" className="rounded-lg">
              <Logo size="lg" />
            </a>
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
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {view === 'settings' ? (
          <div className="mx-auto max-w-2xl">
            <h1 className="mb-6 text-3xl font-extrabold tracking-[-0.03em]">Settings</h1>
            <SettingsPanel state={state} />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {hasAlerts && (
              <div className="space-y-3 lg:col-span-12">
                {banner && (
                  <Panel className="!p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm text-gray-800">{banner}</span>
                      <TextButton onClick={() => setBanner('')}>OK</TextButton>
                    </div>
                  </Panel>
                )}
                {tray && <SharedTray state={state} items={tray.items} text={tray.text} onDone={() => setDismissed(shared)} />}
                <Requests state={state} />
                <PairRequests state={state} />
              </div>
            )}
            {paired ? (
              <>
                <div className="min-w-0 lg:col-span-8">
                  <SendPanel state={state} />
                </div>
                <div className="order-last min-w-0 space-y-6 lg:order-none lg:col-span-4">
                  <DeviceList state={state} />
                  <ThisDevice state={state} />
                </div>
                <div className="min-w-0 lg:col-span-12">
                  <TransferList state={state} />
                </div>
              </>
            ) : (
              <>
                <ConnectFirst state={state} />
                {state.transfers.length > 0 && (
                  <div className="min-w-0 lg:col-span-12">
                    <TransferList state={state} />
                  </div>
                )}
              </>
            )}
            <p className="text-sm leading-relaxed text-gray-500 lg:col-span-12">Keep this page open while files are moving. They go straight between your devices and are never uploaded anywhere.</p>
          </div>
        )}
      </main>
    </div>
  );
}
