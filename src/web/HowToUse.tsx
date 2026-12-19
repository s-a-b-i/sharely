import { motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Mark } from '../ui/bits';
import { Laptop, Phone } from './devices';

/** Real screens of the website, taken by scripts/how-shots.mjs while the devices were connected to each other. */
const FILES = import.meta.glob<string>('./shots/*.webp', { eager: true, query: '?url', import: 'default' });
type Frame = [name: string, alt: string, ms: number];

const STEPS: { title: string; text: string; device: 'laptop' | 'phone'; frames: Frame[] }[] = [
  {
    title: 'Open it and scan',
    text: 'Open DropKiwi on your computer and point your phone camera at the code. On the same Wi-Fi the devices also find each other.',
    device: 'laptop',
    frames: [
      ['mac-code', 'The website on a computer shows its QR code', 2600],
      ['mac-waiting', 'The website waits for the iPhone to accept', 2600],
    ],
  },
  {
    title: 'Accept on the other device',
    text: 'Nothing connects by itself. The other device asks first, and once you tap Accept they know each other for good.',
    device: 'phone',
    frames: [
      ['iphone-ask', 'An iPhone asks: MacBook wants to connect, with Decline and Accept', 2800],
      ['iphone-connected', 'The iPhone shows Connected, MacBook', 2200],
    ],
  },
  {
    title: 'Choose who gets it, and send',
    text: 'Tap one or more devices and pick photos, videos, files or a folder. Every device shows its own progress.',
    device: 'laptop',
    frames: [
      ['mac-chosen', 'Three devices are selected, the button says Send to 3 devices', 2000],
      ['mac-sending-1', 'A video is on its way to three devices at once', 1300],
      ['mac-sending-2', 'The video is further along on each device', 1300],
      ['mac-sent', 'The video has arrived on all three devices', 2600],
    ],
  },
];

/** The screens of one step, one after the other. They start when the line reaches the step. */
function Screens({ frames, on, below = false }: { frames: Frame[]; on: boolean; below?: boolean }) {
  const reduce = useReducedMotion() ?? false;
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (!on || reduce) return;
    const id = setTimeout(() => setAt((v) => (v + 1) % frames.length), (frames[at] as Frame)[2]);
    return () => clearTimeout(id);
  }, [at, on, reduce, frames]);
  return (
    <div className="absolute inset-0 bg-[#f6f5fb]">
      {frames.map(([name, alt], i) => (
        <img
          key={name}
          src={FILES[`./shots/${name}.webp`]}
          alt={i === at ? alt : ''}
          loading="lazy"
          decoding="async"
          draggable={false}
          // The iPhone's page starts below its camera, on a strip in the colour of the dimmed page.
          className={`absolute inset-x-0 top-0 h-full w-full object-cover object-top transition-opacity duration-500 ${below && name !== 'iphone-connected' ? 'bg-[#7b7b7e] pt-[12%]' : ''} ${i === at ? 'opacity-100' : 'opacity-0'}`}
        />
      ))}
    </div>
  );
}

/**
 * "How it works": a curved line down the middle that is drawn while you scroll, with the kiwi walking at its end. The
 * steps lie left and right of it, and each one comes in when the line gets there. On phones the line is on the left.
 */
export function HowToUse() {
  const reduce = useReducedMotion() ?? false;
  const list = useRef<HTMLOListElement>(null);
  const path = useRef<SVGPathElement>(null);
  const kiwi = useRef<HTMLDivElement>(null);
  const [{ w, h, stops }, setBox] = useState<{ w: number; h: number; stops: number[] }>({ w: 0, h: 0, stops: [] });
  const [reached, setReached] = useState(reduce ? STEPS.length : 0);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight, stops: [...el.children].filter((c): c is HTMLElement => c.tagName === 'LI').map((c) => c.offsetTop + (el.clientWidth < 900 ? 22 : c.offsetHeight / 2)) });
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const wide = w >= 900;
  const d = useMemo(() => {
    if (!stops.length) return '';
    const mid = wide ? w / 2 : 20;
    const swing = wide ? 58 : 11;
    const points = [[mid, 0], ...stops.map((y, i) => [mid + (i % 2 ? -swing : swing), y]), [mid, h]] as [number, number][];
    return points.map(([x, y], i) => {
      if (!i) return `M${x} ${y}`;
      const [px, py] = points[i - 1] as [number, number];
      return `C${px} ${py + (y - py) * 0.5} ${x} ${y - (y - py) * 0.5} ${x} ${y}`;
    }).join('');
  }, [w, h, stops, wide]);

  const { scrollYProgress } = useScroll({ target: list, offset: ['start 62%', 'end 62%'] });
  const drawn = useSpring(scrollYProgress, { stiffness: 120, damping: 28, restDelta: 0.0005 });
  const place = (v: number) => {
    const line = path.current;
    if (!line || !d) return;
    const p = line.getPointAtLength(line.getTotalLength() * Math.min(1, Math.max(0, v)));
    if (kiwi.current) kiwi.current.style.transform = `translate(${p.x}px, ${p.y}px)`;
    if (!reduce) setReached(stops.filter((y) => p.y >= y - (wide ? 210 : 40)).length);
  };
  useMotionValueEvent(drawn, 'change', place);
  useLayoutEffect(() => place(drawn.get()));

  return (
    <section id="how" className="relative overflow-clip">
      <div className="wrap py-24 sm:py-32">
        <div className="mx-auto max-w-[720px] text-center">
          <h2 className="text-[clamp(2.3rem,4.6vw,4rem)] font-semibold leading-[1.02] tracking-[-0.05em] text-fg">How it works</h2>
          <p className="mx-auto mt-5 max-w-[44ch] text-balance text-[1.12rem] leading-relaxed text-fg/75">Three steps, and you only do the first two once.</p>
        </div>

        <ol ref={list} className="relative mt-16 space-y-24 pb-10 pt-10 min-[900px]:mt-20 min-[900px]:space-y-16">
          {d && (
            <svg className="pointer-events-none absolute inset-0 overflow-visible" width={w} height={h} aria-hidden="true">
              <path d={d} fill="none" stroke="#ddd6f5" strokeWidth={4} strokeLinecap="round" />
              <motion.path ref={path} d={d} fill="none" stroke="#6c4cf5" strokeWidth={4} style={{ pathLength: reduce ? 1 : drawn }} />
            </svg>
          )}
          {STEPS.map((s, i) => (
            <Step key={s.title} n={i + 1} {...s} on={i < reached} left={i % 2 === 0} reduce={reduce} x={wide ? w / 2 + (i % 2 ? -58 : 58) : 20 + (i % 2 ? -11 : 11)} />
          ))}
          {!reduce && d && (
            <div ref={kiwi} className="pointer-events-none absolute left-0 top-0 z-10 !mt-0" aria-hidden="true">
              <span className="grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white shadow-[inset_0_0_0_2px_#6c4cf5,0_4px_0_#cfc4f5] min-[900px]:h-14 min-[900px]:w-14">
                <Mark size={wide ? 30 : 24} />
              </span>
            </div>
          )}
        </ol>
      </div>
    </section>
  );
}

function Step({ n, title, text, device, frames, on, left, reduce, x }: (typeof STEPS)[number] & { n: number; on: boolean; left: boolean; reduce: boolean; x: number }) {
  // Text and picture come from their own side, towards the line.
  const from = (side: -1 | 1, children: ReactNode, className: string, delay = 0) => (
    <motion.div className={className} initial={false} animate={on ? { opacity: 1, x: 0, scale: 1 } : { opacity: 0, x: side * 70, scale: 0.94 }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 110, damping: 19, delay: on ? delay : 0 }}>
      {children}
    </motion.div>
  );
  return (
    <li className="relative grid items-center gap-9 pl-14 min-[900px]:min-h-[470px] min-[900px]:grid-cols-2 min-[900px]:gap-[230px] min-[900px]:pl-0">
      <span className={`absolute top-[22px] h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 transition-colors duration-500 min-[900px]:top-1/2 min-[900px]:h-5 min-[900px]:w-5 ${on ? 'border-primary bg-white' : 'border-[#ddd6f5] bg-white'}`} style={{ left: x }} aria-hidden="true" />
      {from(
        left ? -1 : 1,
        <>
          <h3 className="text-balance text-[clamp(1.6rem,2.7vw,2.4rem)] font-semibold leading-[1.1] tracking-[-0.04em] text-fg">
            <span className="text-primary">{n}.</span> {title}
          </h3>
          <p className="mt-4 max-w-[40ch] text-[1.1rem] leading-relaxed text-fg/75">{text}</p>
        </>,
        left ? 'min-[900px]:order-1' : 'min-[900px]:order-2',
      )}
      {from(
        left ? 1 : -1,
        device === 'laptop' ? (
          <Laptop className="-ml-6 -mr-3 min-[900px]:-mx-[9%]">
            <Screens frames={frames} on={on} />
          </Laptop>
        ) : (
          <Phone className="mx-auto w-[min(250px,74%)]">
            <Screens frames={frames} on={on} below />
          </Phone>
        ),
        left ? 'min-[900px]:order-2' : 'min-[900px]:order-1',
        0.08,
      )}
    </li>
  );
}
