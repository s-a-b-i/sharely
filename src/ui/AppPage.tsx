import { Settings as Cog } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatCode, normalizeCode } from '../core/codes';
import type { OutItem } from '../core/engine';
import { Activity } from './Activity';
import { Loader, Logo, StatusChip } from './bits';
import { Celebration } from './Celebration';
import { useClient, useEngineState } from './client';
import { FOCUS, IconButton, Panel, TextButton } from './components';
import { ConnectionIsland, isLinked } from './Connection';
import { AddDevice, DevicesBody, MyCard, PairRequests, PlaceRequest, Quick, ShareCode, wantsPlace } from './Devices';
import { useDialog } from './Dialog';
import { SettingsPanel } from './SettingsPanel';
import { Share, type Held } from './Share';
import { Sheet } from './Sheet';
import { useLocation } from './location';
import { Requests } from './Transfers';
import { ElsewhereNotice } from './Elsewhere';

/** The home page's sections, as in its own header. */
function SiteLinks() {
  return (
    <nav className="mx-auto hidden items-center gap-1 lg:flex" aria-label="DropKiwi">
      {[
        ['/#features', 'Why DropKiwi'],
        ['/#how', 'How it works'],
        ['/#download', 'Get the app'],
      ].map(([href, label]) => (
        <a key={href} href={href} className={`rounded-full px-4 py-2 text-[0.9rem] text-fg/70 transition-colors hover:bg-black/[0.04] hover:text-fg ${FOCUS}`}>
          {label}
        </a>
      ))}
    </nav>
  );
}

/** Sticky header shared by the app and the home page (same height and width as DoItAll). */
export function SiteHeader({ children, home }: { children?: React.ReactNode; home?: () => void }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-page/75 backdrop-blur-xl">
      <div className="wrap flex h-[60px] items-center lg:h-[68px] gap-3 sm:gap-6">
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
        {home && <SiteLinks />}
        <div className="ml-auto flex items-center gap-2 lg:ml-0">{children}</div>
      </div>
    </header>
  );
}

/**
 * The sharing page, all of it on one screen: the words, this device's code and the pile of files on
 * the left, the radar with your devices on the right. On phones they are below each other and the radar takes the room that is left.
 */
export function AppPage({ invite, shared, initialFiles, initialTo, home }: { invite?: string; shared?: Held | null; initialFiles?: OutItem[]; initialTo?: string; home?: () => void }) {
  const client = useClient();
  const state = useEngineState();
  const dialog = useDialog();
  const [sheet, setSheet] = useState<'devices' | 'settings' | null>(() => (initialTo === 'devices' ? 'devices' : null));
  /** The extension's popup opened this page to add or remove devices. */
  const manage = initialTo === 'devices';
  const [banner, setBanner] = useState('');
  const [dialed, setDialed] = useState('');
  const [dismissed, setDismissed] = useState<typeof shared>(null);
  const tray = shared && shared !== dismissed ? shared : null;
  useLocation(state, client);
  const invited = useRef(false);
  const codeOpen = useRef(false);
  const close = useCallback(() => setSheet(null), []);

  // An invite link (#c=CODE) adds that device once, after this device is online (reach() needs it to ask the other one).
  useEffect(() => {
    if (!state || invited.current || !invite || state.me.status !== 'online') return;
    invited.current = true;
    const code = normalizeCode(invite);
    if (!code || code === state.me.code) return;
    void client
      .call('reach', code)
      .then(() => setDialed(code))
      .catch((e) => setBanner(e instanceof Error ? e.message : String(e)));
    history.replaceState(null, '', location.pathname + location.search);
  }, [state, invite, client]);

  useEffect(() => {
    const pending = state?.transfers.filter((t) => t.status === 'requested').length ?? 0;
    const active = state?.transfers.find((t) => t.status === 'active');
    document.title = pending ? `(${pending}) DropKiwi` : active && active.total ? `${Math.floor((active.done / active.total) * 100)}% DropKiwi` : 'DropKiwi';
  }, [state]);

  const mine = state?.devices.filter((d) => d.paired) ?? [];
  const paired = mine.length > 0;
  const online = mine.filter(isLinked).length;
  const showCode = () => {
    if (!state) return;
    codeOpen.current = true;
    void dialog
      .show({ title: state.me.name, message: 'Scan with a phone camera, or type the code on your other device. You then accept it here.', body: <ShareCode state={state} /> })
      .then(() => (codeOpen.current = false));
  };
  // Once something connects, the pop-up with the code has done its job.
  const before = useRef(online);
  useEffect(() => {
    if (online > before.current && codeOpen.current) dialog.close();
    before.current = online;
  }, [online, dialog]);
  // Once the other device answers, the page itself says what it is waiting for.
  const connecting = dialed && !state?.devices.some((d) => d.code === dialed && (d.online || !d.paired)) ? `Connecting to ${formatCode(dialed)}…` : '';
  const note = banner || connecting;
  // (The website itself shows its own notice: there the engine never reports this.)
  if (state?.elsewhere) return <ElsewhereNotice />;
  const hasAlerts = !!state && (!!note || state.transfers.some((t) => t.status === 'requested') || state.devices.some((d) => !d.paired && d.online && (d.pairedBack || d.declined)) || !!wantsPlace(state));

  return (
    <div className="glass-page min-h-[100dvh] overflow-clip">
      <SiteHeader home={home}>
        {state && state.me.status !== 'online' && <StatusChip me={state.me} />}
        {/* With devices, Settings is beside "Add a device". */}
        {!paired && (
          <IconButton label="Settings" onClick={() => setSheet('settings')}>
            <Cog size={17} strokeWidth={2} />
          </IconButton>
        )}
      </SiteHeader>

      {/* Questions lie over the page, so they never push it around. */}
      {hasAlerts && state && (
        <div className="pointer-events-none fixed inset-x-0 top-[76px] z-[45] flex justify-center px-4">
          <div className="pointer-events-auto w-full max-w-[560px] space-y-3">
            {note && (
              <Panel className="!p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[15px] text-fg">{note}</span>
                  <TextButton onClick={() => {
                      setBanner('');
                      setDialed('');
                    }}>OK</TextButton>
                </div>
              </Panel>
            )}
            <Requests state={state} />
            <PairRequests state={state} />
            <PlaceRequest state={state} onError={setBanner} />
          </div>
        </div>
      )}

      {!state ? (
        <main className="wrap grid min-h-[70vh] place-items-center">
          <Loader />
        </main>
      ) : (
        <main className="one-screen wrap">
          <Share
            state={state}
            initial={initialFiles}
            shared={tray}
            onShared={() => setDismissed(shared)}
            initialTo={manage ? undefined : initialTo}
            onDevices={() => setSheet('devices')}
            onSettings={() => setSheet('settings')}
            onCode={showCode}
            card={
              !paired && (
                <div className="mx-auto mt-5 w-full max-w-[440px] lg:mx-0 lg:mt-7">
                  <MyCard state={state} />
                  <div className="mt-6">
                    <h2 className="mb-2.5 px-1 text-[15px] font-semibold text-fg">Or type the code of the other device</h2>
                    <AddDevice />
                  </div>
                </div>
              )
            }
            quick={paired && <Quick state={state} onCode={showCode} onDevices={() => setSheet('devices')} />}
            files={state.transfers.length > 0 ? <Activity state={state} /> : null}
          />
        </main>
      )}

      {state && (
        <>
          <Sheet open={sheet === 'devices'} onClose={close} title="Devices" subtitle={mine.length ? `${online} of ${mine.length} connected` : 'Nothing connected yet'}>
            <DevicesBody state={state} />
          </Sheet>
          <Sheet open={sheet === 'settings'} onClose={close} title="Settings">
            <SettingsPanel state={state} />
          </Sheet>
        </>
      )}
      <Celebration />
      <ConnectionIsland state={state} />
    </div>
  );
}
