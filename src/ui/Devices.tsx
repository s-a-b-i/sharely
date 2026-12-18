import { ChevronRight, Laptop, Link2, MonitorSmartphone, Pencil, Plus, QrCode, Radar, ScanLine, Trash2, Zap } from 'lucide-react';
import { useState } from 'react';
import { formatCode, inviteLink, keyOf, normalizeCode, qrText } from '../core/codes';
import { DEFAULT_SITE } from '../core/site';
import { platformName, timeAgo } from '../core/format';
import type { Device, EngineState } from '../core/types';
import { useClient } from './client';
import { CopyButton, DeviceIcon, deviceLabel, Qr } from './bits';
import { Button, Hint, IconButton, Panel, Status, TextButton, TextInput } from './components';
import { useDialog } from './Dialog';
import { canScan, Scanner } from './Scanner';

/** The website's address, as far as this device knows it. */
function siteFor(state: EngineState): string {
  // A website address from Settings wins. Otherwise the website points at itself, and the extension at the Hopdrop site.
  return state.settings.webUrl || (state.host === 'web' ? location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '') : DEFAULT_SITE);
}

function MeStatus({ state }: { state: EngineState }) {
  if (state.me.status === 'online') return <Status tone="ok" dot>Online</Status>;
  return <Status dot tone={state.me.status === 'starting' ? 'muted' : 'bad'}>{state.me.status === 'starting' ? 'Connecting…' : 'Not connected'}</Status>;
}

export function AddDevice({ onAdded, autoFocus = false }: { onAdded?: (d: Device) => void; autoFocus?: boolean }) {
  const client = useClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const submit = async (input = code) => {
    setError('');
    if (!normalizeCode(input)) return setError('A code has 8 letters and numbers, like K7QM-2XPA.');
    try {
      const d = await client.call('addDevice', input, undefined, keyOf(input));
      setCode('');
      onAdded?.(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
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
        <Button tone="violet" type="submit" className="shrink-0">
          Add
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
      {error && <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}

function CodeBlock({ state, qrOpen = false }: { state: EngineState; qrOpen?: boolean }) {
  const dialog = useDialog();
  const link = inviteLink(siteFor(state), state.me.code);
  const qr = qrText(siteFor(state), state.me.code, state.me.key ?? '');
  const code = formatCode(state.me.code);
  const showQr = () =>
    void dialog.show({
      title: 'Scan to connect',
      message: link ? 'Point a phone camera at this code. It opens Hopdrop there and connects to this device.' : 'Scan it from Hopdrop on the other device.',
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
          <Hint className="text-xs">{link ? 'Point a phone camera at this to open Hopdrop there and connect to this device.' : 'Scan it from Hopdrop on the other device.'}</Hint>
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
    <div className={compact ? '' : 'rounded-xl border border-line bg-alt p-4'}>
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-fg">
        <Radar size={16} strokeWidth={2} className="text-primary" /> Nearby on your network
      </div>
      <ul className="divide-y divide-line">
        {state.nearby.map((d) => (
          <li key={d.code} className="flex items-center gap-3 py-2.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface text-muted">
              <DeviceIcon platform={d.platform} />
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
      <Hint className="mt-1 text-xs">The other device gets a request to accept. Nothing is sent before that.</Hint>
    </div>
  );
}

/** First run: nothing is paired yet, so connecting is the whole screen. */
export function ConnectFirst({ state }: { state: EngineState }) {
  return (
    <Panel className="xl:col-span-12" icon={<Link2 size={22} strokeWidth={2} />} title="Connect your first device" subtitle="Open Hopdrop on your other computer or phone. Devices on the same Wi-Fi show up below; anywhere else, use the code. You only do this once.">
      {state.nearby.length > 0 && (
        <div className="mb-5">
          <NearbyList state={state} />
        </div>
      )}
      <div className="grid overflow-hidden rounded-xl border border-line md:grid-cols-2">
        <div className="border-b border-line p-5 md:border-b-0 md:border-r">
          <div className="mb-3 flex items-center justify-between gap-2 text-sm font-semibold text-fg">
            Code of this device
            <MeStatus state={state} />
          </div>
          <CodeBlock state={state} qrOpen />
          {state.me.error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{state.me.error}</p>}
        </div>
        <div className="p-5">
          <div className="mb-3 text-sm font-semibold text-fg">Code of the other device</div>
          <AddDevice />
          <Hint className="mt-3 text-xs">The other device then shows a request; once it is accepted, both remember each other.</Hint>
        </div>
      </div>
    </Panel>
  );
}

/** Devices that added you but you have not added back. */
export function PairRequests({ state }: { state: EngineState }) {
  const client = useClient();
  const list = state.devices.filter((d) => !d.paired && d.online);
  if (!list.length) return null;
  return (
    <>
      {list.map((d) => (
        <Panel key={d.code} tone="attention" className="!p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-muted">
              <DeviceIcon platform={d.platform} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-fg">{d.name} wants to connect</div>
              <div className="truncate text-xs text-muted">{d.platform || formatCode(d.code)}</div>
            </div>
            <TextButton className="text-muted" onClick={() => void client.call('removeDevice', d.code)}>
              Ignore
            </TextButton>
            <Button tone="violet" onClick={() => void client.call('addDevice', d.code, d.name)}>
              Add
            </Button>
          </div>
        </Panel>
      ))}
    </>
  );
}

function DeviceRow({ d }: { d: Device }) {
  const client = useClient();
  const dialog = useDialog();
  return (
    <li className="card3d flex items-center gap-3 p-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-alt text-muted">
        <DeviceIcon platform={d.platform} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-bold text-fg">{deviceLabel(d)}</div>
        {/* Status and browser on one line keeps the card compact. */}
        <div className="flex min-w-0 items-center gap-2 [&>span:first-child]:shrink-0">
          {d.online ? (
            <Status tone="ok" dot>
              {d.pairedBack ? 'Online' : 'Online, not added you yet'}
            </Status>
          ) : (
            <Status tone="muted" dot>
              {d.lastSeen ? `Seen ${timeAgo(d.lastSeen)}` : 'Not seen yet'}
            </Status>
          )}
          {d.platform && <span className="min-w-0 truncate text-[13.5px] text-muted">{d.platform}</span>}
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
  const [adding, setAdding] = useState(false);
  const paired = state.devices.filter((d) => d.paired);
  return (
    <>
      <ul className="space-y-3 pb-1">
        {paired.map((d) => (
          <DeviceRow key={d.code} d={d} />
        ))}
      </ul>
      {state.nearby.length > 0 && (
        <div className="card3d mt-4 p-3.5">
          <NearbyList state={state} compact />
        </div>
      )}
      <div className="mt-3">
        {adding ? (
          <>
            <div className="mb-2 text-sm font-semibold text-fg">Code of the other device</div>
            <AddDevice autoFocus onAdded={() => setAdding(false)} />
            <TextButton className="mt-3 text-muted" onClick={() => setAdding(false)}>
              Cancel
            </TextButton>
          </>
        ) : (
          <TextButton className="inline-flex items-center gap-1.5" onClick={() => setAdding(true)}>
            <Plus size={15} strokeWidth={2.2} /> Add a device
          </TextButton>
        )}
      </div>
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
          .confirm({ title: 'Make a new code?', message: 'Devices that saved the current code will have to add this device again.', confirmLabel: 'Make new code' })
          .then((yes) => {
            if (yes) void client.call('newCode');
          });
      }}
    >
      New code
    </TextButton>
  );
}

/** This device's name, platform, status and code (with copy and QR), in one card. */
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

export function DeviceList({ state }: { state: EngineState }) {
  return (
    <Panel icon={<MonitorSmartphone size={22} strokeWidth={2} />} title="Devices" subtitle="Your saved devices">
      <DeviceListBody state={state} />
    </Panel>
  );
}

export function ThisDevice({ state }: { state: EngineState }) {
  return (
    <Panel icon={<Laptop size={22} strokeWidth={2} />} title="This device" subtitle="Other devices add it with this code" action={<NewCodeButton />}>
      <ThisDeviceBody state={state} />
    </Panel>
  );
}

const TIPS_WEB = [
  'Devices on the same Wi-Fi appear under Nearby. No code needed.',
  'Drop a whole folder; it arrives with its subfolders.',
  'Paste a link in Send to open it on your other device.',
  'On a phone, add Hopdrop to your home screen.',
  'A dropped connection picks up where it stopped.',
];
const TIPS_EXTENSION = [
  'Drop files on a device in the toolbar popup to send them.',
  'Right-click an image, link or text and choose Send to device.',
  'Files keep arriving in the background, even with this page closed.',
  'Devices on the same Wi-Fi appear under Nearby. No code needed.',
  'A dropped connection picks up where it stopped.',
];

/** A small rotating tip at the bottom of the Devices column. */
function TipCard({ host }: { host: 'web' | 'extension' }) {
  const tips = host === 'extension' ? TIPS_EXTENSION : TIPS_WEB;
  const [i, setI] = useState(0);
  return (
    <div className="card3d mt-5 flex items-center gap-3 !border-primary/30 !bg-primary-soft p-3.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-surface text-primary">
        <Zap size={18} strokeWidth={2.2} fill="currentColor" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-bold text-fg">Tip</div>
        <p className="mt-0.5 text-[13.5px] leading-snug text-muted">{tips[i % tips.length]}</p>
      </div>
      <button
        type="button"
        aria-label="Next tip"
        title="Next tip"
        onClick={() => setI((n) => n + 1)}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-primary hover:bg-surface"
      >
        <ChevronRight size={18} strokeWidth={2.2} />
      </button>
    </div>
  );
}

/** Devices and This device in one column: your devices on top, this device's code below. */
export function DevicesPanel({ state, className = '', scroll = false }: { state: EngineState; className?: string; scroll?: boolean }) {
  return (
    <Panel icon={<MonitorSmartphone size={22} strokeWidth={2} />} title="Devices" subtitle="Your devices and this one" className={className} scroll={scroll}>
      <h3 className="mb-3 text-[15px] font-bold text-fg">My devices</h3>
      <DeviceListBody state={state} />
      <div className="mt-5 pb-1">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-fg">This device</h3>
          <NewCodeButton />
        </div>
        <ThisDeviceBody state={state} />
      </div>
      {/* Fills the space at the bottom of the column with something useful. */}
      <div className="mt-auto pb-1">
        <TipCard host={state.host} />
      </div>
    </Panel>
  );
}
