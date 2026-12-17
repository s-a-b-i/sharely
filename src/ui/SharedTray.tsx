import { Send as SendIcon, X } from 'lucide-react';
import { useState } from 'react';
import type { OutItem } from '../core/engine';
import { formatBytes } from '../core/format';
import type { EngineState } from '../core/types';
import { DeviceIcon, deviceLabel } from './bits';
import { useClient } from './client';
import { Button, Card, Dot, IconButton, Tag } from './components';

/** Items shared into Sharely from another app (phone share menu): pick a device and send. */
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
    <section>
      <Tag tone="coral">Shared with Sharely</Tag>
      <Card tone="sun">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 text-sm font-extrabold">
            {items.length > 0 && <div className="truncate">{items.length === 1 ? items[0]?.file.name : `${items.length} files`} · {formatBytes(total)}</div>}
            {text && <div className="truncate font-mono text-xs">{text}</div>}
          </div>
          <IconButton label="Dismiss" className="h-8 w-8" onClick={onDone}>
            <X size={14} strokeWidth={3} />
          </IconButton>
        </div>
        <div className="mt-2.5 text-xs font-extrabold uppercase tracking-wide opacity-70">Send to</div>
        {targets.length ? (
          <div className="mt-1.5 flex flex-wrap gap-2">
            {targets.map((d) => (
              <Button key={d.code} tone="card" disabled={busy} onClick={() => void send(d.code)}>
                <Dot on={d.online} />
                <DeviceIcon platform={d.platform} size={14} />
                {deviceLabel(d)}
                <SendIcon size={13} strokeWidth={2.8} />
              </Button>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-xs font-bold">Add a device below first.</p>
        )}
      </Card>
    </section>
  );
}
