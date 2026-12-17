import { Check, Copy, Laptop, Smartphone, Zap } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { Device, Me } from '../core/types';
import { Chip, IconButton } from './components';

export function Logo({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const box = size === 'lg' ? 'h-8 w-8' : 'h-7 w-7';
  return (
    <div className="flex items-center gap-2">
      <span className={`grid ${box} place-items-center rounded-lg bg-violet text-white`}>
        <Zap size={size === 'lg' ? 17 : 15} strokeWidth={2.4} />
      </span>
      <h1 className={`${size === 'lg' ? 'text-lg' : 'text-base'} font-semibold text-gray-900`}>Sharely</h1>
    </div>
  );
}

export function StatusChip({ me }: { me: Me }) {
  const map = {
    online: { tone: 'ok' as const, text: 'Online' },
    starting: { tone: 'wait' as const, text: 'Connecting' },
    offline: { tone: 'bad' as const, text: 'Offline' },
    error: { tone: 'bad' as const, text: 'Error' },
  }[me.status];
  return (
    <Chip tone={map.tone} title={me.error || (me.status === 'online' ? 'Ready to send and receive' : 'Connecting to the network')}>
      {map.text}
    </Chip>
  );
}

export function DeviceIcon({ platform, size = 16 }: { platform: string; size?: number }) {
  return /android|ios|iphone|ipad/i.test(platform) ? <Smartphone size={size} strokeWidth={2} /> : <Laptop size={size} strokeWidth={2} />;
}

export const deviceLabel = (d: Device) => d.alias || d.name || 'Device';

export function CopyButton({ text, label = 'Copy', className = 'h-8 w-8' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={done ? 'Copied' : label}
      className={className}
      tone="card"
      onClick={() => {
        void copyText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
    >
      {done ? <Check size={15} strokeWidth={2.5} className="text-mint" /> : <Copy size={15} strokeWidth={2} />}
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
    <div className="inline-block shrink-0 rounded-lg border border-gray-200 bg-white p-1.5" style={{ width: size + 14, height: size + 14 }}>
      {url && <img src={url} alt="QR code" width={size} height={size} className="block" />}
    </div>
  );
}
