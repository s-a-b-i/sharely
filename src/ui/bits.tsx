import { Check, Copy, Laptop, Smartphone, Tablet, Tv, Watch } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Device, Me } from '../core/types';
import { IconButton, Status } from './components';

/** The kiwi in a 48 x 48 box, same drawing as scripts/make-icons.mjs and the boot screen in src/web/index.html.
 * Each leg ends in a bird foot: two toes forward and one back, flat on the ground. Legs are separate groups so the
 * loader can walk them. */
function KiwiShape({ walk = false }: { walk?: boolean }) {
  const leg = (x: number, y: number, ax: number, ay: number, cls: string) => (
    <g className={walk ? cls : undefined} style={walk ? { transformOrigin: `${x}px ${y}px` } : undefined}>
      <path d={`M${x} ${y} L${ax} ${ay}`} stroke="#4a2bd0" strokeWidth="2.3" strokeLinecap="round" fill="none" />
      <path d={`M${ax} ${ay} l4.4 1.4 M${ax} ${ay} l2.2 1.9 M${ax} ${ay} l-2.1 1.4`} stroke="#4a2bd0" strokeWidth="1.7" strokeLinecap="round" fill="none" />
    </g>
  );
  return (
    <>
      {leg(17.5, 33, 16.8, 39.4, 'kiwi-leg kiwi-leg-a')}
      {leg(24, 33.6, 24.4, 39.8, 'kiwi-leg kiwi-leg-b')}
      <g className={walk ? 'kiwi-body' : undefined}>
        <ellipse cx="20.5" cy="25.5" rx="13" ry="10" fill="#6c4cf5" />
        <circle cx="32.5" cy="19.5" r="5.6" fill="#6c4cf5" />
        <path d="M37.2 21.4 Q41.6 24.6 42.8 32.4" stroke="#6c4cf5" strokeWidth="2.3" strokeLinecap="round" fill="none" />
        <circle cx="34.3" cy="18.3" r="1.15" fill="#fff" />
      </g>
    </>
  );
}

/** The DropKiwi logo: the kiwi bird in the brand violet. */
export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="4 6 42 38" className="shrink-0" aria-hidden="true">
      <KiwiShape />
    </svg>
  );
}

/** The kiwi walking on a moving ground line: the page loader. Reduced motion: it stands still. */
export function KiwiWalk({ size = 96 }: { size?: number }) {
  return (
    <div className="kiwi-walk relative" style={{ width: size * 1.5 }} aria-hidden="true">
      <svg width={size} height={size} viewBox="4 6 42 38" className="mx-auto block overflow-visible">
        <KiwiShape walk />
      </svg>
      <div className="kiwi-ground w-full" />
    </div>
  );
}

/** The name, set as "dropkiwi" with a violet drop for the dot of the first i. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-baseline font-extrabold tracking-[-0.045em] text-fg ${className}`} aria-label="DropKiwi" role="img">
      <span aria-hidden="true">dropk</span>
      <span aria-hidden="true" className="relative">
        {'\u0131'}
        <svg viewBox="0 0 10 13" className="absolute left-1/2 top-[0.02em] h-[0.36em] -translate-x-1/2" aria-hidden="true">
          <path d="M5 0.5 C5 0.5 9.4 5.6 9.4 8.3 A4.4 4.4 0 0 1 0.6 8.3 C0.6 5.6 5 0.5 5 0.5Z" fill="#6c4cf5" />
        </svg>
      </span>
      <span aria-hidden="true">wi</span>
    </span>
  );
}

export function Loader({ text = 'Starting DropKiwi' }: { text?: string }) {
  return (
    <div className="loader flex flex-col items-center" role="status" aria-live="polite">
      <KiwiWalk size={76} />
      <Wordmark className="mt-5 text-[1.4rem]" />
      <div className="mt-1 text-[15px] text-muted">{text}…</div>
    </div>
  );
}

export function Logo({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Mark size={size === 'lg' ? 34 : 28} />
      <Wordmark className={size === 'lg' ? 'text-[1.3rem]' : 'text-[1.1rem]'} />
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
      <Status tone={map.tone}>
        {map.text}
      </Status>
    </span>
  );
}

/** The picture of a device from the platform it reports, the same as deviceIcon in the Flutter app. */
export function DeviceIcon({ platform, size = 18 }: { platform: string; size?: number }) {
  const Icon = /android tv|google tv|\btv\b/i.test(platform)
    ? Tv
    : /wear ?os|watch/i.test(platform)
      ? Watch
      : /ipad|tablet/i.test(platform)
        ? Tablet
        : /android|ios|iphone/i.test(platform)
          ? Smartphone
          : Laptop;
  return <Icon size={size} strokeWidth={1.9} />;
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
