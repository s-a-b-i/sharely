import { Check, Laptop, Monitor, Smartphone, Tablet } from 'lucide-react';
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import { useRef, useState, type ReactNode } from 'react';

const STEPS = [
  { title: 'Open it and scan', text: 'Open DropKiwi on your computer and point your phone camera at the code. On the same Wi-Fi the devices also find each other.' },
  { title: 'Accept on the other device', text: 'Nothing connects by itself. The other device asks first, and once you tap Accept they know each other for good.' },
  { title: 'Choose who gets it, and send', text: 'Tap one or more devices and pick photos, videos, files or a folder. Every device shows its own progress.' },
];

/** How far through each step: a bar that fills as you scroll. */
function Bar({ at, i }: { at: MotionValue<number>; i: number }) {
  const fill = useTransform(at, (v) => Math.min(1, Math.max(0, v - i)));
  return (
    <span className="absolute inset-y-0 left-0 w-[3px] overflow-hidden rounded-full bg-black/[0.08]" aria-hidden="true">
      <motion.span className="block h-full w-full origin-top rounded-full bg-primary" style={{ scaleY: fill }} />
    </span>
  );
}

/** One card of the little story on the right: a header with a device, and what it says. */
function Card({ icon, name, side, children, className = '' }: { icon: ReactNode; name: string; side?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`card3d w-full p-5 sm:p-6 ${className}`}>
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">{icon}</span>
        <span className="flex-1 text-[1.05rem] font-semibold text-fg">{name}</span>
        {side}
      </div>
      <div className="mt-5">{children}</div>
    </div>
  );
}

const Online = () => <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[0.8rem] font-semibold text-emerald-700">Online</span>;

/** Step one: the computer shows its code and waits; then somebody asks. */
function Scan({ t }: { t: number }) {
  return (
    <div className="space-y-4">
      <Card icon={<Laptop size={19} strokeWidth={2} />} name="MacBook" side={<Online />}>
        <div className="text-[0.85rem] font-medium text-muted">Your code</div>
        <div className="mt-1 font-mono text-[clamp(1.7rem,3vw,2.3rem)] font-semibold tracking-[0.08em] text-fg">K7QM-2XPA</div>
        <div className="mt-4 flex items-center gap-2 text-[0.95rem] text-muted">
          <span className="how-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {t < 0.55 ? 'Waiting for a device to scan it' : 'iPhone scanned the code'}
        </div>
      </Card>
      <motion.div initial={false} animate={t >= 0.55 ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 24, scale: 0.96 }} transition={{ type: 'spring', stiffness: 260, damping: 24 }}>
        <Card icon={<Smartphone size={19} strokeWidth={2} />} name="iPhone">
          <p className="text-[0.98rem] text-fg/80">Asking MacBook to connect. It has to accept first.</p>
        </Card>
      </motion.div>
    </div>
  );
}

/** Step two: the question, the tap on Accept, and then they know each other. */
function Accept({ t }: { t: number }) {
  const pressed = t >= 0.42;
  const done = t >= 0.6;
  return (
    <Card icon={<Smartphone size={19} strokeWidth={2} />} name="iPhone">
      <AnimatePresence mode="wait" initial={false}>
        {!done ? (
          <motion.div key="ask" exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
            <p className="text-[1.25rem] font-semibold tracking-[-0.02em] text-fg">MacBook wants to connect</p>
            <p className="mt-1 text-[0.95rem] text-muted">Accept only a device that you know.</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <span className="btn !h-12 justify-center">Decline</span>
              <span className={`btn btn-primary !h-12 justify-center transition-transform duration-200 ${pressed ? 'translate-y-[3px] shadow-none' : ''}`}>Accept</span>
            </div>
          </motion.div>
        ) : (
          <motion.div key="done" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 22 }} className="flex items-center gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
              <Check size={24} strokeWidth={3} />
            </span>
            <span>
              <span className="block text-[1.25rem] font-semibold tracking-[-0.02em] text-fg">Connected to MacBook</span>
              <span className="block text-[0.95rem] text-muted">From now on they find each other by themselves.</span>
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

const TO = [
  { name: 'iPhone', icon: Smartphone, late: 0 },
  { name: 'iPad', icon: Tablet, late: 0.1 },
  { name: 'Office PC', icon: Monitor, late: 0.2 },
];

/** Step three: one file to three devices at once, each with its own progress. */
function Send({ t }: { t: number }) {
  const parts = TO.map((d) => Math.min(1, Math.max(0, (t - 0.12 - d.late) / 0.55)));
  const all = parts.every((p) => p >= 1);
  return (
    <Card icon={<Laptop size={19} strokeWidth={2} />} name="MacBook" side={<span className="text-[0.9rem] font-medium text-muted">Holiday.mp4, 180 MB</span>}>
      <ul className="space-y-4">
        {TO.map((d, i) => {
          const p = parts[i] as number;
          return (
            <li key={d.name}>
              <div className="flex items-center gap-2.5 text-[0.98rem]">
                <d.icon size={17} strokeWidth={2} className="text-muted" />
                <span className="flex-1 font-medium text-fg">{d.name}</span>
                <span className={`tabular-nums ${p >= 1 ? 'font-semibold text-emerald-600' : 'text-muted'}`}>{p >= 1 ? 'Arrived' : p > 0 ? `${Math.round(p * 100)}%` : 'Waiting'}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/[0.07]">
                <div className={`h-full origin-left rounded-full transition-[transform,background-color] duration-200 ${p >= 1 ? 'bg-emerald-500' : 'bg-primary'}`} style={{ transform: `scaleX(${Math.max(0.02, p)})` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className={`mt-5 flex items-center gap-2 text-[0.98rem] font-semibold transition-opacity duration-300 ${all ? 'text-emerald-700 opacity-100' : 'opacity-0'}`} aria-hidden={!all}>
        <Check size={18} strokeWidth={3} /> Arrived on all three, as it was sent
      </p>
    </Card>
  );
}

const SCENES = [Scan, Accept, Send];

/**
 * "How it works": the section stays in place while you scroll through it, and the scrolling plays it. The steps on the
 * left fill one after the other; on the right, plain cards show what happens on the devices at that moment. Everything
 * follows the scroll position from the moment the section comes into view.
 */
export function HowToUse() {
  const reduce = useReducedMotion() ?? false;
  const root = useRef<HTMLElement>(null);
  // Coming into view: from the section's top at the bottom of the screen until it reaches the top.
  const { scrollYProgress: coming } = useScroll({ target: root, offset: ['start end', 'start start'] });
  // While it stays in place.
  const { scrollYProgress: through } = useScroll({ target: root, offset: ['start start', 'end end'] });
  const soft = useSpring(through, { stiffness: 160, damping: 30, restDelta: 0.0005 });
  const at = useTransform(soft, (v) => v * STEPS.length);
  const [now, setNow] = useState({ step: 0, t: 0 });
  useMotionValueEvent(at, 'change', (v) => {
    const step = Math.min(STEPS.length - 1, Math.max(0, Math.floor(v)));
    const t = Math.round(Math.min(1, Math.max(0, v - step)) * 40) / 40;
    setNow((o) => (o.step === step && o.t === t ? o : { step, t }));
  });

  // The cards rise into place while the section comes into view.
  const rise = useTransform(coming, [0, 1], [80, 0]);
  const show = useTransform(coming, [0, 0.5], [0, 1]);
  const reveal = useTransform(coming, [0.15, 0.75], ['inset(0% 0% 100% 0%)', 'inset(0% 0% 0% 0%)']);
  const Scene = SCENES[now.step] ?? Scan;

  if (reduce)
    return (
      <section id="how" className="wrap py-24 sm:py-32">
        <h2 className="text-[clamp(2.3rem,4.6vw,4rem)] font-semibold leading-[1.02] tracking-[-0.05em] text-fg">How it works</h2>
        <ol className="mt-10 grid gap-10 lg:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <h3 className="text-[1.5rem] font-semibold tracking-[-0.03em] text-fg">
                <span className="text-primary">{i + 1}.</span> {s.title}
              </h3>
              <p className="mt-3 text-[1.08rem] leading-relaxed text-fg/75">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>
    );

  return (
    <section id="how" ref={root} className="relative h-[330vh] lg:h-[360vh]">
      <div className="sticky top-[60px] flex h-[calc(100svh-60px)] flex-col overflow-hidden lg:top-[68px] lg:h-[calc(100svh-68px)]">
        <div className="wrap grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] content-center gap-6 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-rows-1 lg:items-center lg:gap-20 lg:py-10">
          <div>
            <motion.h2 style={{ clipPath: reveal }} className="text-[clamp(2rem,4.4vw,3.9rem)] font-semibold leading-[1.02] tracking-[-0.05em] text-fg">
              How it works
            </motion.h2>
            <p className="mt-2 text-[1.02rem] text-fg/70 lg:mt-4 lg:text-[1.12rem]">Three steps, and you only do the first two once.</p>
            {/* Phones: only the step that is playing. Computers: all three, the one playing in full. */}
            <ol className="mt-5 lg:mt-12 lg:space-y-2">
              {STEPS.map((s, i) => {
                const on = i === now.step;
                return (
                  <li key={s.title} className={`relative pl-6 transition-opacity duration-300 ${on ? 'opacity-100' : 'opacity-40 max-lg:hidden'}`} aria-current={on ? 'step' : undefined}>
                    <Bar at={at} i={i} />
                    <div className="py-1 lg:py-3">
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-[0.95rem] font-semibold tabular-nums text-primary">0{i + 1}</span>
                        <h3 className="text-[clamp(1.25rem,2vw,1.7rem)] font-semibold leading-tight tracking-[-0.03em] text-fg">{s.title}</h3>
                      </div>
                      <div className={`grid transition-[grid-template-rows] duration-500 ease-out ${on ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                        <p className="overflow-hidden text-[1rem] leading-relaxed text-fg/75 lg:text-[1.08rem]">
                          <span className="block max-w-[42ch] pt-2">{s.text}</span>
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          <motion.div style={{ y: rise, opacity: show }} className="relative mx-auto w-full max-w-[460px] self-start lg:self-center">
            {/* Two card edges behind: the next steps are waiting. */}
            <span className="absolute inset-x-6 -bottom-3 h-10 rounded-[26px] bg-white/70 shadow-[inset_0_0_0_1px_#ebe7f6]" aria-hidden="true" />
            <span className="absolute inset-x-12 -bottom-6 h-10 rounded-[26px] bg-white/45 shadow-[inset_0_0_0_1px_#ebe7f6]" aria-hidden="true" />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={now.step}
                className="relative"
                initial={{ opacity: 0, y: 40, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -30, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 260, damping: 26 }}
              >
                <Scene t={now.t} />
              </motion.div>
            </AnimatePresence>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
