import { motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import { useRef, useState } from 'react';
import { Laptop, Phone } from './devices';

/** Real screens of the website, taken by scripts/how-shots.mjs while the devices were connected to each other. */
const FILES = import.meta.glob<string>('./shots/*.webp', { eager: true, query: '?url', import: 'default' });
type Frame = [name: string, alt: string];

const STEPS: { title: string; text: string; device: 'laptop' | 'phone'; frames: Frame[] }[] = [
  {
    title: 'Open it and scan',
    text: 'Open DropKiwi on your computer and point your phone camera at the code. On the same Wi-Fi the devices also find each other.',
    device: 'laptop',
    frames: [
      ['mac-code', 'The computer shows its QR code'],
      ['mac-waiting', 'It waits for the iPhone to accept'],
    ],
  },
  {
    title: 'Accept on the other device',
    text: 'Nothing connects by itself. The other device asks first, and once you tap Accept they know each other for good.',
    device: 'phone',
    frames: [
      ['iphone-ask', 'The iPhone asks: MacBook wants to connect'],
      ['iphone-connected', 'Accepted: connected to the MacBook'],
    ],
  },
  {
    title: 'Choose who gets it, and send',
    text: 'Tap one or more devices and pick photos, videos, files or a folder. Every device shows its own progress.',
    device: 'laptop',
    frames: [
      ['mac-chosen', 'Three devices chosen'],
      ['mac-sending-1', 'A video on its way to all three at once'],
      ['mac-sending-2', 'Each one shows how far it is'],
      ['mac-sent', 'Arrived on all three'],
    ],
  },
];
const LAPTOP = STEPS.flatMap((s, i) => (s.device === 'laptop' ? s.frames.map((f) => ({ step: i, f })) : []));
const PHONE = STEPS.flatMap((s, i) => (s.device === 'phone' ? s.frames.map((f) => ({ step: i, f })) : []));

/** Which screen of a step is showing at `t` (0..1 through the step). The first comes at once, the last stays a while. */
const frameAt = (t: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(t * n * 1.15)));

/** The screens of one device, stacked; the current one is shown. The iPhone's page starts below its camera. */
function Screens({ list, now, below = false }: { list: { step: number; f: Frame }[]; now: string; below?: boolean }) {
  return (
    <div className="absolute inset-0 bg-[#f6f5fb]">
      {list.map(({ f: [name, alt] }) => (
        <img
          key={name}
          src={FILES[`./shots/${name}.webp`]}
          alt={name === now ? alt : ''}
          loading="lazy"
          decoding="async"
          draggable={false}
          className={`absolute inset-x-0 top-0 h-full w-full object-cover object-top transition-[opacity,transform] duration-500 ease-out ${below && name !== 'iphone-connected' ? 'bg-[#7b7b7e] pt-[12%]' : ''} ${name === now ? 'scale-100 opacity-100' : 'scale-[1.02] opacity-0'}`}
        />
      ))}
    </div>
  );
}

/** How far through each step: a bar that fills as you scroll. */
function Bar({ at, i }: { at: MotionValue<number>; i: number }) {
  const fill = useTransform(at, (v) => Math.min(1, Math.max(0, v - i)));
  return (
    <span className="absolute inset-y-0 left-0 w-[3px] overflow-hidden rounded-full bg-black/[0.08]" aria-hidden="true">
      <motion.span className="block h-full w-full origin-top rounded-full bg-primary" style={{ scaleY: fill }} />
    </span>
  );
}

/**
 * "How it works": the section stays in place while you scroll through it, and the scrolling itself plays it. The steps on
 * the left fill one after the other; on the right the computer and the iPhone show the real screens of each moment and
 * take turns in front. Everything follows the scroll position, from the moment the section comes into view.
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
    const t = Math.min(1, Math.max(0, v - step));
    setNow((o) => (o.step === step && frameAt(o.t, STEPS[step]!.frames.length) === frameAt(t, STEPS[step]!.frames.length) ? o : { step, t }));
  });

  // The picture rises and grows into place while the section comes into view.
  const rise = useTransform(coming, [0, 1], [90, 0]);
  const grow = useTransform(coming, [0, 1], [0.86, 1]);
  const show = useTransform(coming, [0, 0.45], [0, 1]);
  const reveal = useTransform(coming, [0.15, 0.75], ['inset(0% 0% 100% 0%)', 'inset(0% 0% 0% 0%)']);
  // The iPhone comes to the front for step two, and the computer steps back meanwhile.
  const phoneIn = useTransform(at, [0.82, 1.08, 1.86, 2.1], [0, 1, 1, 0]);
  const phoneY = useTransform(phoneIn, [0, 1], ['70%', '0%']);
  const phoneTurn = useTransform(phoneIn, [0, 1], [6, 0]);
  const laptopBack = useTransform(phoneIn, [0, 1], [1, 0.9]);
  const laptopDim = useTransform(phoneIn, [0, 1], [1, 0.4]);
  const laptopX = useTransform(phoneIn, [0, 1], ['0%', '-7%']);

  const step = STEPS[now.step]!;
  const frame = step.frames[frameAt(now.t, step.frames.length)]!;
  const laptopNow = step.device === 'laptop' ? frame[0] : now.step < 1 ? LAPTOP[0]!.f[0] : 'mac-waiting';
  const phoneNow = step.device === 'phone' ? frame[0] : now.step > 1 ? 'iphone-connected' : PHONE[0]!.f[0];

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
    <section id="how" ref={root} className="relative h-[360vh] lg:h-[400vh]">
      <div className="sticky top-[60px] flex h-[calc(100svh-60px)] flex-col overflow-hidden lg:top-[68px] lg:h-[calc(100svh-68px)]">
        <div className="wrap grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-5 py-6 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:grid-rows-1 lg:items-center lg:gap-16 lg:py-10">
          <div className="lg:order-1">
            <motion.h2 style={{ clipPath: reveal }} className="text-[clamp(2rem,4.4vw,3.9rem)] font-semibold leading-[1.02] tracking-[-0.05em] text-fg">
              How it works
            </motion.h2>
            <p className="mt-2 text-[1.02rem] text-fg/70 lg:mt-4 lg:text-[1.12rem]">Three steps, and you only do the first two once.</p>
            {/* Phones: only the step that is playing. Computers: all three, the one playing in full. */}
            <ol className="mt-5 lg:mt-12 lg:space-y-2">
              {STEPS.map((s, i) => {
                const on = i === now.step;
                return (
                  <li key={s.title} className={`relative pl-6 transition-[opacity] duration-300 max-lg:${on ? 'block' : 'hidden'} ${on ? 'opacity-100' : 'opacity-40'}`} aria-current={on ? 'step' : undefined}>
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
            {/* What the screen shows, in words. */}
            <p className="mt-4 flex items-baseline gap-2.5 text-[0.95rem] font-medium text-fg/70 lg:mt-10 lg:pl-6" aria-live="polite">
              <span className="font-mono tabular-nums text-fg/45">
                0{now.step + 1}/0{STEPS.length}
              </span>
              <span key={frame[0]} className="how-say">{frame[1]}</span>
            </p>
          </div>

          <motion.div style={{ y: rise, scale: grow, opacity: show }} className="relative min-h-0 lg:order-2 lg:h-[min(560px,72svh)]">
            <div className="relative mx-auto h-full max-w-[720px]">
              <motion.div style={{ scale: laptopBack, opacity: laptopDim, x: laptopX }} className="absolute inset-0 flex items-center origin-center">
                <Laptop className="mx-auto w-full max-lg:max-w-[min(100%,calc((100svh-300px)*1.75))]">
                  <Screens list={LAPTOP} now={laptopNow} />
                </Laptop>
              </motion.div>
              <motion.div style={{ y: phoneY, rotate: phoneTurn, opacity: phoneIn }} className="absolute bottom-0 right-[6%] top-0 flex items-center lg:right-[12%]">
                <Phone className="h-[min(96%,520px)] w-auto">
                  <Screens list={PHONE} now={phoneNow} below />
                </Phone>
              </motion.div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
