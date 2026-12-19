import { MonitorSmartphone, Settings as Cog } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatCode, keyOf, normalizeCode } from '../core/codes';
import type { OutItem } from '../core/engine';
import { useClient, useEngineState } from './client';
import { Loader, Logo, StatusChip } from './bits';
import { Celebration } from './Celebration';
import { ConnectionIsland } from './Connection';
import { IconButton, Panel, TextButton } from './components';
import { ConnectPanel, DevicesBody, MyCodeButton, PairRequests } from './Devices';
import { Sheet } from './Sheet';
import { SendPanel } from './Send';
import { SettingsPanel } from './SettingsPanel';
import { SharedTray } from './SharedTray';
import { RecentPanel, Requests } from './Transfers';

/** True on screens wide enough for the three columns, where each column scrolls inside. */
function useWide() {
  const query = '(min-width: 1280px)';
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const fn = () => setWide(m.matches);
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, []);
  return wide;
}

/** Sticky header shared by the app and the home page (same height and width as DoItAll). */
export function SiteHeader({ children, home }: { children?: React.ReactNode; home?: () => void }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-page/75 backdrop-blur-xl">
      <div className="wrap flex h-[60px] items-center gap-3 sm:gap-6">
        {!home ? (
          <Logo size="lg" />
        ) : (
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            home();
          }}
          aria-label="DropKiwi home"
          className="rounded-lg"
        >
          <Logo size="lg" />
        </a>
        )}
        <div className="ml-auto flex items-center gap-2">{children}</div>
      </div>
    </header>
  );
}

/**
 * The website's app page. Wide screens: Send (8 columns) with Devices and This device beside it (4 columns),
 * Activity across the full width below. Phones: one column in the order Send, Activity, Devices, This device.
 */
export function AppPage({ invite, shared, initialFiles, initialTo, home }: { invite?: string; shared?: { items: OutItem[]; text: string } | null; initialFiles?: OutItem[]; initialTo?: string; home?: () => void }) {
  const client = useClient();
  const state = useEngineState();
  const wide = useWide();
  const [sheet, setSheet] = useState<'devices' | 'settings' | null>(null);
  const [banner, setBanner] = useState('');
  const [dismissed, setDismissed] = useState<typeof shared>(null);
  const tray = shared && shared !== dismissed ? shared : null;
  const invited = useRef(false);
  const close = useCallback(() => setSheet(null), []);

  // An invite link (#c=CODE) adds that device once.
  useEffect(() => {
    if (!state || invited.current || !invite) return;
    invited.current = true;
    const code = normalizeCode(invite);
    if (!code || code === state.me.code) return;
    void client
      .call('addDevice', code, undefined, keyOf(invite))
      .then(() => setBanner(`Connecting to ${formatCode(code)}…`))
      .catch((e) => setBanner(e instanceof Error ? e.message : String(e)));
    history.replaceState(null, '', location.pathname + location.search);
  }, [state, invite, client]);

  useEffect(() => {
    const pending = state?.transfers.filter((t) => t.status === 'requested').length ?? 0;
    const active = state?.transfers.find((t) => t.status === 'active');
    document.title = pending ? `(${pending}) DropKiwi` : active && active.total ? `${Math.floor((active.done / active.total) * 100)}% DropKiwi` : 'DropKiwi';
  }, [state]);

  const paired = !!state?.devices.some((d) => d.paired);
  const online = state?.devices.filter((d) => d.paired && d.online).length ?? 0;
  // Wide screen with devices: the page is exactly the screen's height and the two columns scroll inside.
  const fit = wide && paired && !!state;
  const hasAlerts = !!state && (!!banner || !!tray || state.transfers.some((t) => t.status === 'requested') || state.devices.some((d) => !d.paired && d.online));

  return (
    <div className="min-h-[100dvh] bg-alt dark:bg-page">
      <SiteHeader home={home}>
        {/* Before a device is connected, the Connect panel already shows the code and the status. */}
        {state && paired && <MyCodeButton state={state} />}
        {state && paired && <span className="sm:hidden"><StatusChip me={state.me} /></span>}
        {state && paired && (
          <button
            type="button"
            onClick={() => setSheet('devices')}
            className="inline-flex h-9 items-center gap-2 rounded-[9px] border border-line bg-surface px-3 text-sm font-medium text-fg transition-colors hover:border-line-strong hover:bg-alt focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <MonitorSmartphone size={16} strokeWidth={2} className="text-muted" />
            <span className="hidden sm:inline">Devices</span>
            <span className="rounded-md bg-alt px-1.5 text-xs tabular-nums text-muted">{online}/{state.devices.filter((d) => d.paired).length}</span>
          </button>
        )}
        {/* Only the extension has options of its own; on the website everything lives where it is used. */}
        {client.kind === 'extension' && (
          <IconButton label="Extension settings" onClick={() => setSheet('settings')}>
            <Cog size={17} strokeWidth={2} />
          </IconButton>
        )}
      </SiteHeader>

      <main className={`wrap pb-28 pt-6 sm:pt-8 lg:pb-8 ${fit ? 'flex h-[max(680px,calc(100dvh-61px))] flex-col !py-6' : ''}`}>
        {!state ? (
          <div className="grid min-h-[60vh] place-items-center">
            <Loader />
          </div>
        ) : (
          <div className={fit ? 'flex min-h-0 flex-1 flex-col gap-5' : 'space-y-5'}>
            {!paired && (
              <div className="shrink-0 pt-2">
                <h1 className="text-[clamp(1.7rem,2.6vw,2.3rem)] font-semibold leading-[1.1] tracking-[-0.035em] text-fg">Send in two steps</h1>
              </div>
            )}
            {hasAlerts && (
              <div className="shrink-0 space-y-3">
                {banner && (
                  <Panel className="!p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[15px] text-fg">{banner}</span>
                      <TextButton onClick={() => setBanner('')}>OK</TextButton>
                    </div>
                  </Panel>
                )}
                {tray && <SharedTray state={state} items={tray.items} text={tray.text} onDone={() => setDismissed(shared)} />}
                <Requests state={state} />
                <PairRequests state={state} />
              </div>
            )}
            {/* One layout before and after connecting, so what was added in Send stays put when a device connects.
                Before: Send (step 1) and Connect (step 2). After: Send and Activity. Phones: one column, Send first. */}
            <div className={`grid grid-cols-1 gap-5 ${paired ? 'xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]' : 'lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]'} ${fit ? 'min-h-0 flex-1' : ''}`}>
              <div className="min-h-0 min-w-0">
                <SendPanel state={state} initialFiles={initialFiles} initialTo={initialTo} className={fit ? 'h-full' : 'lg:h-full'} scroll={fit} onAddDevice={() => setSheet('devices')} />
              </div>
              <div className="min-h-0 min-w-0 space-y-5">
                {paired ? (
                  <RecentPanel state={state} className={fit ? 'h-full' : ''} scroll={fit} />
                ) : (
                  <>
                    <ConnectPanel state={state} />
                    {state.transfers.length > 0 && <RecentPanel state={state} />}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {state && (
        <>
          <Sheet open={sheet === 'devices'} onClose={close} title="Devices" subtitle="Your saved devices and this one">
            <DevicesBody state={state} />
          </Sheet>
          <Sheet open={sheet === 'settings'} onClose={close} title="Extension settings">
            <SettingsPanel state={state} />
          </Sheet>
        </>
      )}
      <Celebration />
      <ConnectionIsland state={state} />
    </div>
  );
}
