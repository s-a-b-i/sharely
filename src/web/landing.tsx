import { ArrowRight, Upload } from 'lucide-react';
import { siAndroid, siApple, siGooglechrome, siGoogletv, siLinux } from 'simple-icons';
import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { itemsFromDrop } from '../ui/files';
import { Logo, Mark } from '../ui/bits';
import { FOCUS } from '../ui/components';
import { DownloadSection } from './Download';
import { Features } from './Features';
import { HeroStage } from './HeroStage';
import { HowToUse } from './HowToUse';
import { navigate, setPendingFiles } from './nav';

const EASE = [0.22, 1, 0.36, 1] as const;


function go(e: React.MouseEvent) {
  e.preventDefault();
  navigate('/app');
}

/** Hero entrance: the headline leads, the rest follows as one wave. Reduced motion: everything is simply there. */
function useRise() {
  const reduce = useReducedMotion();
  return (delay: number, y = 14) =>
    reduce ? {} : { initial: { opacity: 0, y }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.7, ease: EASE } };
}

/** Header: a clean white bar with a hairline, links in the middle, the app link as a violet pill. */
export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-[#f7f7f9]/85 backdrop-blur-xl">
      <div className="wrap flex h-[68px] items-center gap-6">
        <a href="/" aria-label="DropKiwi home" className={`rounded-lg ${FOCUS}`}>
          <Logo size="lg" />
        </a>
        <nav className="mx-auto hidden items-center gap-1 md:flex">
          {[
            ['/#features', 'Why DropKiwi'],
            ['/#how', 'How it works'],
            ['/#download', 'Get the app'],
          ].map(([href, label]) => (
            <a key={href} href={href} className={`rounded-full px-4 py-2 text-[0.9rem] text-fg/70 transition-colors hover:bg-black/[0.04] hover:text-fg ${FOCUS}`}>
              {label}
            </a>
          ))}
        </nav>
        <a href="/app" onClick={go} className={`ml-auto inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-[0.9rem] font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[var(--primary-2)] active:scale-[0.97] md:ml-0 ${FOCUS}`}>
          Open DropKiwi
        </a>
      </div>
    </header>
  );
}

/** Files dropped anywhere on the hero open the app with them ready to send. */
function Hero() {
  const rise = useRise();
  const [over, setOver] = useState(false);
  return (
    <section
      className="relative"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void itemsFromDrop(e.dataTransfer).then((items) => {
          if (!items.length) return;
          setPendingFiles(items);
          navigate('/app');
        });
      }}
    >
      <div className="wrap pb-24 pt-16 lg:pt-20">
        <div className="mx-auto flex max-w-[860px] flex-col items-center text-center">
          <motion.span {...rise(0, 10)} className="inline-flex items-center rounded-full border border-black/15 px-3 py-1 text-[0.72rem] font-medium uppercase tracking-[0.08em] text-fg/70">
            Free file sharing
          </motion.span>
          <motion.h1 {...rise(0.05, 18)} className="mt-6 text-balance text-[clamp(2.7rem,6.4vw,5.4rem)] font-semibold leading-[1] tracking-[-0.055em] text-fg">
            Send files between
            <br className="hidden sm:block" /> all your devices
          </motion.h1>
          <motion.p {...rise(0.1)} className="mt-6 max-w-[46ch] text-balance text-[clamp(1.12rem,1.5vw,1.3rem)] leading-[1.5] text-fg/80">
            Photos, videos and big files go straight from one device to another. No account, no upload, no size limit.
          </motion.p>
          <motion.div {...rise(0.16, 10)} className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <a href="/app" onClick={go} className={`btn btn-primary btn-lg group ${FOCUS}`}>
              Start sending
              <ArrowRight size={17} strokeWidth={2} className="transition-transform duration-200 group-hover:translate-x-0.5" />
            </a>
            <a href="#download" className={`btn btn-lg ${FOCUS}`}>
              Get the extension
            </a>
          </motion.div>
        </div>
        <motion.div {...rise(0.22, 30)} className="mt-16 sm:mt-20">
          <HeroStage />
        </motion.div>
      </div>
      {over && (
        <div className="pointer-events-none absolute inset-3 z-10 grid place-items-center rounded-[32px] border-2 border-dashed border-primary bg-primary-soft/90 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 text-primary">
            <Upload size={34} strokeWidth={1.8} />
            <span className="text-xl font-semibold">Drop to send</span>
          </div>
        </div>
      )}
    </section>
  );
}

export function Footer() {
  const reduce = useReducedMotion();
  const reveal = (d: number) => (reduce ? {} : { initial: { opacity: 0, y: 16 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.4 }, transition: { delay: d, duration: 0.7, ease: EASE } });
  return (
    <footer className="relative mt-28 overflow-hidden rounded-t-[44px] bg-[#0f0b1f] text-white">
      {/* Light from above: a violet glow and a faint dot grid fading out downward. */}
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(50%_45%_at_50%_0%,rgb(108_76_245/0.38),transparent_75%)]" />
      <div aria-hidden="true" className="absolute inset-0 opacity-40 [background-image:radial-gradient(rgb(255_255_255/0.14)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(60%_50%_at_50%_0%,#000,transparent)]" />

      <div className="wrap relative">
        {/* Closing call to action. */}
        <div className="flex flex-col items-center pt-24 text-center">
          <motion.h2 {...reveal(0)} className="text-balance text-[clamp(2.1rem,4.4vw,3.6rem)] font-semibold leading-[1.06] tracking-[-0.045em]">
            Ready to send your first file?
            <br />
            <span className="text-[#b6a4ff]">It takes under a minute.</span>
          </motion.h2>
          <motion.p {...reveal(0.08)} className="mt-5 max-w-[50ch] text-[1.08rem] leading-relaxed text-white/80">
            Open DropKiwi on two devices, scan once, and drop your files. No account, no upload, no size limit.
          </motion.p>
          <motion.div {...reveal(0.14)} className="mt-8 flex flex-wrap justify-center gap-3">
            <a href="/app" onClick={go} className={`btn btn-primary btn-lg group ${FOCUS}`}>
              Start sending
              <ArrowRight size={17} strokeWidth={2} className="transition-transform duration-200 group-hover:translate-x-0.5" />
            </a>
            <a href="/#download" className={`btn btn-dark btn-lg ${FOCUS}`}>
              Get the extension
            </a>
          </motion.div>
          <motion.ul {...reveal(0.2)} aria-label="Works on" className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-4 text-white/75">
            {PLATFORMS.map(({ icon, label }) => (
              <li key={label} className="flex items-center gap-2 text-[0.92rem] font-medium transition-colors hover:text-white/80">
                {icon} {label}
              </li>
            ))}
          </motion.ul>
        </div>

        {/* Giant wordmark, fading into the page. */}
        <div aria-hidden="true" className="pointer-events-none mt-10 select-none text-center text-[clamp(5rem,19vw,17rem)] font-bold leading-[0.85] tracking-[-0.06em] bg-[linear-gradient(180deg,rgb(255_255_255/0.13),rgb(255_255_255/0)_88%)] bg-clip-text text-transparent">
          dropkiwi
        </div>

        {/* Brand, link columns, bottom line. */}
        <div className="grid gap-10 pt-14 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div>
            <span className="inline-flex items-center gap-2.5 text-[1.35rem] font-semibold tracking-[-0.03em]">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-white">
                <Mark size={24} />
              </span>
              dropkiwi
            </span>
            <p className="mt-4 max-w-[36ch] text-[0.98rem] leading-relaxed text-white/75">
              Send photos, videos and folders between your phone, laptop and TV. Files go device to device and are never stored on a server.
            </p>
          </div>
          {FOOT.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <h3 className="text-[0.9rem] font-semibold text-white">{col.title}</h3>
              <ul className="mt-4 space-y-3 text-[0.98rem] text-white/75">
                {col.links.map(([href, label]) => (
                  <li key={label}>
                    <a href={href} onClick={href === '/app' ? go : undefined} className={`rounded transition-colors hover:text-white ${FOCUS}`}>
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 py-7 text-[0.92rem] text-white/70">
          <span>© {new Date().getFullYear()} DropKiwi. Free and open source.</span>
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> Works in any modern browser
          </span>
        </div>
      </div>
    </footer>
  );
}

const glyph = (path: string) => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden="true">
    <path d={path} />
  </svg>
);
const PLATFORMS = [
  { label: 'Windows', icon: <svg viewBox="0 0 24 24" className="h-[16px] w-[16px]" fill="currentColor" aria-hidden="true"><path d="M1 1h10v10H1zM13 1h10v10H13zM1 13h10v10H1zM13 13h10v10H13z" /></svg> },
  { label: 'macOS and iOS', icon: glyph(siApple.path) },
  { label: 'Android', icon: glyph(siAndroid.path) },
  { label: 'Linux', icon: glyph(siLinux.path) },
  { label: 'Chrome', icon: glyph(siGooglechrome.path) },
  { label: 'Google TV', icon: glyph(siGoogletv.path) },
];

const FOOT: { title: string; links: [string, string][] }[] = [
  { title: 'Product', links: [['/app', 'Open DropKiwi'], ['/#features', 'Features'], ['/#how', 'How to use']] },
  { title: 'Get it', links: [['/#download', 'Website'], ['/#download', 'Browser extension'], ['/#download', 'All devices']] },
  { title: 'Project', links: [['https://github.com/s-a-b-i/sharely', 'Source code'], ['https://github.com/s-a-b-i/sharely/issues', 'Report a problem'], ['/privacy', 'Privacy policy']] },
];

export function Landing() {
  return (
    <div className="relative min-h-[100dvh] overflow-x-clip bg-[#f7f7f9]">
      <Header />
      <main className="relative">
        <Hero />
        <Features />
        <HowToUse />
        <DownloadSection />
      </main>
      <Footer />
    </div>
  );
}
