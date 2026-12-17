import { Check, Copy, Laptop, Smartphone, Zap } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { Device, Me } from '../../core/types';
import { IconButton, Status } from './components';

/** The mark: a violet tile with a white bolt, in the same 3D style as the buttons. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-lg border-2 border-ink bg-violet text-white shadow-brut-sm" style={{ width: size, height: size }}>
      <Zap size={Math.round(size * 0.55)} strokeWidth={2.4} fill="currentColor" />
    </span>
  );
}

export function Logo({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <div className="flex items-center gap-2.5">
      <Mark size={size === 'lg' ? 32 : 28} />
      <span className={`${size === 'lg' ? 'text-xl' : 'text-lg'} font-extrabold tracking-[-0.03em] text-gray-900`}>Sharely</span>
    </div>
  );
}

export function StatusChip({ me }: { me: Me }) {
  const map = {
    online: { tone: 'ok' as const, text: 'Online' },
    starting: { tone: 'muted' as const, text: 'Connecting…' },
    offline: { tone: 'bad' as const, text: 'Offline' },
    error: { tone: 'bad' as const, text: 'Not connected' },
  }[me.status];
  return (
    <span title={me.error || undefined}>
      <Status tone={map.tone}>{map.text}</Status>
    </span>
  );
}

export function DeviceIcon({ platform, size = 18 }: { platform: string; size?: number }) {
  return /android|ios|iphone|ipad/i.test(platform) ? <Smartphone size={size} strokeWidth={1.8} /> : <Laptop size={size} strokeWidth={1.8} />;
}

export const deviceLabel = (d: Device) => d.alias || d.name || 'Device';

export function CopyButton({ text, label = 'Copy', className = 'h-9 w-9' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={done ? 'Copied' : label}
      className={className}
      onClick={() => {
        void copyText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
    >
      {done ? <Check size={15} strokeWidth={2.5} className="text-emerald-600" /> : <Copy size={15} strokeWidth={2} />}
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

export function Qr({ text, size = 160 }: { text: string; size?: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    if (!text) return;
    void QRCode.toDataURL(text, { margin: 1, width: size * 2, color: { dark: '#111111', light: '#ffffff' }, errorCorrectionLevel: 'M' }).then(
      (u) => alive && setUrl(u),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [text, size]);
  return (
    <div className="shrink-0 rounded-lg border border-gray-200 bg-white p-2" style={{ width: size + 18, height: size + 18 }}>
      {url && <img src={url} alt="QR code with this device's code" width={size} height={size} className="block" />}
    </div>
  );
}
