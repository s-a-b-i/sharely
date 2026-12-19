import { ArrowLeft, Info, Settings as Cog } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatCode, keyOf, normalizeCode } from '../core/codes';
import { formatBytes } from '../core/format';
import type { OutItem } from '../core/engine';
import { useClient, useEngineState } from './client';
import { Loader, Logo, StatusChip, ThemeToggle } from './bits';
import { Celebration } from './Celebration';
import { ConnectionIsland } from './Connection';
import { IconButton, Panel, TextButton } from './components';
import { ConnectFirst, DevicesPanel, PairRequests } from './Devices';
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
    <header className="sticky top-0 z-40 border-b border-line bg-page/90 backdrop-blur-md">
      <div className="wrap flex h-16 items-center gap-6">
        {!home ? (
          <Logo size="lg" />
        ) : (
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            home();
          }}
          aria-label="Hopdrop home"
          className="rounded-lg"
        >
          <Logo size="lg" />
        </a>
        )}
        <div className="ml-auto flex items-center gap-2.5">{children}</div>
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
  const [view, setView] = useState<'home' | 'settings'>('home');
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
      .call('addDevice', code, undefined, keyOf(invite))
      .then(() => setBanner(`Connecting to ${formatCode(code)}…`))
      .catch((e) => setBanner(e instanceof Error ? e.message : String(e)));
    history.replaceState(null, '', location.pathname + location.search);
  }, [state, invite, client]);

  useEffect(() => {
    const pending = state?.transfers.filter((t) => t.status === 'requested').length ?? 0;
    const active = state?.transfers.find((t) => t.status === 'active');
    document.title = pending ? `(${pending}) Hopdrop` : active && active.total ? `${Math.floor((active.done / active.total) * 100)}% Hopdrop` : 'Hopdrop';
  }, [state]);

  const paired = !!state?.devices.some((d) => d.paired);
  // Wide screen with devices: the page is exactly the screen's height and the three columns share what is left.
  const fit = wide && paired && view === 'home' && !!state;
  const hasAlerts = !!state && (!!banner || !!tray || state.transfers.some((t) => t.status === 'requested') || state.devices.some((d) => !d.paired && d.online));

  return (
    <div className="min-h-screen bg-alt dark:bg-page">
      <SiteHeader home={home}>
        {state && <StatusChip me={state.me} />}
        <ThemeToggle />
        {view === 'home' ? (
          <IconButton label="Settings" onClick={() => setView('settings')}>
            <Cog size={17} strokeWidth={2} />
          </IconButton>
        ) : (
          <IconButton label="Back" onClick={() => setView('home')}>
            <ArrowLeft size={17} strokeWidth={2} />
          </IconButton>
        )}
      </SiteHeader>

      <main className={`wrap pb-28 pt-6 sm:pt-8 lg:pb-8 ${fit ? 'flex h-[max(720px,calc(100dvh-4rem))] flex-col !py-7' : ''}`}>
        {!state ? (
          <div className="grid min-h-[60vh] place-items-center">
            <Loader />
          </div>
        ) : view === 'settings' ? (
          <div className="mx-auto max-w-2xl">
            <h1 className="mb-6 text-[2rem] font-extrabold tracking-[-0.035em]">Settings</h1>
            <SettingsPanel state={state} />
          </div>
        ) : (
          <div className={fit ? 'flex min-h-0 flex-1 flex-col gap-6' : 'space-y-6'}>
            <div className="shrink-0">
              <h1 className="text-[clamp(2rem,3.4vw,2.9rem)] font-extrabold leading-[1.08] tracking-[-0.04em] text-fg">{paired ? 'Send files to your devices' : 'Connect your devices'}</h1>
              <p className="mt-2 flex items-start gap-2 text-[1.05rem] leading-relaxed text-muted">
                <Info size={18} strokeWidth={2} className="mt-1 shrink-0" />
                {client.kind === 'extension'
                  ? 'Hopdrop keeps receiving in the background while the browser is open. Files go straight between your devices.'
                  : 'Keep this page open while files are moving. They go straight between your devices and are never uploaded.'}
              </p>
            </div>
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
            {paired ? (
              // Wide screens: Devices, Send and Recent fill the rest of the screen, all the same height, each
              // scrolling inside. Smaller screens: one column (Send, Recent, Devices) at natural height.
              <div className={`grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)] ${fit ? 'min-h-0 flex-1' : ''}`}>
                <div className="order-1 min-h-0 min-w-0 xl:order-2">
                  <SendPanel state={state} initialFiles={initialFiles} initialTo={initialTo} className={fit ? 'h-full' : ''} scroll={fit} />
                </div>
                <div className="order-3 min-h-0 min-w-0 xl:order-1">
                  <DevicesPanel state={state} className={fit ? 'h-full' : ''} scroll={fit} />
                </div>
                <div className="order-2 min-h-0 min-w-0 xl:order-3">
                  <RecentPanel state={state} className={fit ? 'h-full' : ''} scroll={fit} />
                </div>
              </div>
            ) : (
              <>
                {initialFiles && initialFiles.length > 0 && (
                  <Panel className="!p-4" tone="attention">
                    <p className="text-[15px] text-fg">
                      <span className="font-bold">
                        {initialFiles.length === 1 ? initialFiles[0]?.file.name : `${initialFiles.length} files`} ({formatBytes(initialFiles.reduce((a, i) => a + i.file.size, 0))})
                      </span>{' '}
                      {initialFiles.length === 1 ? 'is' : 'are'} ready to send. Connect a device below and {initialFiles.length === 1 ? 'it appears' : 'they appear'} in Send.
                    </p>
                  </Panel>
                )}
                <ConnectFirst state={state} />
                {state.transfers.length > 0 && <RecentPanel state={state} />}
              </>
            )}
          </div>
        )}
      </main>
      <Celebration />
      <ConnectionIsland state={state} />
    </div>
  );
}
