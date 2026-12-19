import { Lock, Pause, Play, WifiOff } from 'lucide-react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { siAndroid, siApple, siGooglechrome, siGoogletv, siLinux } from 'simple-icons';
import { Qr } from '../ui/bits';
import { Brand, Photo } from './art';

const EASE = [0.22, 1, 0.36, 1] as const;

/** A bento cell that rises in once when it scrolls into view. */
function Cell({ i, className = '', children }: { i: number; className?: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ delay: [0, 0.08, 0.14, 0.18, 0.22][i] ?? 0, duration: 0.7, ease: EASE }}
      className={`relative overflow-hidden rounded-[30px] p-7 sm:p-8 ${className}`}
    >
      {children}
    </motion.div>
  );
}

function Title({ children, sub, light = false }: { children: ReactNode; sub: ReactNode; light?: boolean }) {
  return (
    <div className="relative z-10 max-w-[320px]">
      <h3 className={`text-[1.4rem] font-semibold leading-tight tracking-[-0.035em] ${light ? 'text-white' : 'text-fg'}`}>{children}</h3>
      <p className={`mt-2 text-[0.95rem] leading-relaxed ${light ? 'text-white/65' : 'text-muted'}`}>{sub}</p>
    </div>
  );
}

/** Big files: a stack of large files fans out, sizes climbing. */
function SizeCell() {
  const reduce = useReducedMotion();
  const files: { name: string; size: string; scene: 'sunset' | 'night' | 'hills' }[] = [
    { name: 'Wedding film.mov', size: '38.4 GB', scene: 'sunset' },
    { name: 'Raw photos.zip', size: '12.1 GB', scene: 'night' },
    { name: 'Drone 4K.mp4', size: '6.7 GB', scene: 'hills' },
  ];
  return (
    <Cell i={0} className="flex min-h-[420px] flex-col bg-[radial-gradient(120%_90%_at_85%_100%,#6c4cf5_0%,#8f76ff_38%,#e6defe_72%,#fff_100%)] lg:row-span-2 lg:min-h-0">
      <Title sub="Files stream to disk as they arrive, so a 40 GB film needs no more memory than a photo.">No size limit</Title>
      <div className="relative mt-auto h-[230px]">
        {files.map((f, i) => (
          <motion.div
            key={f.name}
            className="absolute bottom-0 left-0 flex w-[min(320px,85%)] items-center gap-3 rounded-2xl bg-white/90 p-3 shadow-[0_24px_40px_-18px_rgb(40_24_120/0.5)] backdrop-blur"
            initial={reduce ? false : { y: 0, rotate: 0, opacity: 0 }}
            whileInView={{ y: -i * 62, x: i * 22, rotate: [-3, 2, -1][i], opacity: 1 }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ delay: 0.25 + i * 0.12, type: 'spring', bounce: 0.25, duration: 0.8 }}
            style={{ zIndex: 3 - i }}
          >
            <span className="h-11 w-11 shrink-0 overflow-hidden rounded-xl"><Photo scene={f.scene} /></span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-fg">{f.name}</span>
              <span className="block text-xs text-muted">{f.size}</span>
            </span>
          </motion.div>
        ))}
        <div className="pointer-events-none absolute -bottom-6 right-0 text-[clamp(7rem,14vw,12rem)] font-semibold leading-none tracking-[-0.08em] text-white/95 [text-shadow:0_20px_60px_rgb(60_30_200/0.35)]">∞</div>
      </div>
    </Cell>
  );
}

/** Private: a lock with rings that ripple out once in view. */
function PrivateCell() {
  const reduce = useReducedMotion();
  return (
    <Cell i={1} className="min-h-[300px] bg-fg">
      <Title light sub="End-to-end encrypted. Files never touch a server, and there is no account.">Private by design</Title>
      <div className="absolute bottom-7 right-7 grid h-28 w-28 place-items-center">
        {!reduce &&
          [0, 1, 2].map((k) => (
            <motion.span
              key={k}
              className="absolute inset-0 rounded-[34px] border border-primary/60"
              initial={{ scale: 1, opacity: 0 }}
              whileInView={{ scale: [1, 1.9], opacity: [0.7, 0] }}
              viewport={{ once: false, amount: 0.5 }}
              transition={{ duration: 2.4, delay: k * 0.8, repeat: Infinity, ease: 'easeOut' }}
            />
          ))}
        <span className="relative grid h-28 w-28 place-items-center rounded-[34px] bg-[radial-gradient(circle_at_35%_30%,#8f76ff,#5232e3)] text-white shadow-[0_20px_40px_-12px_rgb(108_76_245/0.8)]">
          <Lock size={42} strokeWidth={1.8} />
        </span>
      </div>
    </Cell>
  );
}

/** Pair once: a real QR code with a scan line sweeping over it. */
function PairCell() {
  const reduce = useReducedMotion();
  return (
    <Cell i={2} className="glass min-h-[300px]">
      <Title sub="Scan the code with your phone's camera. Both devices remember each other.">Pair once</Title>
      <div className="absolute bottom-7 right-7 overflow-hidden rounded-2xl shadow-[var(--lift)]">
        <Qr text="https://hopdrop.app/#c=K7QM2XPA" size={104} alt="Example pairing QR code" />
        {!reduce && (
          <motion.span
            className="absolute inset-x-2 h-[3px] rounded-full bg-primary shadow-[0_0_14px_3px_rgb(108_76_245/0.55)]"
            animate={{ top: ['10%', '88%', '10%'] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}
      </div>
    </Cell>
  );
}

/** Resume: the bar fills, the Wi-Fi drops, it pauses, then picks up from the same point. Loops while visible. */
function ResumeCell() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.5 });
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0); // 0 filling to 46%, 1 dropped, 2 resuming to 100%, 3 done
  useEffect(() => {
    if (!inView || reduce) return;
    const id = setTimeout(() => setStep((s) => (s + 1) % 4), [1500, 1300, 1600, 1400][step]);
    return () => clearTimeout(id);
  }, [step, inView, reduce]);
  const width = reduce ? '100%' : ['46%', '46%', '100%', '100%'][step];
  const label = reduce ? 'Done' : ['Sending', 'Connection lost', 'Resuming', 'Done'][step];
  return (
    <Cell i={3} className="glass min-h-[300px]">
      <div ref={ref}>
        <Title sub="If the Wi-Fi drops, the transfer pauses and continues from the last byte.">Picks up where it stopped</Title>
      </div>
      <div className="absolute inset-x-7 bottom-8">
        <div className="mb-3 flex items-center gap-2 text-sm font-medium">
          <span className={`grid h-7 w-7 place-items-center rounded-full ${step === 1 && !reduce ? 'bg-amber-100 text-amber-700' : 'bg-primary-soft text-primary'}`}>
            {step === 1 && !reduce ? <WifiOff size={14} strokeWidth={2.2} /> : step === 0 || step === 2 ? <Play size={13} strokeWidth={2.4} /> : <Pause size={13} strokeWidth={2.4} />}
          </span>
          <span className="text-fg">{label}</span>
          <span className="ml-auto tabular-nums text-muted">{width}</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-primary-soft">
          <motion.div className={`h-full rounded-full ${step === 1 && !reduce ? 'bg-amber-400' : 'bg-[linear-gradient(90deg,#6c4cf5,#9a83ff)]'}`} animate={{ width }} transition={{ duration: step === 0 || step === 2 ? 1.2 : 0.3, ease: [0.45, 0, 0.25, 1] }} />
        </div>
      </div>
    </Cell>
  );
}

/** Every screen: platform logos light up one after another. */
function ScreensCell() {
  const reduce = useReducedMotion();
  const [on, setOn] = useState(0);
  const list = [siApple, siAndroid, siGooglechrome, siLinux, siGoogletv];
  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setOn((v) => (v + 1) % list.length), 1100);
    return () => clearInterval(id);
  }, [reduce, list.length]);
  return (
    <Cell i={4} className="glass min-h-[300px]">
      <Title sub="iPhone, Android, Mac, Windows, Linux, Chromebook and TV. If it has a modern browser, it works.">Every screen you own</Title>
      <div className="absolute inset-x-7 bottom-8 flex flex-wrap gap-2.5">
        {list.map((icon, i) => (
          <span
            key={icon.slug}
            className={`grid h-12 w-12 place-items-center rounded-full transition-[background-color,color,box-shadow,transform] duration-300 ${i === on ? 'scale-110 bg-primary text-white shadow-[0_10px_24px_-8px_rgb(108_76_245/0.8)]' : 'bg-white text-fg shadow-[inset_0_0_0_1px_var(--border)]'}`}
          >
            <Brand icon={icon} size={20} />
          </span>
        ))}
      </div>
    </Cell>
  );
}

export function Features() {
  return (
    <section id="features" className="relative">
      <div className="wrap py-24 sm:py-32">
        <h2 className="max-w-[16ch] text-[clamp(2.3rem,4.4vw,3.8rem)] font-semibold leading-[1.02] tracking-[-0.05em] text-fg">Built for the big files your chat apps refuse.</h2>
        <p className="mt-4 max-w-[46ch] text-[1.1rem] leading-relaxed text-muted">Everything goes straight from one device to the other. Nothing waits on a server.</p>
        <div className="mt-12 grid gap-4 lg:grid-cols-[1.3fr_1fr_1fr] lg:grid-rows-[300px_300px]">
          <SizeCell />
          <PrivateCell />
          <PairCell />
          <ResumeCell />
          <ScreensCell />
        </div>
      </div>
    </section>
  );
}
