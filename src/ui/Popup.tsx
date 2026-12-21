import { Check, FilePlus2, Link2, Maximize2, MonitorSmartphone } from 'lucide-react';
import { useState } from 'react';
import { Celebration } from './Celebration';
import { ConnectionIsland, isAsked, isLinked } from './Connection';
import { Loader, Logo, StatusChip } from './bits';
import { useClient, useEngineState } from './client';
import { FOCUS, IconButton } from './components';
import { useLocation } from './location';
import { DeviceMap, starsOf } from './DeviceMap';
import { AddDevice, MyCard, NearbyList, PairRequests } from './Devices';
import { itemsFromDrop, textFromDrop } from './files';
import { followMoved } from './follow';
import { useDialog } from './Dialog';
import { ElsewhereNotice } from './Elsewhere';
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

export function Popup() {
  const client = useClient();
  const dialog = useDialog();
  const state = useEngineState();
  // null: nobody has chosen yet, so a device that is alone is chosen.
  const [picks, setPicks] = useState<string[] | null>(null);
  const [sent, setSent] = useState(false);
  const devices = state?.devices.filter((d) => d.paired) ?? [];
  const linked = devices.filter(isLinked);
  useLocation(state, client);
  if (!state) {
    return (
      <main className="grid h-72 place-items-center bg-page">
        <Loader />
      </main>
    );
  }
  if (state.elsewhere) return <ElsewhereNotice compact />;
  const only = linked.length === 1 ? linked : devices.length === 1 ? devices : [];
  const ready = devices.filter((d) => !isAsked(d));
  const codes = ready.map((d) => d.code).filter((c) => (picks ?? only.map((d) => d.code)).includes(c));
  const toggle = (code: string) => setPicks(codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code]);
  const sendLink = async () => {
    const tab = await client.currentTab?.();
    if (!tab?.url) return;
    const { url } = tab;
    const to = await followMoved(client, state.devices, codes, dialog.confirm);
    await Promise.all(to.map((c) => client.call('sendText', c, url)));
    setSent(true);
    setTimeout(() => setSent(false), 2200);
  };
  const active = state.transfers.filter(isActive);
  const recent = state.transfers.filter((t) => !isActive(t) && t.status !== 'requested').slice(0, 3);

  return (
    <main className="glass-page w-full">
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
        <Requests state={state} />
        <PairRequests state={state} />

        {!devices.length && <MyCard state={state} />}

        <section>
          <SectionTitle>{devices.length ? 'Send to' : 'Connect a device'}</SectionTitle>
          {devices.length ? (
            <>
              <div className="h-[268px]">
                <DeviceMap
                  stars={starsOf(state)}
                  chosen={codes}
                  onMe={() => client.openApp?.()}
                  onLocate={state.settings.location ? undefined : () => client.openApp?.()}
                  onAll={setPicks}
                  onTap={(s) => {
                    if (s.kind !== 'nearby') return toggle(s.code);
                    void client.call('addDevice', s.code, s.name);
                    setPicks([...codes, s.code]);
                  }}
                  onDropOn={(s, dt) => {
                    if (s.kind === 'nearby') return;
                    const text = dt.files.length ? '' : textFromDrop(dt);
                    const items = dt.files.length ? itemsFromDrop(dt) : null;
                    void followMoved(client, state.devices, [s.code], dialog.confirm).then(async ([to = s.code]) => {
                      if (items) await client.sendFiles(to, await items);
                      else if (text) await client.call('sendText', to, text);
                    });
                  }}
                />
              </div>
              <p className="mt-2 text-center text-[12.5px] text-muted">{codes.length ? 'You can also drop files on a device.' : 'Tap one or more devices.'}</p>
            </>
          ) : (
            <div>
              <p className="mb-3 text-sm text-muted">Open DropKiwi on your other computer or phone and type its code here.</p>
              <AddDevice autoFocus />
            </div>
          )}
        </section>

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


        {!devices.length && state.nearby.length > 0 && (
          <section>
            <NearbyList state={state} compact />
          </section>
        )}

        {devices.length > 0 && (
          <button type="button" className={`card3d card3d-tap flex w-full items-center gap-3 px-4 py-3 text-left ${FOCUS}`} onClick={() => client.openApp?.('devices')}>
            <MonitorSmartphone size={20} strokeWidth={2} className="shrink-0 text-primary" />
            <span className="flex-1 text-[15px] font-semibold text-fg">Add or remove devices</span>
          </button>
        )}
        {devices.length > 0 && <MyCard state={state} />}
      </div>
      {/* Always in reach: the popup is at most 600 px high and scrolls. */}
      <footer className="sticky bottom-0 z-30 border-t border-line bg-page px-4 py-3">
        {devices.length ? (
              <div className="flex gap-2.5">
                <button type="button" disabled={!codes.length} className={`btn btn-primary flex-1 !h-11 !px-3 ${FOCUS}`} onClick={() => client.openApp?.(codes.join(','))}>
                  <FilePlus2 size={16} strokeWidth={2} /> {codes.length > 1 ? `Send to ${codes.length} devices` : 'Send files'}
                </button>
                <button type="button" disabled={!codes.length} className={`btn flex-1 !h-11 !px-3 ${FOCUS}`} onClick={() => void sendLink()}>
                  {sent ? <Check size={16} strokeWidth={2.6} className="text-emerald-600" /> : <Link2 size={16} strokeWidth={2} />} {sent ? 'Link sent' : 'Send this page'}
                </button>
              </div>
        ) : (
          <button type="button" className="btn btn-primary btn-block" onClick={() => client.openApp?.()}>
            Open DropKiwi
          </button>
        )}
      </footer>
      <Celebration />
      <ConnectionIsland state={state} />
    </main>
  );
}
