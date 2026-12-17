import { Check, Copy, Laptop, Smartphone, Zap } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { Device, Me } from '../core/types';
import { Chip, IconButton } from './components';

export function Logo({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const box = size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';
  return (
    <div className="flex items-center gap-2.5">
      <span className={`grid ${box} place-items-center rounded-lg border-2 border-ink bg-beam text-ink shadow-brut-sm`}>
        <Zap size={size === 'lg' ? 20 : 17} strokeWidth={2.8} />
      </span>
      <h1 className={`${size === 'lg' ? 'text-xl' : 'text-base'} font-extrabold uppercase tracking-tight`}>Sharely</h1>
    </div>
  );
}

export function StatusChip({ me }: { me: Me }) {
  const map = {
    online: { tone: 'mint' as const, text: 'ONLINE' },
    starting: { tone: 'sun' as const, text: 'CONNECTING' },
    offline: { tone: 'coral' as const, text: 'OFFLINE' },
    error: { tone: 'coral' as const, text: 'ERROR' },
  }[me.status];
  return (
    <Chip tone={map.tone} title={me.error || (me.status === 'online' ? 'Ready to send and receive' : 'Connecting to the network')}>
      {map.text}
    </Chip>
  );
}

export function DeviceIcon({ platform, size = 16 }: { platform: string; size?: number }) {
  return /android|ios|iphone|ipad/i.test(platform) ? <Smartphone size={size} strokeWidth={2.6} /> : <Laptop size={size} strokeWidth={2.6} />;
}

export const deviceLabel = (d: Device) => d.alias || d.name || 'Device';

export function CopyButton({ text, label = 'Copy', className = 'h-8 w-8' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={done ? 'Copied' : label}
      className={className}
      tone={done ? 'mint' : 'card'}
      onClick={() => {
        void copyText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
    >
      {done ? <Check size={15} strokeWidth={3} /> : <Copy size={15} strokeWidth={2.6} />}
    </IconButton>
  );
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

export function Qr({ text, size = 168 }: { text: string; size?: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    if (!text) return;
    void QRCode.toDataURL(text, { margin: 1, width: size * 2, color: { dark: '#111111', light: '#ffffff' }, errorCorrectionLevel: 'M' }).then((u) => alive && setUrl(u), () => undefined);
    return () => {
      alive = false;
    };
  }, [text, size]);
  return (
    <div className="inline-block shrink-0 rounded-xl border-2 border-ink bg-white p-1.5 shadow-brut-sm" style={{ width: size + 16, height: size + 16 }}>
      {url && <img src={url} alt="QR code" width={size} height={size} className="block" />}
    </div>
  );
}
