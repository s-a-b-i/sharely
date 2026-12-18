import { Check, Copy, Laptop, Moon, Smartphone, Sun, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Device, Me } from '../core/types';
import { IconButton, Status } from './components';

/** The mark: a violet tile with a white bolt and the same glossy finish as the primary button. */
export function Mark({ size = 30 }: { size?: number }) {
  return (
    <span
      className="relative grid shrink-0 place-items-center overflow-hidden rounded-[9px] text-white"
      style={{ width: size, height: size, background: 'var(--primary)', boxShadow: '0 2px 0 var(--primary-edge), inset 0 1px 0 rgb(255 255 255 / 0.45)' }}
    >
      <Zap size={Math.round(size * 0.55)} strokeWidth={2.4} fill="currentColor" />
    </span>
  );
}

/** Loading screen: the mark hops while Hopdrop starts. */
export function Loader({ text = 'Starting Hopdrop' }: { text?: string }) {
  return (
    <div className="flex flex-col items-center" role="status" aria-live="polite">
      <div className="relative flex h-24 w-20 flex-col items-center justify-end">
        <span className="hop-mark relative z-10 origin-bottom">
          <Mark size={52} />
        </span>
        <span className="hop-shadow mt-2 h-2 w-12 rounded-[50%] bg-fg" aria-hidden="true" />
      </div>
      <div className="mt-5 text-xl font-extrabold tracking-[-0.03em] text-fg">Hopdrop</div>
      <div className="mt-1 text-[15px] text-muted">{text}…</div>
    </div>
  );
}

export function Logo({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark size={size === 'lg' ? 30 : 26} />
      <span className={`${size === 'lg' ? 'text-[1.15rem]' : 'text-base'} font-extrabold tracking-[-0.03em] text-fg`}>Hopdrop</span>
    </span>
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
      <Status tone={map.tone} dot>
        {map.text}
      </Status>
    </span>
  );
}

export function DeviceIcon({ platform, size = 18 }: { platform: string; size?: number }) {
  return /android|ios|iphone|ipad/i.test(platform) ? <Smartphone size={size} strokeWidth={1.9} /> : <Laptop size={size} strokeWidth={1.9} />;
}

export const deviceLabel = (d: Device) => d.alias || d.name || 'Device';

export function CopyButton({ text, label = 'Copy', className = '' }: { text: string; label?: string; className?: string }) {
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
      {done ? <Check size={16} strokeWidth={2.5} className="text-emerald-500" /> : <Copy size={16} strokeWidth={2} />}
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

/** QR code; the library is loaded only when a code is shown, so the home page stays small. */
export function Qr({ text, size = 160 }: { text: string; size?: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    if (!text) return;
    void import('qrcode')
      .then((m) => m.default.toDataURL(text, { margin: 1, width: size * 2, color: { dark: '#111111', light: '#ffffff' }, errorCorrectionLevel: 'M' }))
      .then(
        (u) => alive && setUrl(u),
        () => undefined,
      );
    return () => {
      alive = false;
    };
  }, [text, size]);
  return (
    <div className="shrink-0 rounded-xl border border-line bg-white p-2" style={{ width: size + 18, height: size + 18 }}>
      {url && <img src={url} alt="QR code with this device's code" width={size} height={size} className="block" />}
    </div>
  );
}

// ---------- light / dark ----------

export type Theme = 'light' | 'dark';
const THEME_KEY = 'hopdrop:theme';

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  localStorage.setItem(THEME_KEY, t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0e0f12' : '#ffffff');
}

export function ThemeToggle() {
  const [theme, setT] = useState<Theme>(currentTheme);
  return (
    <IconButton
      label={theme === 'dark' ? 'Use light mode' : 'Use dark mode'}
      onClick={() => {
        const next = theme === 'dark' ? 'light' : 'dark';
        setTheme(next);
        setT(next);
      }}
    >
      {theme === 'dark' ? <Sun size={17} strokeWidth={2} /> : <Moon size={17} strokeWidth={2} />}
    </IconButton>
  );
}
