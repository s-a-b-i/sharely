import { ArrowLeft, Settings as Cog } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatCode, normalizeCode } from '../core/codes';
import type { OutItem } from '../core/engine';
import { Logo } from './bits';
import { useClient, useEngineState } from './client';
import { IconButton, Panel, TextButton } from './components';
import { ConnectFirst, DeviceList, PairRequests, ThisDevice } from './Devices';
import { SendPanel } from './Send';
import { SettingsPanel } from './SettingsPanel';
import { SharedTray } from './SharedTray';
import { Requests, TransferList } from './Transfers';

/** The full Sharely page: the extension's tab and the website are the same screen. */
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
      <main className="grid min-h-screen place-items-center">
        <Logo size="lg" />
      </main>
    );
  }

  const paired = state.devices.some((d) => d.paired);

  return (
    <main className="mx-auto max-w-2xl px-4 pb-10 pt-5 sm:px-6 sm:pt-8">
      <header className="mb-6 flex items-center justify-between gap-3">
        {client.kind === 'web' ? (
          <a href="./" aria-label="Sharely home" className="rounded-lg">
            <Logo size="lg" />
          </a>
        ) : (
          <Logo size="lg" />
        )}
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

      {view === 'settings' ? (
        <SettingsPanel state={state} />
      ) : (
        <div className="space-y-7">
          {(banner || tray || state.transfers.some((t) => t.status === 'requested') || state.devices.some((d) => !d.paired && d.online)) && (
            <div className="space-y-2">
              {banner && (
                <Panel className="flex items-center justify-between gap-3 p-3.5">
                  <span className="text-sm text-gray-800">{banner}</span>
                  <TextButton onClick={() => setBanner('')}>OK</TextButton>
                </Panel>
              )}
              {tray && <SharedTray state={state} items={tray.items} text={tray.text} onDone={() => setDismissed(shared)} />}
              <Requests state={state} />
              <PairRequests state={state} />
            </div>
          )}
          {paired ? (
            <>
              <SendPanel state={state} initialTo={initialTo} />
              <TransferList state={state} limit={30} skipSending />
              <DeviceList state={state} />
              <ThisDevice state={state} />
            </>
          ) : (
            <>
              <ConnectFirst state={state} />
              {state.transfers.length > 0 && <TransferList state={state} limit={30} />}
            </>
          )}
          {client.kind === 'web' && <p className="border-t border-gray-200 pt-5 text-xs leading-relaxed text-gray-500">Keep this page open while files are moving. They go straight between your devices and are never uploaded anywhere.</p>}
        </div>
      )}
    </main>
  );
}
