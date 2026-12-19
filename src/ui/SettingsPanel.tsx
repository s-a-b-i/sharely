import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { EngineState, Settings } from '../core/types';
import { useClient } from './client';
import { turnOnLocation } from './location';
import { Button, FOCUS, Field, INPUT, Row, SettingsGroup, Switch, TextInput } from './components';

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

export function SettingsPanel({ state }: { state: EngineState }) {
  const client = useClient();
  const s = state.settings;
  const [more, setMore] = useState(false);
  const [ice, setIce] = useState<string | null>(null);
  const [permission, setPermission] = useState('');
  const [place, setPlace] = useState('');
  const update = (patch: Partial<Settings>) => void client.call('updateSettings', patch);

  return (
    <div className="space-y-7">
      <SettingsGroup title="General">
        <Field title="This device's name" hint="What your other devices see.">
          <TextSetting value={s.deviceName} placeholder={state.me.name} maxLength={60} aria-label="Device name" onSave={(deviceName) => update({ deviceName })} />
        </Field>
        <Row title="Sounds" hint="A short chime when something arrives, is sent, asks to connect or fails.">
          <Switch label="Sounds" checked={s.sounds} onChange={(sounds) => update({ sounds })} />
        </Row>
        <Row title="Show this device to nearby devices" hint="Devices on the same network see each other and can ask to connect, without a code. They still need your OK.">
          <Switch label="Nearby" checked={s.discoverable} onChange={(discoverable) => update({ discoverable })} />
        </Row>
        <Row title="Show distances on the map" hint={place || 'Uses your location. Connected devices that also turn this on see how far apart they are. It goes straight to them, never to a server.'}>
          <Switch
            label="Location"
            checked={s.location}
            onChange={(on) => {
              setPlace('');
              if (on) void turnOnLocation(client).then(setPlace);
              else update({ location: false });
            }}
          />
        </Row>
        <Row title="Accept from my devices without asking" hint="Devices you have not added always ask first.">
          <Switch label="Auto accept" checked={s.autoAccept} onChange={(autoAccept) => update({ autoAccept })} />
        </Row>
        {state.host === 'extension' && (
          <>
            <Row title="Notifications" hint="When something arrives or needs your OK.">
              <Switch label="Notifications" checked={s.notifications} onChange={(notifications) => update({ notifications })} />
            </Row>
            <Field title="Folder inside Downloads" hint={`Received files go to Downloads/${s.folder || ''}`}>
              <TextSetting value={s.folder} maxLength={60} aria-label="Folder" placeholder="Empty: straight into Downloads" onSave={(folder) => update({ folder })} />
            </Field>
            <Row title="Send page images as files" hint={permission || 'From the right-click menu. Without this, some sites only let DropKiwi send the image link.'}>
              <Button
                onClick={() =>
                  void chrome.permissions.request({ origins: ['<all_urls>'] }).then((ok) => setPermission(ok ? 'Allowed.' : 'Not allowed.'))
                }
              >
                Allow
              </Button>
            </Row>
          </>
        )}
        {state.host === 'extension' && (
        <Field title="Your DropKiwi website" hint="Optional. When set, QR codes and invite links open it, so a phone can connect by scanning.">
          <TextSetting value={s.webUrl} placeholder="https://dropkiwi.example.com" aria-label="Website address" onSave={(webUrl) => update({ webUrl: webUrl.trim() })} />
        </Field>
        )}
      </SettingsGroup>

      <section>
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((m) => !m)}
          className={`flex w-full items-center justify-between rounded-xl border border-line bg-surface px-4 py-3 text-sm font-medium text-fg hover:bg-alt ${FOCUS}`}
        >
          Network (advanced)
          <ChevronDown size={16} strokeWidth={2} className={`transition-transform ${more ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {more && (
          <div className="mt-3">
            <SettingsGroup title="Network">
              <Field
                title="Connection server"
                hint="Only helps devices find each other; files never pass through it. Empty = the free public PeerJS server. All your devices must use the same one. Run your own with: npm run signal"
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
              <Row title="Reconnect now" hint={state.me.error || `Status: ${state.me.status}`}>
                <Button onClick={() => void client.call('reconnect')}>Reconnect</Button>
              </Row>
            </SettingsGroup>
          </div>
        )}
      </section>
      <p className="text-center text-xs text-muted">DropKiwi {state.version}. Transfers are end-to-end encrypted (WebRTC DTLS).</p>
    </div>
  );
}
