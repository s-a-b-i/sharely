import { Check, Laptop, Monitor, Smartphone, Tablet } from 'lucide-react';
import { AnimatePresence, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { useRef, useState, type ReactNode, type RefObject } from 'react';

const STEPS = [
  { title: 'Open it and scan', text: 'Open DropKiwi on your computer and point your phone camera at the code. On the same Wi-Fi the devices also find each other.' },
  { title: 'Accept on the other device', text: 'Nothing connects by itself. The other device asks first, and once you tap Accept they know each other for good.' },
  { title: 'Choose who gets it, and send', text: 'Tap one or more devices and pick photos, videos, files or a folder. Every device shows its own progress.' },
];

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
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/**
 * One step as a card. All cards share one space and stay at the top one below the other, so they pile up: a card slides in
 * from the left and lies on the one before, which moves back a little and fades. `enter` runs from 0 to 1 while this card
 * comes up the screen, `next` while the next one does. Its little scene plays with them.
 */
function StepCard({ i, enter, next, after, mark }: { i: number; enter: MotionValue<number>; next: MotionValue<number> | null; after: MotionValue<number>; mark: RefObject<HTMLDivElement | null> }) {
  const x = useTransform(enter, [0, 0.8], ['-12%', '0%']);
  const rotate = useTransform(enter, [0, 0.8], [-3, 0]);
  const appear = useTransform(enter, [0, 0.12], [0, 1]);
  const zero = useMotionValue(0);
  const covered = next ?? zero;
  const back = useTransform(covered, [0.2, 1], [1, 0.92]);
  const dim = useTransform(covered, [0.3, 1], [1, 0.45]);
  // The last card has no card after it: it plays while the space below it scrolls by.
  const play = useTransform(() => clamp((enter.get() - 0.6) * 2.5 + after.get() * 1.1));
  const [t, setT] = useState(0);
  useMotionValueEvent(play, 'change', (v) => setT((o) => (Math.round(v * 40) / 40 === o ? o : Math.round(v * 40) / 40)));
  const Scene = SCENES[i] ?? Scan;
  const s = STEPS[i]!;
  return (
    <>
      <div ref={mark} aria-hidden="true" />
      <motion.article
        style={{ x, rotate, opacity: appear, scale: back, top: `calc(84px + ${i * 26}px)` }}
        className={`sticky origin-top overflow-hidden rounded-[34px] bg-[#f3f0fd] p-5 shadow-[inset_0_0_0_1px_#e4def7,0_-18px_50px_-30px_rgb(60_40_150/0.28),0_24px_60px_-30px_rgb(60_40_150/0.3)] sm:p-9 ${next ? 'mb-[38svh]' : 'mb-[46svh]'}`}
      >
        <motion.div style={{ opacity: dim }}>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[1rem] font-semibold tabular-nums text-primary">0{i + 1}</span>
            <h3 className="text-[clamp(1.5rem,3vw,2.2rem)] font-semibold leading-[1.1] tracking-[-0.035em] text-fg">{s.title}</h3>
          </div>
          <p className="mt-3 max-w-[52ch] text-[1.02rem] leading-relaxed text-fg/75 sm:text-[1.1rem]">{s.text}</p>
          <div className="mt-6 sm:mt-8">
            <Scene t={t} />
          </div>
        </motion.div>
      </motion.article>
    </>
  );
}

/** The three cards in one space, so that they stay on top of each other. */
function Stack() {
  const m0 = useRef<HTMLDivElement>(null);
  const m1 = useRef<HTMLDivElement>(null);
  const m2 = useRef<HTMLDivElement>(null);
  const m3 = useRef<HTMLDivElement>(null);
  const range = ['start end', 'start 90px'] as const;
  const { scrollYProgress: e0 } = useScroll({ target: m0, offset: [...range] });
  const { scrollYProgress: e1 } = useScroll({ target: m1, offset: [...range] });
  const { scrollYProgress: e2 } = useScroll({ target: m2, offset: [...range] });
  const { scrollYProgress: e3 } = useScroll({ target: m3, offset: ['start end', 'start 45%'] });
  return (
    <div className="relative mt-10 pb-[12svh]">
      <StepCard i={0} enter={e0} next={e1} after={e1} mark={m0} />
      <StepCard i={1} enter={e1} next={e2} after={e2} mark={m1} />
      <StepCard i={2} enter={e2} next={null} after={e3} mark={m2} />
      <div ref={m3} className="h-px" aria-hidden="true" />
    </div>
  );
}

/**
 * "How it works": three cards in one column that stack on each other while you scroll, each showing in plain cards what
 * happens on the devices at that moment. A plain list with reduced motion.
 */
export function HowToUse() {
  const reduce = useReducedMotion() ?? false;
  return (
    <section id="how" className="wrap pt-24 sm:pt-32">
      <div className="mx-auto max-w-[680px]">
        <h2 className="text-[clamp(2.3rem,4.6vw,3.9rem)] font-semibold leading-[1.02] tracking-[-0.05em] text-fg">How it works</h2>
        <p className="mt-3 text-[1.08rem] text-fg/70">Three steps, and you only do the first two once.</p>
        {reduce ? (
          <ol className="mt-10 space-y-6">
            {STEPS.map((s, i) => {
              const Scene = SCENES[i] ?? Scan;
              return (
                <li key={s.title} className="rounded-[34px] bg-[#f3f0fd] p-6 shadow-[inset_0_0_0_1px_#e4def7]">
                  <h3 className="text-[1.6rem] font-semibold tracking-[-0.03em] text-fg">
                    <span className="text-primary">0{i + 1}</span> {s.title}
                  </h3>
                  <p className="mt-3 text-[1.05rem] leading-relaxed text-fg/75">{s.text}</p>
                  <div className="mt-6">
                    <Scene t={1} />
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <Stack />
        )}
      </div>
    </section>
  );
}
