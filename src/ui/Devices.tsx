import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { formatCode, normalizeCode } from '../core/codes';
import { timeAgo } from '../core/format';
import type { Device, EngineState } from '../core/types';
import { DeviceIcon, deviceLabel } from './bits';
import { useClient } from './client';
import { Button, Card, Dot, IconButton, Tag, TextInput } from './components';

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
      className="space-y-1.5"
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
          placeholder="Other device's code, e.g. K7QM-2XPA"
          aria-label="Device code"
          className="font-mono uppercase placeholder:font-sans placeholder:normal-case"
          maxLength={200}
        />
        <Button tone="violet" type="submit" className="h-9 shrink-0">
          <Plus size={14} strokeWidth={2.5} /> Add
        </Button>
      </div>
      {error && <p className="text-xs text-coral">{error}</p>}
    </form>
  );
}

function DeviceRow({ d }: { d: Device }) {
  const client = useClient();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(deviceLabel(d));
  return (
    <li className="flex items-center gap-2.5 py-2 first:pt-0 last:pb-0">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-600">
        <DeviceIcon platform={d.platform} />
      </span>
      <div className="min-w-0 flex-1">
        {editing ? (
          <form
            className="flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void client.call('renameDevice', d.code, name);
              setEditing(false);
            }}
          >
            <TextInput autoFocus value={name} onChange={(e) => setName(e.target.value)} className="h-8" aria-label="Device name" maxLength={60} />
            <IconButton label="Save name" type="submit" tone="violet" className="h-8 w-8">
              <Check size={14} strokeWidth={2.5} />
            </IconButton>
          </form>
        ) : (
          <>
            <div className="flex items-center gap-1.5 truncate text-sm font-medium text-gray-900">
              <Dot on={d.online} /> <span className="truncate">{deviceLabel(d)}</span>
            </div>
            <div className="truncate text-xs text-gray-500">
              {formatCode(d.code)} · {d.online ? d.platform || 'online' : d.lastSeen ? `seen ${timeAgo(d.lastSeen)}` : 'not seen yet'}
              {!d.pairedBack && d.online && ' · has not added you'}
            </div>
          </>
        )}
      </div>
      {!editing && (
        <>
          <IconButton label="Rename" className="h-8 w-8" onClick={() => setEditing(true)}>
            <Pencil size={13} strokeWidth={2} />
          </IconButton>
          <IconButton
            label="Remove device"
            className="h-8 w-8"
            onClick={() => {
              if (confirm(`Remove ${deviceLabel(d)}?`)) void client.call('removeDevice', d.code);
            }}
          >
            <Trash2 size={13} strokeWidth={2} />
          </IconButton>
        </>
      )}
    </li>
  );
}

/** Devices that added you but you have not added back. */
export function PairRequests({ state }: { state: EngineState }) {
  const client = useClient();
  const list = state.devices.filter((d) => !d.paired && d.online);
  if (!list.length) return null;
  return (
    <section>
      <Tag>Wants to connect</Tag>
      <Card tone="highlight">
        <ul className="divide-y divide-gray-200">
          {list.map((d) => (
            <li key={d.code} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
              <DeviceIcon platform={d.platform} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-gray-900">{d.name}</div>
                <div className="text-xs text-gray-500">
                  {formatCode(d.code)} · {d.platform}
                </div>
              </div>
              <Button tone="violet" onClick={() => void client.call('addDevice', d.code, d.name)}>
                <Check size={13} strokeWidth={2.5} /> Add
              </Button>
              <IconButton label="Ignore" className="h-8 w-8" onClick={() => void client.call('removeDevice', d.code)}>
                <X size={14} strokeWidth={2.5} />
              </IconButton>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

/** Devices on the same network that are not in your list: one click sends them a connect request. */
export function NearbyDevices({ state }: { state: EngineState }) {
  const client = useClient();
  const [asked, setAsked] = useState<string[]>([]);
  if (!state.settings.discoverable || !state.nearby.length) return null;
  return (
    <section>
      <Tag>Nearby</Tag>
      <Card>
        <ul className="divide-y divide-gray-100">
          {state.nearby.map((d) => (
            <li key={d.code} className="flex items-center gap-2.5 py-2 first:pt-0 last:pb-0">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-600">
                <DeviceIcon platform={d.platform} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-gray-900">{d.name}</div>
                <div className="truncate text-xs text-gray-500">{d.platform || formatCode(d.code)}</div>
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
        <p className="mt-2 text-xs text-gray-500">On the same network. The other device gets a request to accept.</p>
      </Card>
    </section>
  );
}

export function DeviceList({ state }: { state: EngineState }) {
  const paired = state.devices.filter((d) => d.paired);
  return (
    <section>
      <Tag>My devices</Tag>
      <Card>
        {paired.length > 0 ? (
          <ul className="mb-3 divide-y divide-gray-100 border-b border-gray-100 pb-3">
            {paired.map((d) => (
              <DeviceRow key={d.code} d={d} />
            ))}
          </ul>
        ) : (
          <p className="mb-3 text-sm text-gray-500">
            Open Sharely on your other computer or phone, then type its code here. Do the same there with this device's code, or accept its request.
          </p>
        )}
        <AddDevice />
      </Card>
    </section>
  );
}
