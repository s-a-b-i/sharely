import { ArrowRight, Download as DownloadIcon, Laptop, Monitor, MousePointerClick, Smartphone, Tablet, Tv } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { siAndroid, siApple, siGooglechrome, siGoogletv, siLinux, siSamsung } from 'simple-icons';
import { Mark } from '../ui/bits';
import { FOCUS } from '../ui/components';
import { Brand } from './art';
import { navigate } from './nav';

const EXTENSION_ZIP = '/hopdrop-extension.zip';
const EASE = [0.22, 1, 0.36, 1] as const;

function go(e: React.MouseEvent) {
  e.preventDefault();
  navigate('/app');
}

/** A small browser window: the website open in a tab. */
function BrowserArt() {
  return (
    <div className="w-full overflow-hidden rounded-2xl bg-white shadow-[var(--lift)]">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-3 flex-1 rounded-full bg-alt px-3 py-1 text-[11px] text-muted">hopdrop.app</span>
      </div>
      <div className="grid place-items-center gap-3 py-9">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary-soft text-primary"><DownloadIcon size={24} strokeWidth={1.8} className="rotate-180" /></span>
        <span className="text-sm font-semibold text-fg">Drop anything here</span>
        <span className="rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-white">Choose files</span>
      </div>
    </div>
  );
}

/** The extension: a toolbar with the Hopdrop button open, and the right-click menu. */
function ExtensionArt() {
  return (
    <div className="relative w-full">
      <div className="overflow-hidden rounded-2xl bg-white shadow-[var(--lift)]">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <span className="flex-1 rounded-full bg-alt px-3 py-1 text-[11px] text-muted">youtube.com/watch</span>
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary-soft ring-2 ring-primary/40"><Mark size={16} /></span>
        </div>
        <div className="h-[132px] bg-[linear-gradient(160deg,#f1eefc,#fff)]" />
      </div>
      <div className="absolute bottom-4 left-6 w-[62%] rounded-xl bg-white p-1.5 text-[12px] shadow-[0_20px_40px_-14px_rgb(40_24_120/0.4),inset_0_0_0_1px_var(--border)]">
        <div className="rounded-lg px-2.5 py-1.5 text-muted">Copy link</div>
        <div className="flex items-center gap-2 rounded-lg bg-primary-soft px-2.5 py-1.5 font-semibold text-primary">
          <MousePointerClick size={13} /> Send to Work laptop
        </div>
        <div className="rounded-lg px-2.5 py-1.5 text-muted">Inspect</div>
      </div>
    </div>
  );
}

function Product({ i, title, text, points, art, action }: { i: number; title: string; text: string; points: string[]; art: ReactNode; action: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ delay: i * 0.1, duration: 0.7, ease: EASE }}
      className="glass grid gap-8 rounded-[32px] p-7 sm:p-9 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:items-center md:gap-14 lg:p-12"
    >
      <div>
        <h3 className="text-[1.7rem] font-semibold tracking-[-0.04em] text-fg">{title}</h3>
        <p className="mt-2 text-[1rem] leading-relaxed text-muted">{text}</p>
        <ul className="mt-5 space-y-2 text-[0.95rem] text-fg">
          {points.map((p) => (
            <li key={p} className="flex gap-2.5">
              <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              {p}
            </li>
          ))}
        </ul>
        <div className="mt-7">{action}</div>
      </div>
      <div className="rounded-[24px] bg-[radial-gradient(90%_90%_at_70%_30%,#e3dbff,#f5f2ff_60%,transparent)] p-5 sm:p-7">{art}</div>
    </motion.div>
  );
}

const DEVICES: { name: string; note: string; icon: ReactNode }[] = [
  { name: 'iPhone', note: 'Safari', icon: <Brand icon={siApple} size={22} /> },
  { name: 'Android phones', note: 'Chrome, Samsung Internet', icon: <Brand icon={siAndroid} size={22} /> },
  { name: 'iPad and tablets', note: 'Any modern browser', icon: <Tablet size={22} strokeWidth={1.7} /> },
  { name: 'Mac', note: 'Chrome, Edge, Safari', icon: <Laptop size={22} strokeWidth={1.7} /> },
  { name: 'Windows PC', note: 'Chrome, Edge, Firefox', icon: <Monitor size={22} strokeWidth={1.7} /> },
  { name: 'Linux', note: 'Chrome, Firefox', icon: <Brand icon={siLinux} size={22} /> },
  { name: 'Chromebook', note: 'Chrome and the extension', icon: <Brand icon={siGooglechrome} size={22} /> },
  { name: 'Android TV and Google TV', note: 'TV browser', icon: <Brand icon={siGoogletv} size={22} /> },
  { name: 'Samsung Galaxy', note: 'Samsung Internet', icon: <Brand icon={siSamsung} size={34} /> },
  { name: 'Smart TVs with a browser', note: 'Receive photos and videos', icon: <Tv size={22} strokeWidth={1.7} /> },
  { name: 'Any other phone', note: 'With a modern browser', icon: <Smartphone size={22} strokeWidth={1.7} /> },
];

export function DownloadSection() {
  const reduce = useReducedMotion();
  return (
    <section id="download" className="relative">
      <div className="wrap py-24 sm:py-32">
        <h2 className="max-w-[18ch] text-[clamp(2.3rem,4.4vw,3.8rem)] font-semibold leading-[1.02] tracking-[-0.05em] text-fg">Get Hopdrop</h2>
        <p className="mt-4 max-w-[46ch] text-[1.1rem] leading-relaxed text-muted">Free, no account. Use the website anywhere, and add the extension on your computer.</p>

        <div className="mt-12 grid gap-5">
          <Product
            i={0}
            title="Website"
            text="Works on phones, tablets, computers and TVs. Nothing to install."
            points={['Add it to your home screen to open it like an app', 'Appears in the Android share menu', 'Keep the page open while files move']}
            art={<BrowserArt />}
            action={
              <a href="/app" onClick={go} className={`btn btn-primary btn-lg group ${FOCUS}`}>
                Open Hopdrop <ArrowRight size={17} className="transition-transform duration-200 group-hover:translate-x-0.5" />
              </a>
            }
          />
          <Product
            i={1}
            title="Chrome and Edge extension"
            text="For your computer. Receives in the background, even with no Hopdrop tab open."
            points={['Send any page, link or image from the right-click menu', 'Files save straight to Downloads', 'Notifications when something arrives']}
            art={<ExtensionArt />}
            action={
              <a href={EXTENSION_ZIP} download className={`btn btn-ink btn-lg ${FOCUS}`}>
                <DownloadIcon size={17} /> Download extension
              </a>
            }
          />
        </div>

        <div className="mt-24">
          <h3 className="text-[clamp(1.6rem,2.6vw,2.2rem)] font-semibold tracking-[-0.04em] text-fg">Works on every device you own</h3>
          <p className="mt-2 max-w-[52ch] text-[1rem] text-muted">If it has a modern browser, it can send and receive. Native Android and Android TV apps are on the way.</p>
          <ul className="mt-9 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {DEVICES.map((d, i) => (
              <motion.li
                key={d.name}
                initial={reduce ? false : { opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ delay: Math.min(i, 6) * 0.04, duration: 0.5, ease: EASE }}
                className="group flex items-center gap-3.5 rounded-[22px] bg-white/70 p-4 shadow-[inset_0_0_0_1px_var(--border)] transition-[background-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-[inset_0_0_0_1px_var(--border),var(--shadow)]"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-alt text-fg transition-colors group-hover:bg-primary group-hover:text-white">{d.icon}</span>
                <span className="min-w-0">
                  <span className="block truncate text-[0.95rem] font-semibold text-fg">{d.name}</span>
                  <span className="block truncate text-[0.8rem] text-muted">{d.note}</span>
                </span>
              </motion.li>
            ))}
            <li className="flex items-center gap-3.5 rounded-[22px] bg-fg p-4 text-white">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/10"><Mark size={24} /></span>
              <span className="min-w-0">
                <span className="block text-[0.95rem] font-semibold">Android and TV apps</span>
                <span className="block text-[0.8rem] text-white/60">Coming soon</span>
              </span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
