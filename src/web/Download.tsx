import { ArrowRight, Download as DownloadIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { siAndroid, siApple, siGoogletv, siLinux, type SimpleIcon } from 'simple-icons';
import { Mark } from '../ui/bits';
import { FOCUS } from '../ui/components';
import { Keyboard, Laptop, Monitor, Mouse, Phone, Tablet, Tv } from './devices';
import { navigate } from './nav';

const EXTENSION_ZIP = '/dropkiwi-extension.zip';
const EASE = [0.22, 1, 0.36, 1] as const;

function go(e: React.MouseEvent) {
  e.preventDefault();
  navigate('/app');
}

function Reveal({ delay = 0, className = '', children }: { delay?: number; className?: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} initial={reduce ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.25 }} transition={{ delay, duration: 0.7, ease: EASE }}>
      {children}
    </motion.div>
  );
}

function Product({ title, text, points, action, delay }: { title: string; text: string; points: string[]; action: ReactNode; delay: number }) {
  return (
    <Reveal delay={delay} className="flex flex-col rounded-[28px] bg-white shadow-[inset_0_0_0_1px_rgb(0_0_0/0.06)]">
      <div className="flex flex-1 flex-col px-6 pb-7 pt-8 sm:px-10 sm:pb-10 sm:pt-11">
        <h3 className="text-[clamp(1.6rem,2.4vw,2.1rem)] font-semibold tracking-[-0.04em] text-fg">{title}</h3>
        <p className="mt-2 text-[1.05rem] leading-relaxed text-fg/75">{text}</p>
        <ol className="mt-6 border-t border-black/10">
          {points.map((p, i) => (
            <li key={p} className="flex items-center gap-3.5 border-b border-black/10 py-3 text-[1.02rem] text-fg/85">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-black/15 text-[0.72rem] text-fg">{i + 1}</span>
              {p}
            </li>
          ))}
        </ol>
        <div className="mt-auto pt-8">{action}</div>
      </div>
    </Reveal>
  );
}

/** A brand logo for a woken screen, in the brand's own colour. */
const mark = (icon: SimpleIcon, color = `#${icon.hex}`) => (
  <svg viewBox="0 0 24 24" className="h-full w-full" fill={color} aria-hidden="true">
    <path d={icon.path} />
  </svg>
);
const windows = (
  <svg viewBox="0 0 24 24" className="h-full w-full" fill="#0078d4" aria-hidden="true">
    <path d="M1 1h10.4v10.4H1zM12.6 1H23v10.4H12.6zM1 12.6h10.4V23H1zM12.6 12.6H23V23H12.6z" />
  </svg>
);

/**
 * A screen that sleeps (dark glass) and wakes to the device's logo when the device is hovered, focused or
 * picked by the idle cycle.
 */
function Screen({ logo, size, on }: { logo: ReactNode; size: string; on: boolean }) {
  return (
    <div className="relative h-full w-full bg-[radial-gradient(circle_at_50%_40%,#ffffff,#eeeef2)] [container-type:size]">
      {/* Default: every screen shows DropKiwi. */}
      <div className={`absolute inset-0 flex flex-col items-center justify-center gap-[4cqh] transition-opacity duration-300 group-hover:opacity-0 group-focus-visible:opacity-0 ${on ? 'opacity-0' : 'opacity-100'}`}>
        <span className="block [&>svg]:h-full [&>svg]:w-full" style={{ width: size, aspectRatio: '1' }}>
          <Mark />
        </span>
        <span className="text-[min(9cqw,10cqh)] font-medium leading-none tracking-[-0.03em] text-fg">dropkiwi</span>
      </div>
      {/* Woken: the device's own logo. */}
      <div className={`absolute inset-0 grid place-items-center transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100 ${on ? 'opacity-100' : 'opacity-0'}`}>
        <span className={`block aspect-square transition-transform duration-500 ease-out group-hover:scale-100 group-focus-visible:scale-100 motion-reduce:transition-none ${on ? 'scale-100' : 'scale-75'}`} style={{ width: size }}>
          {logo}
        </span>
      </div>
    </div>
  );
}

/** `small` places the device in the phone layout; null leaves it out there. */
type Spot = { name: string; style: CSSProperties; small: CSSProperties | null; z: number; render: (on: boolean) => ReactNode };

/**
 * The scene: every kind of device DropKiwi runs on, standing together on one table. Back row: TV and Windows PC.
 * Front: iPad, MacBook, iPhone, keyboard and mouse, an Android phone and a Linux laptop.
 */
const SCENE: Spot[] = [
  { name: 'Google TV and Android TV', z: 1, style: { left: '4%', bottom: '9%', width: '32%' }, small: { left: '1%', bottom: '38%', width: '54%' }, render: (on) => <Tv><Screen on={on} size="12%" logo={mark(siGoogletv)} /></Tv> },
  { name: 'Windows PC', z: 1, style: { left: '46%', bottom: '9%', width: '26%' }, small: { left: '55%', bottom: '38%', width: '43%' }, render: (on) => <Monitor><Screen on={on} size="11%" logo={windows} /></Monitor> },
  { name: 'iPad', z: 3, style: { left: '0%', bottom: '4%', width: '9%' }, small: { left: '0%', bottom: '3%', width: '17%' }, render: (on) => <Tablet portrait><Screen on={on} size="30%" logo={mark(siApple, '#1d1d1f')} /></Tablet> },
  { name: 'MacBook', z: 3, style: { left: '27%', bottom: '4%', width: '22%' }, small: { left: '14%', bottom: '3%', width: '40%' }, render: (on) => <Laptop deck><Screen on={on} size="14%" logo={mark(siApple, '#1d1d1f')} /></Laptop> },
  { name: 'iPhone', z: 4, style: { left: '49.5%', bottom: '2.5%', width: '5%' }, small: { left: '50%', bottom: '2%', width: '9.5%' }, render: (on) => <Phone><Screen on={on} size="38%" logo={mark(siApple, '#1d1d1f')} /></Phone> },
  { name: 'Keyboard', z: 2, style: { left: '55.5%', bottom: '3.5%', width: '14%' }, small: null, render: () => <Keyboard /> },
  { name: 'Mouse', z: 2, style: { left: '70.5%', bottom: '3.5%', width: '2.4%' }, small: null, render: () => <Mouse /> },
  { name: 'Android phone', z: 4, style: { left: '73.5%', bottom: '2.5%', width: '5%' }, small: { left: '58%', bottom: '2%', width: '9.5%' }, render: (on) => <Phone os="android"><Screen on={on} size="40%" logo={mark(siAndroid)} /></Phone> },
  { name: 'Linux laptop', z: 3, style: { left: '78%', bottom: '4%', width: '22%' }, small: { left: '64%', bottom: '3%', width: '36%' }, render: (on) => <Laptop deck tone="black"><Screen on={on} size="14%" logo={mark(siLinux, '#1d1d1f')} /></Laptop> },
];
const SCREENS = SCENE.map((d, i) => (d.name === 'Keyboard' || d.name === 'Mouse' ? -1 : i)).filter((i) => i >= 0);

const SMALL = '(max-width: 639px)';
/** True on phone-width screens; the scene switches to its two-row layout there. */
function useSmall() {
  return useSyncExternalStore(
    (on) => {
      const m = window.matchMedia(SMALL);
      m.addEventListener('change', on);
      return () => m.removeEventListener('change', on);
    },
    () => window.matchMedia(SMALL).matches,
    () => false,
  );
}

function DeviceScene() {
  const reduce = useReducedMotion();
  const small = useSmall();
  const [held, setHeld] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduce || held) return;
    const id = setInterval(() => setN((v) => (v + 1) % SCREENS.length), 1800);
    return () => clearInterval(id);
  }, [reduce, held]);
  const active = reduce || held ? -1 : SCREENS[n];

  return (
    <div>
      <div
        className={`relative ${small ? 'aspect-[100/62]' : 'aspect-[100/26]'}`}
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        {/* The table: a soft floor shadow the devices stand on. */}
        <span aria-hidden="true" className="absolute inset-x-[2%] bottom-[1%] h-[10%] rounded-[50%] bg-[radial-gradient(closest-side,rgb(16_12_40/0.14),transparent)]" />
        {SCENE.map((d, i) => {
          const place = small ? d.small : d.style;
          if (!place) return null;
          const screen = SCREENS.includes(i);
          return (
            <div
              key={d.name}
              role={screen ? 'img' : undefined}
              aria-label={screen ? d.name : undefined}
              aria-hidden={screen ? undefined : true}
              tabIndex={screen ? 0 : undefined}
              className={`group absolute rounded-lg outline-none ${screen ? `cursor-pointer transition-transform duration-300 ease-out hover:-translate-y-1.5 focus-visible:-translate-y-1.5 motion-reduce:transition-none ${FOCUS}` : ''}`}
              style={{ ...place, zIndex: d.z }}
            >
              {d.render(active === i)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DownloadSection() {
  return (
    <section id="download" className="relative">
      <div className="wrap py-24 sm:py-32">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 className="text-[clamp(2.3rem,4.4vw,3.8rem)] font-semibold leading-[1.02] tracking-[-0.05em] text-fg">Get DropKiwi</h2>
          <p className="max-w-[40ch] text-[1.05rem] leading-relaxed text-fg/75">Free, with no account. Use the website anywhere, and add the extension on your computer.</p>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2">
          <Product
            delay={0}
            title="Website"
            text="Works on phones, tablets, computers and TVs. Nothing to install."
            points={['Add it to your home screen to open it like an app', 'Appears in the Android share menu', 'Keep the page open while files move']}
            action={
              <a href="/app" onClick={go} className={`btn btn-primary btn-lg group ${FOCUS}`}>
                Open DropKiwi <ArrowRight size={17} className="transition-transform duration-200 group-hover:translate-x-0.5" />
              </a>
            }
          />
          <Product
            delay={0.08}
            title="Chrome and Edge extension"
            text="For your computer. Receives in the background, even with no DropKiwi tab open."
            points={['Send any page, link or image from the right-click menu', 'Files save straight to Downloads', 'Notifications when something arrives']}
            action={
              <a href={EXTENSION_ZIP} download className={`btn btn-ink btn-lg ${FOCUS}`}>
                <DownloadIcon size={17} /> Download extension
              </a>
            }
          />
        </div>

        {/* Works everywhere: every device together in one scene. */}
        <Reveal className="mt-28">
          <h3 className="text-[clamp(2rem,3.8vw,3.2rem)] font-semibold leading-[1.04] tracking-[-0.045em] text-fg">
            Works on every
            <br />
            device you own
          </h3>
        </Reveal>

        <Reveal delay={0.05} className="mt-10 rounded-[28px] bg-[linear-gradient(180deg,#ffffff,#ececf0)] px-6 pb-8 pt-10 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.06)] sm:px-10">
          <DeviceScene />
        </Reveal>
      </div>
    </section>
  );
}
