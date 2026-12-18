import { Check, Copy, Laptop, Moon, Smartphone, Sun } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { Device, Me } from '../core/types';
import { IconButton, Status } from './components';

/**
 * The Hopdrop mark: a white drop with an arrow (a file landing) at the end of a hopping trail of dots, on a violet
 * tile with a glossy top and a darker bottom edge. Same geometry as the PNG icons (scripts/make-icons.mjs).
 */
export function Mark({ size = 30 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  const dots = size <= 18 ? [[16.2, 14.8, 3.4]] : [[8.6, 33.5, 1.8], [10.4, 23.6, 2.3], [16.2, 14.8, 2.8]];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className="shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b6dff" />
          <stop offset="1" stopColor="#4c2fdc" />
        </linearGradient>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="11" fill="#3a1fae" />
      <rect x="2" y="2" width="44" height="41.4" rx="11" fill={`url(#f${id})`} />
      <rect x="2" y="2" width="44" height="41.4" rx="11" fill={`url(#g${id})`} />
      <g fill="#3a1fae" opacity="0.45" transform="translate(0 1.3)">
        <path d="M29 8.5 L38.37 23.74 A11 11 0 1 1 19.63 23.74 Z" />
        {dots.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r} />
        ))}
      </g>
      <path d="M29 8.5 L38.37 23.74 A11 11 0 1 1 19.63 23.74 Z" fill="#fff" />
      {dots.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill="#fff" />
      ))}
      <path d="M27.45 21.5 H30.55 V27.2 H34.4 L29 34.6 L23.6 27.2 H27.45 Z" fill="#5a3ce4" />
    </svg>
  );
}

/** Loading screen: the mark hops while Hopdrop starts. */
export function Loader({ text = 'Starting Hopdrop' }: { text?: string }) {
  return (
    <div className="loader flex flex-col items-center" role="status" aria-live="polite">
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
export function Qr({ text, size = 160, alt = "QR code with this device's code" }: { text: string; size?: number; alt?: string }) {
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
      {url && <img src={url} alt={alt} width={size} height={size} className="block" />}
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

/** Screens that get the large animations. The extension popup and phones are always below this. */
const LARGE = '(min-width: 1024px) and (min-height: 620px)';

export function useLargeScreen() {
  const [large, setLarge] = useState(() => typeof matchMedia === 'function' && matchMedia(LARGE).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(LARGE);
    const on = () => setLarge(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return large;
}
