import { Check, Pencil, Plus, QrCode, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatCode, inviteLink, normalizeCode } from '../../core/codes';
import { timeAgo } from '../../core/format';
import type { Device, EngineState } from '../../core/types';
import { useClient } from '../../ui/client';
import { CopyButton, DeviceIcon, deviceLabel, Qr } from './bits';
import { Button, Hint, IconButton, Panel, Status, TextButton, TextInput } from './components';

function inviteFor(state: EngineState): string | null {
  // On the website, invite links point at the site itself; a webUrl from Settings wins if set.
  const site = state.settings.webUrl || location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  return inviteLink(site, state.me.code);
}

function MeStatus({ state }: { state: EngineState }) {
  if (state.me.status === 'online') return <Status tone="ok">Online</Status>;
  return <Status tone={state.me.status === 'starting' ? 'muted' : 'bad'}>{state.me.status === 'starting' ? 'Connecting…' : 'Not connected'}</Status>;
}

export function AddDevice({ onAdded, autoFocus = false }: { onAdded?: (d: Device) => void; autoFocus?: boolean }) {
  const client = useClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const submit = async () => {
    setError('');
    if (!normalizeCode(code)) return setError('A code has 8 letters and numbers, like K7QM-2XPA.');
    try {
      const d = await client.call('addDevice', code);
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
      {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
    </form>
  );
}

function CodeBlock({ state, qrOpen = false }: { state: EngineState; qrOpen?: boolean }) {
  const [qr, setQr] = useState(qrOpen);
  const link = inviteFor(state);
  const code = formatCode(state.me.code);
  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="flex-1 select-all rounded-xl bg-gray-100 px-3 py-3 text-center font-mono text-2xl font-medium tracking-[0.14em] text-gray-900" aria-label="Your device code">
          {code}
        </div>
        <CopyButton text={link ?? code} label={link ? 'Copy invite link' : 'Copy code'} className="h-12 w-12" />
        <IconButton label={qr ? 'Hide QR code' : 'Show QR code'} className="h-12 w-12" onClick={() => setQr((q) => !q)}>
          <QrCode size={18} strokeWidth={2} />
        </IconButton>
      </div>
      {qr && (
        <div className="mt-4 flex items-center gap-4">
          <Qr text={link ?? state.me.code} size={128} />
          <Hint className="text-xs">{link ? 'Point a phone camera at this to open Sharely there and connect to this device.' : 'Scan it from Sharely on the other device.'}</Hint>
        </div>
      )}
    </div>
  );
}

/** First run: nothing is paired yet, so connecting is the whole screen. */
export function ConnectFirst({ state }: { state: EngineState }) {
  return (
    <Panel className="lg:col-span-12">
      <h2 className="text-2xl font-extrabold tracking-[-0.03em] text-gray-900 sm:text-3xl">Connect your first device</h2>
      <Hint className="mt-2 max-w-xl text-base">Open Sharely on your other computer or phone. Type its code here, or type this device's code there. You only do this once.</Hint>
      <div className="mt-6 grid overflow-hidden rounded-xl border border-gray-200 md:grid-cols-2">
        <div className="border-b border-gray-200 p-5 md:border-b-0 md:border-r">
          <div className="mb-3 flex items-center justify-between gap-2 text-sm font-semibold text-gray-900">
            Code of this device
            <MeStatus state={state} />
          </div>
          <CodeBlock state={state} qrOpen />
          {state.me.error && <p className="mt-2 text-xs text-red-600">{state.me.error}</p>}
        </div>
        <div className="p-5">
          <div className="mb-3 text-sm font-semibold text-gray-900">Code of the other device</div>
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
            <span className="text-gray-500">
              <DeviceIcon platform={d.platform} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-gray-900">{d.name} wants to connect</div>
              <div className="truncate text-xs text-gray-500">{d.platform || formatCode(d.code)}</div>
            </div>
            <TextButton className="text-gray-500" onClick={() => void client.call('removeDevice', d.code)}>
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

function DeviceRow({ d, editing }: { d: Device; editing: boolean }) {
  const client = useClient();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(deviceLabel(d));
  return (
    <li className="flex items-center gap-3 py-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-600">
        <DeviceIcon platform={d.platform} />
      </span>
      <div className="min-w-0 flex-1">
        {renaming ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void client.call('renameDevice', d.code, name);
              setRenaming(false);
            }}
          >
            <TextInput autoFocus value={name} onChange={(e) => setName(e.target.value)} className="!h-9" aria-label="Device name" maxLength={60} />
            <IconButton label="Save name" type="submit" tone="violet" className="h-9 w-9">
              <Check size={15} strokeWidth={2.5} />
            </IconButton>
          </form>
        ) : (
          <>
            <div className="truncate text-sm font-semibold text-gray-900">{deviceLabel(d)}</div>
            <div className="truncate">
              {d.online ? (
                <Status tone="ok">{d.pairedBack ? 'Online' : 'Online, has not added you yet'}</Status>
              ) : (
                <Status tone="muted">{d.lastSeen ? `Offline, seen ${timeAgo(d.lastSeen)}` : 'Not seen yet'}</Status>
              )}
            </div>
          </>
        )}
      </div>
      {editing && !renaming && (
        <div className="flex shrink-0 gap-2">
          <IconButton label="Rename" className="h-9 w-9" onClick={() => setRenaming(true)}>
            <Pencil size={14} strokeWidth={2} />
          </IconButton>
          <IconButton
            label="Remove device"
            className="h-9 w-9"
            onClick={() => {
              if (confirm(`Remove ${deviceLabel(d)}? You can add it again with its code.`)) void client.call('removeDevice', d.code);
            }}
          >
            <Trash2 size={14} strokeWidth={2} />
          </IconButton>
        </div>
      )}
    </li>
  );
}

export function DeviceList({ state }: { state: EngineState }) {
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const paired = state.devices.filter((d) => d.paired);
  return (
    <Panel title="Devices" action={<TextButton onClick={() => setEditing((e) => !e)}>{editing ? 'Done' : 'Edit'}</TextButton>}>
      <ul className="-my-3 divide-y divide-gray-100">
        {paired.map((d) => (
          <DeviceRow key={d.code} d={d} editing={editing} />
        ))}
      </ul>
      <div className="mt-4 border-t border-gray-100 pt-4">
        {adding ? (
          <>
            <div className="mb-2 text-sm font-semibold text-gray-900">Code of the other device</div>
            <AddDevice autoFocus onAdded={() => setAdding(false)} />
            <TextButton className="mt-3 text-gray-500" onClick={() => setAdding(false)}>
              Cancel
            </TextButton>
          </>
        ) : (
          <TextButton className="inline-flex items-center gap-1.5" onClick={() => setAdding(true)}>
            <Plus size={15} strokeWidth={2.2} /> Add a device
          </TextButton>
        )}
      </div>
    </Panel>
  );
}

export function ThisDevice({ state }: { state: EngineState }) {
  const client = useClient();
  return (
    <Panel
      title="This device"
      action={
        <TextButton
          className="text-gray-500"
          onClick={() => {
            if (confirm('Make a new code for this device? Devices that saved the old code will have to add it again.')) void client.call('newCode');
          }}
        >
          New code
        </TextButton>
      }
    >
      <div className="mb-3 flex items-center justify-between gap-2 text-sm text-gray-700">
        <span className="truncate">{state.me.name}</span>
        <MeStatus state={state} />
      </div>
      <CodeBlock state={state} />
      {state.me.error && <p className="mt-2 text-xs text-red-600">{state.me.error}</p>}
    </Panel>
  );
}
