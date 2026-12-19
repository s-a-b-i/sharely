import { ArrowRight, Upload } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { itemsFromDrop } from '../ui/files';
import { Logo } from '../ui/bits';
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

/** Floating glass pill navigation. */
function Header() {
  return (
    <header className="pointer-events-none sticky top-0 z-40 pt-4">
      <div className="wrap">
        <div className="glass pointer-events-auto mx-auto flex h-[60px] max-w-[880px] items-center gap-2 rounded-full pl-5 pr-2">
          <a href="/" aria-label="Hopdrop home" className={`rounded-lg ${FOCUS}`}>
            <Logo size="lg" />
          </a>
          <nav className="ml-auto hidden items-center md:flex">
            {[
              ['#features', 'Features'],
              ['#how', 'How to use'],
              ['#download', 'Download'],
            ].map(([href, label]) => (
              <a key={href} href={href} className={`rounded-full px-4 py-2 text-[0.92rem] font-medium text-muted transition-colors hover:text-fg ${FOCUS}`}>
                {label}
              </a>
            ))}
          </nav>
          <a href="/app" onClick={go} className={`btn btn-ink btn-sm ml-auto md:ml-2 ${FOCUS}`}>
            Open Hopdrop
          </a>
        </div>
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
      className="relative -mt-[76px] pt-[76px]"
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
      <div className="wrap relative flex flex-col items-center pb-16 pt-10 text-center sm:pt-12">
        <motion.h1 {...rise(0, 18)} className="text-balance text-[clamp(2.8rem,6vw,5rem)] font-semibold leading-[0.98] tracking-[-0.055em] text-fg">
          Your files.
          <br />
          <span className="text-primary">Every screen.</span>
        </motion.h1>
        <motion.p {...rise(0.1)} className="mt-6 max-w-[40ch] text-[1.15rem] leading-relaxed text-muted">
          Send photos, videos and folders from your phone to your laptop or TV, directly. Any size, no account.
        </motion.p>
        <motion.div {...rise(0.17, 10)} className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <a href="/app" onClick={go} className={`btn btn-primary btn-lg group ${FOCUS}`}>
            Start sending
            <ArrowRight size={17} strokeWidth={2} className="transition-transform duration-200 group-hover:translate-x-0.5" />
          </a>
          <a href="#download" className={`btn btn-lg ${FOCUS}`}>
            Get the extension
          </a>
        </motion.div>
        <motion.div {...rise(0.24, 30)} className="mt-10 w-full sm:mt-12">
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

function Footer() {
  return (
    <footer className="relative">
      <div className="wrap pb-10">
        <div className="relative overflow-hidden rounded-[36px] bg-fg px-7 py-14 text-center text-white sm:px-12 sm:py-20">
          <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_120%,rgb(108_76_245/0.55),transparent_70%)]" />
          <h2 className="relative text-[clamp(2rem,4.4vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.05em]">Send something now.</h2>
          <p className="relative mx-auto mt-4 max-w-[38ch] text-[1.05rem] text-white/65">Open Hopdrop on two devices and you are ready. It takes under a minute.</p>
          <a href="/app" onClick={go} className={`btn btn-primary btn-lg group relative mt-8 ${FOCUS}`}>
            Start sending
            <ArrowRight size={17} strokeWidth={2} className="transition-transform duration-200 group-hover:translate-x-0.5" />
          </a>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 px-2 pt-8">
          <Logo />
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
            <a href="#features" className={`rounded hover:text-fg ${FOCUS}`}>Features</a>
            <a href="#how" className={`rounded hover:text-fg ${FOCUS}`}>How to use</a>
            <a href="#download" className={`rounded hover:text-fg ${FOCUS}`}>Download</a>
            <a href="https://github.com/s-a-b-i/sharely" className={`rounded hover:text-fg ${FOCUS}`}>Source code</a>
          </nav>
          <p className="w-full text-sm text-muted sm:w-auto">Files go device to device and are never stored on a server.</p>
        </div>
      </div>
    </footer>
  );
}

export function Landing() {
  return (
    <div className="relative min-h-[100dvh] overflow-x-clip bg-page">
      {/* Soft violet mesh behind the top of the page. Static, so it costs nothing while scrolling. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[1100px] bg-[radial-gradient(40%_35%_at_18%_12%,rgb(143_118_255/0.28),transparent_70%),radial-gradient(38%_30%_at_85%_8%,rgb(255_170_220/0.22),transparent_70%),radial-gradient(50%_40%_at_60%_55%,rgb(120_190_255/0.16),transparent_70%)]" />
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
