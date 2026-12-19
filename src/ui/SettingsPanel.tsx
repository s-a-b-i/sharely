import { useState } from 'react';
import type { EngineState, Settings } from '../core/types';
import { useClient } from './client';
import { Button, Field, INPUT, Row, SettingsGroup, Switch, TextInput } from './components';

/** Text setting saved when the field loses focus (or on Enter). */
function TextSetting({ value, onSave, ...rest }: { value: string; onSave: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextInput
      {...rest}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      onBlur={() => {
        if (draft !== null && draft !== value) onSave(draft);
        setDraft(null);
      }}
    />
  );
}

/** The extension's own options (notifications, Downloads folder, page images, website address). The website has none. */
export function SettingsPanel({ state }: { state: EngineState }) {
  const client = useClient();
  const s = state.settings;
  const [permission, setPermission] = useState('');
  const update = (patch: Partial<Settings>) => void client.call('updateSettings', patch);

  return (
    <div className="space-y-7">
      <SettingsGroup title="Extension">
        <Row title="Notifications" hint="When something arrives or needs your OK.">
          <Switch label="Notifications" checked={s.notifications} onChange={(notifications) => update({ notifications })} />
        </Row>
        <Field title="Folder inside Downloads" hint={`Received files go to Downloads/${s.folder || ''}`}>
          <TextSetting value={s.folder} maxLength={60} aria-label="Folder" placeholder="Empty: straight into Downloads" onSave={(folder) => update({ folder })} />
        </Field>
        <Row title="Send page images as files" hint={permission || 'From the right-click menu. Without this, some sites only let DropKiwi send the image link.'}>
          <Button onClick={() => void chrome.permissions.request({ origins: ['<all_urls>'] }).then((ok) => setPermission(ok ? 'Allowed.' : 'Not allowed.'))}>Allow</Button>
        </Row>
        <Field title="Your DropKiwi website" hint="Optional. When set, QR codes and invite links open it, so a phone can connect by scanning.">
          <TextSetting value={s.webUrl} placeholder="https://dropkiwi.example.com" aria-label="Website address" onSave={(webUrl) => update({ webUrl: webUrl.trim() })} />
        </Field>
      </SettingsGroup>
    </div>
  );
}

/** Connection server, TURN/STUN and nearby service: only for people who run their own servers. */
export function NetworkSettings({ state }: { state: EngineState }) {
  const client = useClient();
  const s = state.settings;
  const [ice, setIce] = useState<string | null>(null);
  const update = (patch: Partial<Settings>) => void client.call('updateSettings', patch);
  return (
    <SettingsGroup title="Network">
      <Field
        title="Connection server"
        hint="Only helps devices find each other; files never pass through it. Empty = the free public PeerJS server. All your devices must use the same one. Run your own with: bun run signal"
      >
        <div className="grid grid-cols-[1fr_5rem] gap-2">
          <TextSetting value={s.signalHost} placeholder="0.peerjs.com" aria-label="Server host" onSave={(signalHost) => update({ signalHost: signalHost.trim() })} />
          <TextSetting value={String(s.signalPort)} inputMode="numeric" aria-label="Server port" onSave={(v) => update({ signalPort: Number(v) || 443 })} />
          <TextSetting value={s.signalPath} placeholder="/" aria-label="Server path" onSave={(signalPath) => update({ signalPath: signalPath.trim() || '/' })} />
          <TextSetting value={s.signalKey} placeholder="peerjs" aria-label="Server key" onSave={(signalKey) => update({ signalKey: signalKey.trim() || 'peerjs' })} />
        </div>
      </Field>
      <Row title="Secure (wss / https)">
        <Switch label="Secure" checked={s.signalSecure} onChange={(signalSecure) => update({ signalSecure })} />
      </Row>
      <Field
        title="TURN / STUN servers"
        hint="One per line: stun:host:port or turn:host:port|user|password. Add a TURN server if two devices on strict networks (some mobile and office networks) cannot connect."
      >
        <textarea
          value={ice ?? s.iceServers}
          onChange={(e) => setIce(e.target.value)}
          onBlur={() => {
            if (ice !== null && ice !== s.iceServers) update({ iceServers: ice });
            setIce(null);
          }}
          rows={3}
          spellCheck={false}
          placeholder="turn:turn.example.com:3478|user|secret"
          aria-label="ICE servers"
          className={`py-2 font-mono text-xs ${INPUT}`}
        />
      </Field>
      <Field title="Nearby service" hint="Empty = the DropKiwi website. Self-host with: node server/nearby.mjs">
        <TextSetting value={s.discoveryUrl} placeholder="https://your-site/api/nearby" aria-label="Nearby service" onSave={(discoveryUrl) => update({ discoveryUrl: discoveryUrl.trim() })} />
      </Field>
    </SettingsGroup>
  );
}
