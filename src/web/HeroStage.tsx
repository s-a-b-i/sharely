import { ArrowRight, Check, FileArchive, Play, Film, Image as ImageIcon, Smartphone, Tv as TvIcon } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Mark } from '../ui/bits';
import { Photo, type Scene } from './art';
import { Phone, Tablet, Tv } from './devices';

/**
 * Hero stage, product-shot style: a TV stands behind an iPad and an iPhone. The iPad shows DropKiwi's send panel
 * (files picked, two devices chosen, progress); the iPhone and the TV receive. Everything cycles through choose,
 * send and done.
 * Reduced motion: it rests on the done state.
 */
type Phase = 'choose' | 'send' | 'done';
const TIMES: Record<Phase, number> = { choose: 2600, send: 2600, done: 2600 };
const NEXT: Record<Phase, Phase> = { choose: 'send', send: 'done', done: 'choose' };
const EASE = [0.22, 1, 0.36, 1] as const;

const FILES = [
  { Icon: ImageIcon, name: 'Holiday photos', meta: '48 photos, 212 MB' },
  { Icon: Film, name: 'beach-day.mov', meta: '1.8 GB' },
  { Icon: FileArchive, name: 'project-files.zip', meta: '24 files, 96 MB' },
];
const TARGETS = [
  { Icon: Smartphone, name: 'iPhone' },
  { Icon: TvIcon, name: 'Living room TV' },
];
const STEP: Record<Phase, number> = { choose: 1, send: 2, done: 3 };

/** A kiwi mark sized in em, so it scales with the text beside it. */
const Kiwi = ({ em = 1.3 }: { em?: number }) => (
  <span className="inline-grid shrink-0 [&>svg]:h-full [&>svg]:w-full" style={{ width: `${em}em`, height: `${em}em` }}>
    <Mark />
  </span>
);

/** Type scale inside the tablet, in container units, so the screen reads the same at every size. */
const t = {
  xs: 'text-[1.87cqw]',
  sm: 'text-[2.29cqw]',
  md: 'text-[2.71cqw]',
  lg: 'text-[4.59cqw]',
};

function SendPanel({ phase }: { phase: Phase }) {
  const step = STEP[phase];
  return (
    <div className="flex h-full flex-col bg-white [container-type:size]">
      <div className="flex items-center justify-between border-b border-black/[0.06] px-[4%] py-[2.6%]">
        <span className={`flex items-center gap-1.5 font-semibold tracking-[-0.02em] text-fg ${t.md}`}>
          <Kiwi /> dropkiwi
        </span>
        <span className={`flex items-center gap-[0.4em] rounded-full bg-[#f1f1f4] px-[0.9em] py-[0.35em] text-fg ${t.xs}`}>
          <span className="h-[0.55em] w-[0.55em] rounded-full bg-emerald-500" /> 4 devices nearby
        </span>
      </div>

      <div className="grid flex-1 grid-cols-[0.9fr_1.1fr] gap-[4%] px-[4%] py-[4%]">
        <div className="flex flex-col">
          <p className={`font-normal leading-[1.08] tracking-[-0.04em] text-fg ${t.lg}`}>
            Send to your
            <br />
            own devices
          </p>
          <ol className={`mt-[8%] space-y-[5%] text-muted ${t.xs}`}>
            {['Pick files of any size', 'Choose a device nearby', 'It arrives, nothing uploaded'].map((s, i) => (
              <li key={s} className="flex items-center gap-[0.6em]">
                <span className={`grid h-[1.7em] w-[1.7em] shrink-0 place-items-center rounded-full border transition-colors duration-500 ${i < step ? 'border-primary bg-primary text-white' : 'border-black/15 text-fg'}`}>
                  {i + 1 < step ? <Check className="h-[60%] w-[60%]" strokeWidth={3} /> : i + 1}
                </span>
                {s}
              </li>
            ))}
          </ol>
        </div>

        <div className="flex flex-col rounded-[10px] bg-[#f6f6f8] p-[5%]">
          <div className="flex items-center justify-between border-b border-black/[0.07] pb-[4%]">
            <span className={`flex items-center gap-[0.5em] font-medium text-fg ${t.sm}`}>
              <span className={`grid h-[1.8em] w-[1.8em] place-items-center rounded-full border border-black/15 ${t.xs}`}>{step}/3</span>
              {phase === 'choose' ? 'Choose a device' : phase === 'send' ? 'Sending' : 'Sent'}
            </span>
            <span className="flex gap-[3px]">
              {[1, 2, 3].map((i) => (
                <span key={i} className={`h-[2px] w-[2.92cqw] rounded-full transition-colors duration-500 ${i <= step ? 'bg-primary' : 'bg-black/15'}`} />
              ))}
            </span>
          </div>

          <ul className="mt-[4%] space-y-[3%]">
            {FILES.map(({ Icon, name, meta }, i) => (
              <li key={name} className="flex items-center gap-[0.7em] rounded-[6px] bg-white px-[0.8em] py-[0.55em]">
                <Icon className="h-[2.71cqw] w-[2.71cqw] shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-medium text-fg ${t.xs}`}>{name}</span>
                  {phase === 'send' ? (
                    <span className="mt-[0.3em] block h-[2px] overflow-hidden rounded-full bg-black/[0.07]">
                      <motion.span className="block h-full bg-primary" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ delay: i * 0.35, duration: 1.6, ease: 'easeInOut' }} />
                    </span>
                  ) : (
                    <span className={`block text-muted ${t.xs}`}>{meta}</span>
                  )}
                </span>
                {phase === 'done' && <Check className="h-[2.51cqw] w-[2.51cqw] text-emerald-600" strokeWidth={3} />}
              </li>
            ))}
          </ul>

          <p className={`mt-[5%] font-medium text-fg ${t.xs}`}>Send to</p>
          <div className="mt-[2.5%] grid grid-cols-2 gap-[3%]">
            {TARGETS.map(({ Icon, name }, i) => {
              const on = i < 2;
              return (
                <span key={name} className={`flex items-center justify-center gap-[0.4em] whitespace-nowrap rounded-[5px] py-[0.7em] ${t.xs} ${on ? 'bg-primary/15 font-semibold text-primary shadow-[inset_0_0_0_1px_rgb(108_76_245/0.35)]' : 'bg-white text-fg'}`}>
                  <Icon className="h-[1.2em] w-[1.2em]" /> {name}
                </span>
              );
            })}
          </div>

          <div className="mt-auto flex items-center justify-between pt-[5%]">
            <span className={`rounded-full bg-black/[0.06] px-[1.2em] py-[0.5em] text-fg ${t.xs}`}>Back</span>
            <span className={`flex items-center gap-[0.35em] rounded-full bg-fg px-[1.2em] py-[0.5em] font-medium text-white ${t.xs}`}>
              {phase === 'done' ? 'Send more' : 'Send'} <ArrowRight className="h-[1.1em] w-[1.1em]" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function PhoneScreen({ phase }: { phase: Phase }) {
  return (
    <div className="flex h-full w-full flex-col justify-between bg-[linear-gradient(180deg,#f4f3f9,#ffffff_60%)] [container-type:size] px-[9%] pb-[10%] pt-[22%] text-fg">
      <div>
        <p className="text-[10.22cqw] font-medium text-fg/50">9:41</p>
        <p className="mt-[8%] text-[16.72cqw] font-normal leading-[1.1] tracking-[-0.03em]">
          Files from
          <br />
          your iPad
        </p>
      </div>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={phase} className="rounded-[12px] bg-white p-[9%] shadow-[0_8px_20px_-10px_rgb(16_12_40/0.3),0_0_0_1px_rgb(0_0_0/0.05)]" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.4, ease: EASE }}>
          {phase === 'choose' ? (
            <span className="flex items-center gap-[0.5em] text-[9.28cqw] font-medium">
              <Kiwi /> Ready to receive
            </span>
          ) : phase === 'send' ? (
            <>
              <span className="text-[9.28cqw] font-medium">Receiving 3 items</span>
              <span className="mt-[8%] block h-[3px] overflow-hidden rounded-full bg-black/[0.08]">
                <motion.span className="block h-full bg-primary" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: 2.3, ease: 'easeInOut' }} />
              </span>
            </>
          ) : (
            <span className="flex items-center gap-[0.5em] text-[9.28cqw] font-medium">
              <span className="grid h-[1.6em] w-[1.6em] place-items-center rounded-full bg-emerald-500 text-white">
                <Check className="h-[65%] w-[65%]" strokeWidth={3} />
              </span>
              3 items saved
            </span>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

type Tile = { kind: 'photo' | 'video' | 'zip'; scene: Scene; name: string };
const TV_TILES: Tile[] = [
  { kind: 'photo', scene: 'sunset', name: 'Holiday photos' },
  { kind: 'video', scene: 'sea', name: 'beach-day.mov' },
  { kind: 'zip', scene: 'hills', name: 'project-files.zip' },
];

/** The preview for each kind of file: a photo, a video still with a play button, a zip as an archive. */
function TilePreview({ f }: { f: Tile }) {
  if (f.kind === 'zip')
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-[6%] bg-[#efedfb] text-primary">
        <FileArchive className="h-[34%] w-[34%]" strokeWidth={1.5} />
        <span className="text-[1.2cqw] text-primary/80">24 files</span>
      </div>
    );
  return (
    <>
      <Photo scene={f.scene} />
      {f.kind === 'video' && (
        <span className="absolute left-1/2 top-1/2 grid aspect-square w-[20%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/85">
          <Play className="ml-[8%] h-[45%] w-[45%] fill-fg text-fg" />
        </span>
      )}
    </>
  );
}

/** The TV's screen: waiting, then the three items landing as big tiles, then saved. */
function TvScreen({ phase, reduce }: { phase: Phase; reduce: boolean }) {
  return (
    <div className="flex h-full w-full flex-col bg-[#f6f6f8] [container-type:size] px-[4%] pb-[4%] pt-[3%]">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-[0.5em] text-[1.65cqw] font-semibold tracking-[-0.02em] text-fg">
          <Kiwi /> dropkiwi
        </span>
        <span className="text-[1.52cqw] text-fg/50">Living room TV</span>
      </div>
      <div className="relative flex-1">
        <AnimatePresence mode="popLayout" initial={false}>
          {phase === 'choose' ? (
            <motion.div key="wait" className="absolute inset-0 flex flex-col items-center justify-center gap-[3%]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
              <span className="relative grid aspect-square w-[11%] place-items-center rounded-full bg-white shadow-[0_10px_30px_-12px_rgb(16_12_40/0.35)]">
                {!reduce && (
                  <motion.span className="absolute inset-0 rounded-full border border-primary/40" initial={{ scale: 1, opacity: 0.8 }} animate={{ scale: 1.7, opacity: 0 }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }} />
                )}
                <span className="grid h-[52%] w-[52%] [&>svg]:h-full [&>svg]:w-full">
                  <Mark />
                </span>
              </span>
              <span className="text-[1.9cqw] tracking-[-0.02em] text-fg">Ready to receive</span>
            </motion.div>
          ) : (
            <motion.div key="files" className="absolute inset-0 flex flex-col justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
              <p className="text-[2.28cqw] tracking-[-0.03em] text-fg">{phase === 'send' ? 'Receiving from iPad' : '3 items saved'}</p>
              <div className="mt-[3%] grid grid-cols-3 gap-[3%]">
                {TV_TILES.map((f, i) => (
                  <motion.div key={f.name} className="overflow-hidden rounded-[8px] bg-white shadow-[0_8px_20px_-12px_rgb(16_12_40/0.35)]" initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: phase === 'send' ? i * 0.3 : 0, duration: 0.5, ease: EASE }}>
                    <div className="relative aspect-[16/10]">
                      <TilePreview f={f} />
                      {phase === 'done' && (
                        <span className="absolute right-[6%] top-[8%] grid aspect-square w-[14%] place-items-center rounded-full bg-emerald-500 text-white">
                          <Check className="h-[62%] w-[62%]" strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <div className="px-[7%] py-[5%]">
                      <span className="block truncate text-[1.39cqw] font-medium text-fg">{f.name}</span>
                      <span className="mt-[4%] block h-[2px] overflow-hidden rounded-full bg-black/[0.07]">
                        <motion.span className="block h-full bg-primary" initial={phase === 'send' ? { width: '0%' } : false} animate={{ width: '100%' }} transition={{ delay: i * 0.35, duration: 1.6, ease: 'easeInOut' }} />
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function HeroStage() {
  const reduce = useReducedMotion() ?? false;
  const [phase, setPhase] = useState<Phase>(reduce ? 'done' : 'choose');
  useEffect(() => {
    if (reduce) return;
    const id = setTimeout(() => setPhase(NEXT[phase]), TIMES[phase]);
    return () => clearTimeout(id);
  }, [phase, reduce]);

  return (
    // Phones: the scene takes the full width and the devices grow, so their screens stay readable.
    <div className="relative mx-auto w-full max-w-[1080px] select-none pb-[40%] max-sm:-mx-3 max-sm:w-[calc(100%+1.5rem)] sm:pb-[17%]" aria-hidden="true">
      {/* The TV stands behind; the iPad and iPhone sit in front of its lower half. */}
      <Tv className="mx-auto w-[92%] sm:w-[74%]">
        <TvScreen phase={phase} reduce={reduce} />
      </Tv>
      <div className="absolute bottom-0 left-0 w-[64%] sm:w-[40%]">
        <Tablet>
          <SendPanel phase={phase} />
        </Tablet>
      </div>
      <div className="absolute bottom-0 right-[3%] w-[25%] sm:right-[7%] sm:w-[14%]">
        <Phone>
          <PhoneScreen phase={phase} />
        </Phone>
      </div>
    </div>
  );
}
