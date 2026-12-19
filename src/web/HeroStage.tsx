import { Check } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Mark } from '../ui/bits';
import { LaptopFrame, PhoneFrame, Photo, TvFrame, type Scene } from './art';

/**
 * Hero: three devices standing in a row. The phone picks photos and sends them; a photo arcs to the laptop or the TV,
 * whose screen shows a progress ring and then a check. Only simple states are shown: picking, sending, receiving,
 * saved. Reduced motion: the saved state, nothing moves.
 */
type Phase = 'pick' | 'send' | 'recv' | 'done';
type Target = 'laptop' | 'tv';
const PLAN: { to: Target; scene: Scene; picked: number[] }[] = [
  { to: 'laptop', scene: 'sunset', picked: [0, 2, 3] },
  { to: 'tv', scene: 'sea', picked: [1, 4] },
  { to: 'laptop', scene: 'hills', picked: [2, 5] },
];
const GRID: Scene[] = ['sunset', 'sea', 'hills', 'dusk', 'night', 'sand'];
const TIMES: Record<Phase, number> = { pick: 1000, send: 1000, recv: 1900, done: 1700 };
const NEXT: Record<Phase, Phase> = { pick: 'send', send: 'recv', recv: 'done', done: 'pick' };
const EASE = [0.22, 1, 0.36, 1] as const;

// Where the flying photo travels, as shares of the stage (the layer is the stage's size).
const FLIGHT: Record<Target, { x: string[]; y: string[] }> = {
  laptop: { x: ['0%', '18%', '36%'], y: ['0%', '-26%', '-10%'] },
  tv: { x: ['0%', '40%', '75%'], y: ['0%', '-40%', '-6%'] },
};

function Receiver({ active, phase, scene, big }: { active: boolean; phase: Phase; scene: Scene; big?: boolean }) {
  const size = big ? 92 : 64;
  const showing = active && (phase === 'recv' || phase === 'done');
  return (
    <div className="grid h-full place-items-center">
      <AnimatePresence mode="popLayout" initial={false}>
        {!showing ? (
          <motion.div key="idle" className="flex flex-col items-center gap-2 text-muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
            <Mark size={big ? 30 : 22} />
            <span className={`${big ? 'text-sm' : 'text-[11px]'} font-medium`}>Ready</span>
          </motion.div>
        ) : (
          <motion.div key="busy" className="flex flex-col items-center gap-2.5" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }}>
            <span className="relative grid place-items-center" style={{ width: size, height: size }}>
              <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden="true">
                <circle cx={size / 2} cy={size / 2} r={size / 2 - 4} fill="none" stroke="var(--bg-alt)" strokeWidth="5" />
                <motion.circle
                  cx={size / 2}
                  cy={size / 2}
                  r={size / 2 - 4}
                  fill="none"
                  stroke={phase === 'done' ? '#16a34a' : 'var(--primary)'}
                  strokeWidth="5"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: TIMES.recv / 1000, ease: [0.45, 0, 0.25, 1] }}
                />
              </svg>
              <span className="relative overflow-hidden rounded-full" style={{ width: size - 18, height: size - 18 }}>
                <Photo scene={scene} />
                {phase === 'done' && (
                  <motion.span className="absolute inset-0 grid place-items-center bg-emerald-600/85 text-white" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
                    <motion.span initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: 'spring', bounce: 0.45, duration: 0.5 }}>
                      <Check size={big ? 30 : 22} strokeWidth={3} />
                    </motion.span>
                  </motion.span>
                )}
              </span>
            </span>
            <span className={`${big ? 'text-sm' : 'text-[11px]'} font-semibold ${phase === 'done' ? 'text-emerald-700' : 'text-fg'}`}>{phase === 'done' ? 'Saved' : 'Receiving'}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function HeroStage() {
  const reduce = useReducedMotion() ?? false;
  const [n, setN] = useState(0);
  const [phase, setPhase] = useState<Phase>(reduce ? 'done' : 'pick');
  useEffect(() => {
    if (reduce) return;
    const id = setTimeout(() => {
      if (phase === 'done') setN((v) => v + 1);
      setPhase(NEXT[phase]);
    }, TIMES[phase]);
    return () => clearTimeout(id);
  }, [phase, reduce]);
  const plan = PLAN[n % PLAN.length]!;

  return (
    <div className="relative mx-auto aspect-[2.55/1] w-full max-w-[1180px] select-none" aria-hidden="true">
      {/* Floor: a soft violet pool the devices stand on. */}
      <div className="absolute inset-x-[8%] bottom-[2%] h-[22%] rounded-[50%] bg-primary/25 blur-3xl" />

      {/* Phone */}
      <div className="absolute bottom-[6%] left-[2%] w-[15.5%]">
        <PhoneFrame>
          <div className="flex h-full flex-col px-[8%] pb-[9%] pt-[17%]">
            <div className="text-[clamp(8px,1vw,13px)] font-semibold tracking-[-0.02em] text-fg">Photos</div>
            <div className="mt-[6%] grid grid-cols-3 gap-[4%]">
              {GRID.map((s, i) => {
                const on = plan.picked.includes(i) && phase !== 'done';
                return (
                  <span key={s} className={`relative aspect-square overflow-hidden rounded-[18%] transition-[outline-color] duration-300 ${on ? 'outline outline-2 outline-offset-1 outline-primary' : 'outline outline-2 outline-transparent'}`}>
                    <Photo scene={s} />
                    {on && <span className="absolute right-[6%] top-[6%] grid aspect-square w-[34%] place-items-center rounded-full bg-primary text-white"><Check size={8} strokeWidth={4} /></span>}
                  </span>
                );
              })}
            </div>
            <div className="mt-auto">
              <div className="relative h-[clamp(22px,2.6vw,34px)] overflow-hidden rounded-full bg-primary text-center text-[clamp(7px,0.85vw,11px)] font-semibold leading-[clamp(22px,2.6vw,34px)] text-white">
                {phase === 'send' && <motion.span className="absolute inset-y-0 left-0 bg-white/25" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: 0.9, ease: 'easeInOut' }} />}
                <span className="relative">{phase === 'pick' ? `Send to ${plan.to === 'tv' ? 'TV' : 'Laptop'}` : phase === 'send' ? 'Sending…' : 'Sent'}</span>
              </div>
            </div>
          </div>
        </PhoneFrame>
      </div>

      {/* Laptop */}
      <LaptopFrame className="absolute bottom-[6%] left-[24%] w-[44%]">
        <Receiver active={plan.to === 'laptop'} phase={phase} scene={plan.scene} big />
      </LaptopFrame>

      {/* TV */}
      <TvFrame className="absolute bottom-[6%] right-[1%] w-[27%]">
        <Receiver active={plan.to === 'tv'} phase={phase} scene={plan.scene} />
      </TvFrame>

      {/* The photo in flight: a stage-sized layer moved by transform, so the percentages are shares of the stage. */}
      <AnimatePresence>
        {!reduce && phase === 'send' && (
          <motion.div
            key={`f${n}`}
            className="pointer-events-none absolute inset-0 z-10"
            initial={{ x: '0%', y: '0%' }}
            animate={{ x: FLIGHT[plan.to].x, y: FLIGHT[plan.to].y }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={{ duration: 0.95, ease: EASE, times: [0, 0.5, 1] }}
          >
            <motion.div
              className="absolute left-[6.5%] top-[52%] aspect-square w-[6.5%] overflow-hidden rounded-[22%] shadow-[0_18px_36px_-12px_rgb(96_64_238/0.7)] ring-2 ring-white"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: [0.6, 1.15, 0.85], opacity: [0, 1, 1] }}
              transition={{ duration: 0.95, times: [0, 0.4, 1] }}
            >
              <Photo scene={plan.scene} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
