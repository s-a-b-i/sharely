import { ArrowLeft, Download, Info, Settings as Cog } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatCode, normalizeCode } from '../../core/codes';
import { formatBytes } from '../../core/format';
import type { OutItem } from '../../core/engine';
import { useClient, useEngineState } from '../../ui/client';
import { navigate } from '../nav';
import { Logo, StatusChip, ThemeToggle } from './bits';
import { IconButton, Panel, TextButton } from './components';
import { ConnectFirst, DeviceList, PairRequests, ThisDevice } from './Devices';
import { SendPanel } from './Send';
import { SettingsPanel } from './SettingsPanel';
import { SharedTray } from './SharedTray';
import { Requests, TransferList } from './Transfers';

/** Sticky header shared by the app and the home page (same height and width as DoItAll). */
export function SiteHeader({ children, home }: { children?: React.ReactNode; home: () => void }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-page/90 backdrop-blur-md">
      <div className="wrap flex h-16 items-center gap-6">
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
        <div className="ml-auto flex items-center gap-2.5">{children}</div>
      </div>
    </header>
  );
}

/**
 * The website's app page. Wide screens: Send (8 columns) with Devices and This device beside it (4 columns),
 * Activity across the full width below. Phones: one column in the order Send, Activity, Devices, This device.
 */
export function AppPage({ invite, shared, initialFiles, home }: { invite?: string; shared?: { items: OutItem[]; text: string } | null; initialFiles?: OutItem[]; home: () => void }) {
  const client = useClient();
  const state = useEngineState();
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
      .call('addDevice', code)
      .then(() => setBanner(`Added device ${formatCode(code)}. It shows as online once Hopdrop is open on it.`))
      .catch((e) => setBanner(e instanceof Error ? e.message : String(e)));
    history.replaceState(null, '', location.pathname + location.search);
  }, [state, invite, client]);

  useEffect(() => {
    const pending = state?.transfers.filter((t) => t.status === 'requested').length ?? 0;
    const active = state?.transfers.find((t) => t.status === 'active');
    document.title = pending ? `(${pending}) Hopdrop` : active && active.total ? `${Math.floor((active.done / active.total) * 100)}% Hopdrop` : 'Hopdrop';
  }, [state]);

  const paired = !!state?.devices.some((d) => d.paired);
  const hasAlerts = !!state && (!!banner || !!tray || state.transfers.some((t) => t.status === 'requested') || state.devices.some((d) => !d.paired && d.online));

  return (
    <div className="min-h-screen bg-alt dark:bg-page">
      <SiteHeader home={home}>
        {state && <StatusChip me={state.me} />}
        <a
          href="/download"
          onClick={(e) => {
            e.preventDefault();
            navigate('/download');
          }}
          className="btn btn-sm hidden sm:inline-flex"
        >
          <Download size={16} strokeWidth={2} /> Get the app
        </a>
        <a
          href="/download"
          aria-label="Get the app"
          title="Get the app"
          onClick={(e) => {
            e.preventDefault();
            navigate('/download');
          }}
          className="hbtn sm:hidden"
        >
          <Download size={17} strokeWidth={2} />
        </a>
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

      <main className="wrap py-6 sm:py-8">
        {!state ? (
          <div className="grid min-h-[60vh] place-items-center text-muted">Starting…</div>
        ) : view === 'settings' ? (
          <div className="mx-auto max-w-2xl">
            <h1 className="mb-6 text-[2rem] font-extrabold tracking-[-0.035em]">Settings</h1>
            <SettingsPanel state={state} />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {hasAlerts && (
              <div className="space-y-3 lg:col-span-12">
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
              <>
                <div className="min-w-0 lg:col-span-8">
                  <SendPanel state={state} initialFiles={initialFiles} />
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
                {initialFiles && initialFiles.length > 0 && (
                  <Panel className="!p-4 lg:col-span-12" tone="attention">
                    <p className="text-[15px] text-fg">
                      <span className="font-bold">
                        {initialFiles.length === 1 ? initialFiles[0]?.file.name : `${initialFiles.length} files`} ({formatBytes(initialFiles.reduce((a, i) => a + i.file.size, 0))})
                      </span>{' '}
                      {initialFiles.length === 1 ? 'is' : 'are'} ready to send. Connect a device below and {initialFiles.length === 1 ? 'it appears' : 'they appear'} in Send.
                    </p>
                  </Panel>
                )}
                <ConnectFirst state={state} />
                {state.transfers.length > 0 && (
                  <div className="min-w-0 lg:col-span-12">
                    <TransferList state={state} />
                  </div>
                )}
              </>
            )}
            <p className="flex items-start gap-2 text-sm leading-relaxed text-muted lg:col-span-12">
              <Info size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
              Keep this page open while files are moving. They go straight between your devices and are never uploaded anywhere.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
