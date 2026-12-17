import { X } from 'lucide-react';
import { useState } from 'react';
import type { OutItem } from '../../core/engine';
import { formatBytes } from '../../core/format';
import type { EngineState } from '../../core/types';
import { DeviceIcon, deviceLabel } from './bits';
import { useClient } from '../../ui/client';
import { Button, Panel } from './components';

/** Items shared into Sharely from another app (the phone's share menu): pick a device and they go. */
export function SharedTray({ state, items, text, onDone }: { state: EngineState; items: OutItem[]; text: string; onDone: () => void }) {
  const client = useClient();
  const [busy, setBusy] = useState(false);
  const targets = state.devices.filter((d) => d.paired || d.online);
  const total = items.reduce((a, i) => a + i.file.size, 0);
  const send = async (code: string) => {
    setBusy(true);
    try {
      if (items.length) await client.sendFiles(code, items);
      if (text.trim()) await client.call('sendText', code, text);
      onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel tone="attention" className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-medium text-gray-900">
            {items.length ? `Send ${items.length === 1 ? items[0]?.file.name : `${items.length} files`} (${formatBytes(total)})` : 'Send this'}
          </div>
          {text && <div className="mt-0.5 truncate text-xs text-gray-500">{text}</div>}
        </div>
        <button type="button" aria-label="Dismiss" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700" onClick={onDone}>
          <X size={16} strokeWidth={2} />
        </button>
      </div>
      {targets.length ? (
        <div className="mt-3 flex flex-wrap gap-2.5">
          {targets.map((d) => (
            <Button key={d.code} disabled={busy} onClick={() => void send(d.code)}>
              <DeviceIcon platform={d.platform} size={15} />
              To {deviceLabel(d)}
            </Button>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-sm text-gray-500">Add a device below first.</p>
      )}
    </Panel>
  );
}
