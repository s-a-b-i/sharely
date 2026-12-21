import { MapPin, Pencil, Plus, QrCode, ScanLine, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatCode, inviteLink, normalizeCode, qrText } from '../core/codes';
import { DEFAULT_SITE } from '../core/site';
import { platformName } from '../core/format';
import type { Device, EngineState } from '../core/types';
import { useClient } from './client';
import { CopyButton, DeviceIcon, deviceLabel, Qr } from './bits';
import { Button, Hint, IconButton, Panel, Status, TextButton, TextInput, FOCUS } from './components';
import { useDialog } from './Dialog';
import { turnOnLocation } from './location';
import { stateOf } from './status';
import { Rise } from './Rise';
import { canScan, Scanner } from './Scanner';

/** The website's address, as far as this device knows it. */
function siteFor(state: EngineState): string {
  // A website address from Settings wins. Otherwise the website points at itself, and the extension at the DropKiwi site.
  return state.settings.webUrl || (state.host === 'web' && !import.meta.env.DEV ? location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '') : DEFAULT_SITE);
}

function MeStatus({ state }: { state: EngineState }) {
  if (state.me.status === 'online') return <Status tone="ok">Online</Status>;
  return <Status tone={state.me.status === 'starting' ? 'muted' : 'bad'}>{state.me.status === 'starting' ? 'Connecting…' : 'Not connected'}</Status>;
}

export function AddDevice({ onAdded, autoFocus = false }: { onAdded?: (d: Device) => void; autoFocus?: boolean }) {
  const client = useClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [looking, setLooking] = useState(false);
  const submit = async (input = code) => {
    if (looking) return;
    setError('');
    if (!normalizeCode(input)) return setError('A code has 8 letters and numbers, like K7QM-2XPA.');
    setLooking(true);
    try {
      // Saved only once a device with this code answers, so a mistyped code is not kept.
      const d = await client.call('reach', input);
      setCode('');
      onAdded?.(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLooking(false);
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex gap-2">
        <TextInput
          autoFocus={autoFocus}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="For example K7QM-2XPA"
          aria-label="Device code"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          className="font-mono uppercase placeholder:font-display placeholder:normal-case"
          maxLength={200}
        />
        <Button tone="violet" type="submit" disabled={looking} className="!h-11 shrink-0 !px-5">
          {looking ? 'Looking…' : 'Add'}
        </Button>
      </div>
      {canScan() && (
        <Button type="button" className="mt-3 w-full" onClick={() => setScanning(true)}>
          <ScanLine size={17} strokeWidth={2} /> Scan a QR code
        </Button>
      )}
      {scanning && (
        <Scanner
          onClose={() => setScanning(false)}
          onFound={(text) => {
            setScanning(false);
            void submit(text);
          }}
        />
      )}
      {looking && <p className="mt-1.5 text-xs text-muted" aria-live="polite">Looking for that device. Keep DropKiwi open on it.</p>}
      {error && <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}

function CodeBlock({ state, qrOpen = false }: { state: EngineState; qrOpen?: boolean }) {
  const dialog = useDialog();
  const link = inviteLink(siteFor(state), state.me.code);
  const qr = qrText(siteFor(state), state.me.code);
  const code = formatCode(state.me.code);
  const showQr = () =>
    void dialog.show({
      title: 'Scan to connect',
      message: link ? 'Point a phone camera at this code. It opens DropKiwi there, and you accept it here.' : 'Scan it from DropKiwi on the other device.',
      body: (
        <div className="flex flex-col items-center gap-4 py-2">
          <Qr text={qr} size={220} />
          <div className="font-mono text-2xl font-semibold tracking-[0.16em] text-fg">{code}</div>
        </div>
      ),
    });
  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="field flex h-12 min-w-0 flex-1 select-all items-center justify-center overflow-hidden whitespace-nowrap !bg-alt !px-2 font-mono text-[clamp(1rem,1.6vw,1.3rem)] font-semibold tracking-[0.1em]" aria-label="Your device code">
          {code}
        </div>
        <CopyButton text={link ?? code} label={link ? 'Copy invite link' : 'Copy code'} className="!h-12 !w-12" />
        <IconButton label="Show QR code" className="!h-12 !w-12" onClick={showQr}>
          <QrCode size={18} strokeWidth={2} />
        </IconButton>
      </div>
      {qrOpen && (
        <div className="mt-4 flex items-center gap-4">
          <Qr text={qr} size={128} />
          <Hint className="text-xs">{link ? 'Point a phone camera at this to open DropKiwi there, then accept it here.' : 'Scan it from DropKiwi on the other device.'}</Hint>
        </div>
      )}
    </div>
  );
}

/** Devices on the same network that are not in your list: one tap sends them a connect request. */
export function NearbyList({ state, compact = false }: { state: EngineState; compact?: boolean }) {
  const client = useClient();
  const [asked, setAsked] = useState<string[]>([]);
  if (!state.settings.discoverable || !state.nearby.length) return null;
  return (
    <div className={compact ? '' : 'border-b border-line pb-5'}>
      <div className="mb-1 text-[15px] font-bold text-fg">
        Nearby on your network
      </div>
      <ul className="mt-2 space-y-3">
        {state.nearby.map((d) => (
          <li key={d.code} className="card3d flex items-center gap-3 py-3 pl-4 pr-3">
            <span className="shrink-0 text-muted">
              <DeviceIcon platform={d.platform} size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-bold text-fg">{d.name}</div>
              <div className="truncate text-[13px] text-muted">{d.platform || formatCode(d.code)}</div>
            </div>
            <Button
              tone="violet"
              disabled={asked.includes(d.code)}
              onClick={() => {
                setAsked((a) => [...a, d.code]);
                void client.call('addDevice', d.code, d.name);
              }}
            >
              {asked.includes(d.code) ? 'Asked' : 'Connect'}
            </Button>
          </li>
        ))}
      </ul>
      <Hint className="mt-3 text-xs">The other device gets a request to accept. Nothing is sent before that.</Hint>
    </div>
  );
}

/** This device: its QR code for a phone camera, and the code to type. */
export function MyCard({ state }: { state: EngineState }) {
  const code = formatCode(state.me.code);
  return (
    <section className="card3d p-3">
      <div className="flex items-center gap-3.5">
        <Qr text={qrText(siteFor(state), state.me.code)} size={104} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-bold text-fg">{state.me.name}</div>
          <div className="mt-0.5 text-[12.5px] leading-snug text-muted">Scan with a phone camera, then accept it here.</div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="select-all whitespace-nowrap font-mono text-[17px] font-semibold tracking-[0.04em] text-fg" aria-label="Your device code">
              {code}
            </span>
            <CopyButton text={inviteLink(siteFor(state), state.me.code) ?? code} label="Copy invite link" className="!h-9 !w-9" />
          </div>
        </div>
      </div>
      {state.me.error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{state.me.error}</p>}
    </section>
  );
}

/** This device's code and the saved devices, side by side on the sharing page. Both open the full thing. */
export function Quick({ state, onCode, onDevices }: { state: EngineState; onCode: () => void; onDevices: () => void }) {
  const mine = state.devices.filter((d) => d.paired);
  const linked = mine.filter((d) => d.online && d.pairedBack);
  const code = formatCode(state.me.code);
  const card = `card3d card3d-tap flex min-w-0 items-center gap-3 px-3.5 py-2.5 text-left lg:gap-3.5 lg:p-3 ${FOCUS}`;
  return (
    <div className="quick">
      <button type="button" className={card} onClick={onCode} aria-label={`Your code ${code}. Show the QR code`}>
        <QrCode size={22} strokeWidth={2} className="shrink-0 text-primary lg:hidden" />
        <span className="hidden shrink-0 lg:block">
          <Qr text={qrText(siteFor(state), state.me.code)} size={56} />
        </span>
        <span className="min-w-0">
          <span className="block text-[14px] font-bold text-fg">Your code</span>
          <span className="block truncate font-mono text-[12px] font-semibold text-muted lg:text-[13px]">{code}</span>
        </span>
      </button>
      <button type="button" data-devices className={card} onClick={onDevices}>
        <span className="quick-stack">
          {(linked.length ? linked : mine).slice(0, 3).map((x) => (
            <span key={x.code} className={linked.includes(x) ? 'quick-on' : ''}>
              <DeviceIcon platform={x.platform} size={15} />
            </span>
          ))}
        </span>
        <span className="min-w-0">
          <span className="block text-[14px] font-bold text-fg">Devices</span>
          <span className="block truncate text-[12px] font-semibold text-muted lg:text-[13px]">
            {linked.length} of {mine.length} online
          </span>
        </span>
      </button>
    </div>
  );
}

/** Big QR, the code, and copy: the body of the pop-up behind the middle of the radar. */
export function ShareCode({ state, size = 208 }: { state: EngineState; size?: number }) {
  const link = inviteLink(siteFor(state), state.me.code);
  const qr = qrText(siteFor(state), state.me.code);
  const code = formatCode(state.me.code);
  return (
    <div className="flex flex-col items-center gap-4">
      <Qr text={qr} size={size} />
      <div className="flex w-full max-w-[300px] items-center gap-2">
        <div className="field flex h-11 min-w-0 flex-1 select-all items-center justify-center !bg-alt font-mono text-lg font-medium tracking-[0.14em]" aria-label="Your device code">
          {code}
        </div>
        <CopyButton text={link ?? code} label={link ? 'Copy invite link' : 'Copy code'} className="!h-11 !w-11" />
      </div>
    </div>
  );
}

/**
 * Devices that want to connect. Scanning the code or tapping this device nearby only asks: nothing is connected before
 * somebody accepts here. One question at a time in front of everything; closed without an answer it waits on the page.
 */
export function PairRequests({ state }: { state: EngineState }) {
  const client = useClient();
  const [later, setLater] = useState<string[]>([]);
  const asking = state.devices.filter((d) => !d.paired && d.online && d.pairedBack);
  const now = asking.find((d) => !later.includes(d.code));
  const answer = (d: Device, yes: boolean) => void (yes ? client.call('addDevice', d.code, d.name) : client.call('removeDevice', d.code));
  return (
    <>
      {state.devices
        .filter((d) => d.declined && d.online)
        .map((d) => (
          <Panel key={d.code} tone="attention" className="!p-4">
            <div className="flex items-center justify-between gap-3" data-declined>
              <span className="min-w-0 text-[15px] text-fg">{d.name} declined</span>
              <TextButton onClick={() => answer(d, false)}>OK</TextButton>
            </div>
          </Panel>
        ))}
      {asking
        .filter((d) => d !== now)
        .map((d) => (
          <Panel key={d.code} tone="attention" className="!p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-muted">
                <DeviceIcon platform={d.platform} />
              </span>
              <div className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">{d.name} wants to connect</div>
              <TextButton className="text-muted" onClick={() => answer(d, false)}>
                Decline
              </TextButton>
              <Button tone="violet" onClick={() => answer(d, true)}>
                Accept
              </Button>
            </div>
          </Panel>
        ))}
      {now && (
        <Rise key={now.code} title="Connect this device?" subtitle="Accept only a device that you know." onClose={() => setLater((l) => [...l, now.code])}>
          {() => (
            <div data-asks>
              <div className="card3d flex items-center gap-4 p-4">
                <span className="shrink-0 text-primary">
                  <DeviceIcon platform={now.platform} size={30} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[17px] font-bold text-fg">{now.name} wants to connect</div>
                  <div className="truncate text-sm text-muted">{now.platform || formatCode(now.code)}</div>
                </div>
              </div>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <Button className="!h-12" onClick={() => answer(now, false)}>
                  Decline
                </Button>
                <Button tone="violet" className="!h-12" onClick={() => answer(now, true)}>
                  Accept
                </Button>
              </div>
            </div>
          )}
        </Rise>
      )}
    </>
  );
}

/** A connected device shows how far away it is: offers to do the same, once. Both sides have to, or neither sees it. */
export function PlaceRequest({ state, onError }: { state: EngineState; onError: (text: string) => void }) {
  const client = useClient();
  const [no, setNo] = useState(() => localStorage.getItem(PLACE_NO) === '1');
  const d = wantsPlace(state);
  if (!d || no) return null;
  return (
    <Panel tone="attention" className="!p-4">
      <div className="flex flex-wrap items-center gap-3" data-place-ask>
        <MapPin size={20} strokeWidth={2} className="shrink-0 text-primary" />
        <div className="min-w-0 flex-1 basis-[70%] sm:basis-0">
          <div className="text-sm font-semibold text-fg">{deviceLabel(d)} wants to see how far away you are</div>
          <div className="text-xs text-muted">Your connected devices then see your distance. It never goes to a server.</div>
        </div>
        <TextButton
          className="ml-auto text-muted"
          onClick={() => {
            localStorage.setItem(PLACE_NO, '1');
            setNo(true);
          }}
        >
          Not now
        </TextButton>
        <Button tone="violet" onClick={() => void turnOnLocation(client).then(onError)}>
          Share
        </Button>
      </div>
    </Panel>
  );
}
const PLACE_NO = 'hopdrop:place-no';
/** The device that shares its place while this one does not. */
export const wantsPlace = (state: EngineState) => (state.settings.location ? undefined : state.devices.find((d) => d.paired && d.pairedBack && d.online && d.place));

function DeviceRow({ d, state }: { d: Device; state: EngineState }) {
  const client = useClient();
  const dialog = useDialog();
  const now = stateOf(d, state.me);
  return (
    <li className="card3d flex items-center gap-3.5 py-3 pl-4 pr-3">
      <span className="shrink-0 text-muted">
        <DeviceIcon platform={d.platform} size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-bold text-fg">{deviceLabel(d)}</div>
        <div className="min-w-0">
          <Status tone={now.state === 'connected' ? 'ok' : now.state === 'asked' || now.state === 'blocked' ? 'warn' : 'muted'}>
            <span className="whitespace-normal">{now.long}</span>
          </Status>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <IconButton
          label={`Rename ${deviceLabel(d)}`}
          onClick={() =>
            void dialog
              .prompt({ title: 'Rename device', label: 'Name', value: deviceLabel(d), maxLength: 60, confirmLabel: 'Save', message: 'Only you see this name.' })
              .then((name) => {
                if (name !== null) void client.call('renameDevice', d.code, name);
              })
          }
        >
          <Pencil size={15} strokeWidth={2} />
        </IconButton>
        <IconButton
          label={`Remove ${deviceLabel(d)}`}
          onClick={() =>
            void dialog
              .confirm({ title: `Remove ${deviceLabel(d)}?`, message: 'It disappears from your list. You can add it again later with its code or from Nearby.', confirmLabel: 'Remove', danger: true })
              .then((yes) => {
                if (yes) void client.call('removeDevice', d.code);
              })
          }
        >
          <Trash2 size={15} strokeWidth={2} />
        </IconButton>
      </div>
    </li>
  );
}

/** Saved devices, nearby devices and "Add a device". */
function DeviceListBody({ state }: { state: EngineState }) {
  const client = useClient();
  const dialog = useDialog();
  const [adding, setAdding] = useState(false);
  const paired = state.devices.filter((d) => d.paired).sort((a, b) => Number(b.online) - Number(a.online));
  const gone = paired.filter((d) => stateOf(d).state === 'offline');
  return (
    <>
      {adding ? (
        <div className="card3d mb-5 p-4">
          <div className="mb-2 text-sm font-semibold text-fg">Code of the other device</div>
          <AddDevice autoFocus onAdded={() => setAdding(false)} />
          <TextButton className="mt-3 text-muted" onClick={() => setAdding(false)}>
            Cancel
          </TextButton>
        </div>
      ) : (
        <Button tone="violet" className="mb-5 w-full !h-12" onClick={() => setAdding(true)}>
          <Plus size={18} strokeWidth={2.4} /> Add a device
        </Button>
      )}
      <ul className="space-y-3.5">
        {paired.map((d) => (
          <DeviceRow key={d.code} d={d} state={state} />
        ))}
      </ul>
      {gone.length > 1 && (
        <TextButton
          className="mt-4 text-muted"
          onClick={() =>
            void dialog
              .confirm({ title: `Remove ${gone.length} offline devices?`, message: 'They disappear from your list. You can add them again later.', confirmLabel: 'Remove', danger: true })
              .then((yes) => yes && gone.forEach((d) => void client.call('removeDevice', d.code)))
          }
        >
          Remove all {gone.length} offline devices
        </TextButton>
      )}
      {state.nearby.length > 0 && (
        <div className="mt-6 border-t border-line pt-5">
          <NearbyList state={state} compact />
        </div>
      )}
    </>
  );
}

function NewCodeButton() {
  const client = useClient();
  const dialog = useDialog();
  return (
    <TextButton
      className="text-muted"
      onClick={() => {
        void dialog
          .confirm({ title: 'Make a new code?', message: 'Devices that saved this one switch to the new code by themselves the next time it reaches them. Others have to add it again.', confirmLabel: 'Make new code' })
          .then((yes) => {
            if (yes) void client.call('newCode');
          });
      }}
    >
      New code
    </TextButton>
  );
}

/** This device's name, platform, status and code (with copy and QR). */
function ThisDeviceBody({ state }: { state: EngineState }) {
  return (
    <div className="card3d p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-base font-bold text-fg">{state.me.name}</div>
          <div className="truncate text-[13.5px] text-muted">{platformName()}</div>
        </div>
        <MeStatus state={state} />
      </div>
      <CodeBlock state={state} />
      {state.me.error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{state.me.error}</p>}
    </div>
  );
}

/** Devices sheet: your saved devices (rename, remove, add), nearby ones, and this device's code. */
export function DevicesBody({ state }: { state: EngineState }) {
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold text-fg">My devices</h3>
      <DeviceListBody state={state} />
      <div className="mt-8 border-t border-line pt-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-fg">This device</h3>
          <NewCodeButton />
        </div>
        <ThisDeviceBody state={state} />
      </div>
    </div>
  );
}
