import { QrCode, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { formatCode, inviteLink } from '../core/codes';
import type { EngineState } from '../core/types';
import { CopyButton, Qr } from './bits';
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
      <Tag>This device</Tag>
      <Card>
        <div className="truncate text-sm font-medium text-gray-900">{state.me.name}</div>
        <div className="mt-0.5 text-xs text-gray-500">Other devices add this one with its code</div>
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1 select-all rounded-lg bg-gray-50 px-3 py-2 text-center font-mono text-xl font-medium tracking-[0.15em] text-gray-900" aria-label="Your device code">
            {code}
          </div>
          <CopyButton text={link ?? code} label={link ? 'Copy invite link' : 'Copy code'} className="h-10 w-10" />
          {compact && (
            <IconButton label="Show QR code" className="h-10 w-10" onClick={() => setQr((q) => !q)}>
              <QrCode size={16} strokeWidth={2} />
            </IconButton>
          )}
        </div>
        {state.me.error && <p className="mt-2 rounded-lg bg-coral/10 px-2.5 py-1.5 text-xs text-coral">{state.me.error}</p>}
        {qr && (
          <div className="mt-3 flex items-center gap-3">
            <Qr text={link ?? state.me.code} size={compact ? 112 : 128} />
            <div className="min-w-0 text-xs leading-relaxed text-gray-500">
              {link
                ? 'Scan with a phone camera to open Sharely and connect to this device.'
                : 'Scan from Sharely on another device. Set your website address in Settings to make this QR open it directly.'}
              <button
                type="button"
                className="mt-2 flex items-center gap-1 font-medium text-gray-700 hover:text-gray-900"
                onClick={() => {
                  if (confirm('Make a new code for this device? Devices that saved the old code will have to add it again.')) void client.call('newCode');
                }}
              >
                <RefreshCw size={12} strokeWidth={2} /> New code
              </button>
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}
