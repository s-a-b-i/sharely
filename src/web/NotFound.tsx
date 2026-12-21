import { ArrowRight } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect } from 'react';
import { KiwiWalk } from '../ui/bits';
import { FOCUS } from '../ui/components';
import { Footer, Header } from './landing';
import { navigate } from './nav';

const EASE = [0.22, 1, 0.36, 1] as const;

function go(e: React.MouseEvent, to: '/' | '/app') {
  e.preventDefault();
  navigate(to);
}

/**
 * Any address the site does not have. The kiwi walks in front of a large, quiet "404"; the message and the two ways out
 * follow it as one wave. Reduced motion: everything is simply there and the kiwi stands still (theme.css).
 */
export function NotFound() {
  const reduce = useReducedMotion();
  const rise = (delay: number) => (reduce ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.6, ease: EASE } });

  useEffect(() => {
    const title = document.title;
    document.title = 'Page not found | DropKiwi';
    // Search engines should not keep this address (the server also answers 404, see vercel.json and _redirects).
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.appendChild(robots);
    return () => {
      document.title = title;
      robots.remove();
    };
  }, []);

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-x-clip bg-[#f7f7f9]">
      <Header />
      <main className="wrap flex flex-1 flex-col items-center justify-center pb-20 pt-12 text-center sm:pt-16">
        <div className="relative w-full max-w-[34rem]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[8%] mx-auto h-[70%] w-[80%] rounded-full bg-[radial-gradient(closest-side,rgb(108_76_245/0.14),transparent)] blur-2xl" />
          <motion.div
            aria-hidden="true"
            {...(reduce ? {} : { initial: { opacity: 0, scale: 0.97 }, animate: { opacity: 1, scale: 1 }, transition: { duration: 0.8, ease: EASE } })}
            className="relative select-none text-[clamp(7rem,24vw,12.5rem)] font-semibold leading-none tracking-[-0.07em] text-[#e9e4ff]"
          >
            404
          </motion.div>
          <motion.div
            className="relative mx-auto -mt-[clamp(3.4rem,10vw,5.4rem)] flex justify-center"
            {...(reduce ? {} : { initial: { opacity: 0, x: -56 }, animate: { opacity: 1, x: 0 }, transition: { delay: 0.15, duration: 1.1, ease: EASE } })}
          >
            <KiwiWalk size={92} />
          </motion.div>
        </div>
        <motion.h1 {...rise(0.35)} className="mt-8 text-[clamp(1.9rem,4.2vw,2.8rem)] font-semibold leading-[1.08] tracking-[-0.045em] text-fg">
          This page wandered off
        </motion.h1>
        <motion.p {...rise(0.42)} className="mt-4 max-w-[46ch] text-[1.05rem] leading-relaxed text-fg/70">
          There is nothing at <span className="break-all font-mono text-[0.95em] text-fg">{location.pathname}</span>. The link may be old or mistyped.
        </motion.p>
        <motion.div {...rise(0.5)} className="mt-9 flex flex-wrap justify-center gap-3">
          <a href="/app" onClick={(e) => go(e, '/app')} className={`btn btn-primary btn-lg group ${FOCUS}`}>
            Start sending
            <ArrowRight size={17} strokeWidth={2} className="transition-transform duration-200 group-hover:translate-x-0.5" />
          </a>
          <a href="/" onClick={(e) => go(e, '/')} className={`btn btn-lg ${FOCUS}`}>
            Back to home
          </a>
        </motion.div>
      </main>
      <Footer />
    </div>
  );
}
