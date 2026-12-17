import { QrCode, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { formatCode, inviteLink } from '../core/codes';
import type { EngineState } from '../core/types';
import { CopyButton, Qr, StatusChip } from './bits';
import { useClient } from './client';
import { Card, IconButton, Tag } from './components';

export function MeCard({ state, compact = false }: { state: EngineState; compact?: boolean }) {
  const client = useClient();
  const [qr, setQr] = useState(!compact);
  // On the website, invite links point at the site itself; the extension uses the address from Settings.
  const site = state.settings.webUrl || (state.host === 'web' ? location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '') : '');
  const link = inviteLink(site, state.me.code);
  const code = formatCode(state.me.code);
  return (
    <section>
      <Tag tone="violet">This device</Tag>
      <Card>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-extrabold">{state.me.name}</div>
            <div className="mt-0.5 text-xs font-medium opacity-70">Others add this device with its code</div>
          </div>
          <StatusChip me={state.me} />
        </div>
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1 select-all rounded-lg border-2 border-ink bg-sun px-3 py-2 text-center font-mono text-2xl font-extrabold tracking-[0.2em] text-black shadow-brut-sm" aria-label="Your device code">
            {code}
          </div>
          <CopyButton text={link ?? code} label={link ? 'Copy invite link' : 'Copy code'} className="h-11 w-11" />
          {compact && (
            <IconButton label="Show QR code" className="h-11 w-11" onClick={() => setQr((q) => !q)}>
              <QrCode size={17} strokeWidth={2.6} />
            </IconButton>
          )}
        </div>
        {state.me.error && <p className="mt-2 rounded-lg border-2 border-ink bg-coral px-2 py-1.5 text-xs font-bold text-white">{state.me.error}</p>}
        {qr && (
          <div className="mt-3 flex items-center gap-3">
            <Qr text={link ?? state.me.code} size={compact ? 120 : 140} />
            <div className="min-w-0 text-xs font-medium leading-relaxed opacity-80">
              {link ? (
                <>Scan with a phone camera to open Sharely and connect to this device.</>
              ) : (
                <>Scan from the Sharely app or website on another device. Set your website address in Settings to make this QR open it directly.</>
              )}
              <button
                type="button"
                className="mt-2 flex items-center gap-1 font-extrabold underline decoration-2 underline-offset-2"
                onClick={() => {
                  if (confirm('Make a new code for this device? Devices that saved the old code will have to add it again.')) void client.call('newCode');
                }}
              >
                <RefreshCw size={12} strokeWidth={3} /> New code
              </button>
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}
