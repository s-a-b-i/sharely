import { Camera, Check, Download, Laptop, MoreVertical, Plus, Share, Tv } from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion, useInView, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { siAndroid, siApple } from 'simple-icons';
import { Mark, Qr } from '../ui/bits';
import { Brand, PhoneFrame, Photo, SCENE_LIST } from './art';

type Os = 'android' | 'ios';
const EASE = [0.22, 1, 0.36, 1] as const;

const STEPS: { title: string; text: Record<Os, string> }[] = [
  {
    title: 'Open Hopdrop on your phone',
    text: {
      android: 'Open this website in Chrome. Tap the menu, then Install app, so Hopdrop sits on your home screen.',
      ios: 'Open this website in Safari. Tap Share, then Add to Home Screen, so Hopdrop opens like an app.',
    },
  },
  {
    title: 'Scan your computer\'s code',
    text: {
      android: 'On your computer, open Hopdrop. Point your phone camera at the QR code it shows. The two devices connect.',
      ios: 'On your computer, open Hopdrop. Point the iPhone camera at the QR code it shows. The two devices connect.',
    },
  },
  {
    title: 'Pick what to send',
    text: {
      android: 'Tap Choose files and select photos, videos or any file. You can also share straight from Gallery.',
      ios: 'Tap Choose files and select from Photos or Files. Videos keep their original quality.',
    },
  },
  {
    title: 'Choose the device and send',
    text: {
      android: 'Tap your laptop or TV, then Send. Every file shows its own progress.',
      ios: 'Tap your Mac, PC or TV, then Send. Every file shows its own progress.',
    },
  },
  {
    title: 'Open it on the other screen',
    text: {
      android: 'Files land in Downloads on your computer as they arrive. Nothing was uploaded anywhere.',
      ios: 'Files land in Downloads on your computer as they arrive. Nothing was uploaded anywhere.',
    },
  },
];

/** What the phone shows for each step. Simple, readable states only. */
function Screen({ step, os }: { step: number; os: Os }) {
  const reduce = useReducedMotion();
  const ios = os === 'ios';
  const top = 'pt-[16%]';
  switch (step) {
    case 0:
      return (
        <div className={`relative flex h-full flex-col bg-[#f2f1f7] ${top}`}>
          <div className="mx-[6%] flex items-center gap-2 rounded-full bg-white px-3 py-2 text-[11px] text-muted shadow-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> hopdrop.app
            <span className="ml-auto">{ios ? <Share size={13} /> : <MoreVertical size={13} />}</span>
          </div>
          <div className="mt-[14%] flex flex-col items-center gap-2">
            <Mark size={46} />
            <span className="text-sm font-semibold text-fg">Hopdrop</span>
          </div>
          <motion.div
            className="absolute inset-x-[4%] bottom-[3%] rounded-[22px] bg-white p-4 shadow-[0_-10px_40px_-10px_rgb(40_24_120/0.3)]"
            initial={reduce ? false : { y: '110%' }}
            animate={{ y: 0 }}
            transition={{ delay: 0.5, type: 'spring', bounce: 0.2, duration: 0.6 }}
          >
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-line-strong" />
            {[ios ? 'Copy' : 'New tab', ios ? 'Add to Home Screen' : 'Install app', ios ? 'Add Bookmark' : 'Share'].map((l, i) => (
              <div key={l} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] ${i === 1 ? 'bg-primary-soft font-semibold text-primary' : 'text-fg'}`}>
                {i === 1 ? ios ? <Plus size={15} /> : <Download size={15} /> : <span className="w-[15px]" />}
                {l}
              </div>
            ))}
          </motion.div>
        </div>
      );
    case 1:
      return (
        <div className={`relative flex h-full flex-col items-center bg-[#0f0e17] ${top}`}>
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-white/70"><Camera size={13} /> Camera</span>
          <div className="relative mt-[22%] rounded-2xl bg-white p-2">
            <Qr text="https://hopdrop.app/#c=R2VX8KDM" size={130} alt="Computer pairing code" />
            {['left-0 top-0 border-l-[3px] border-t-[3px] rounded-tl-xl', 'right-0 top-0 border-r-[3px] border-t-[3px] rounded-tr-xl', 'left-0 bottom-0 border-l-[3px] border-b-[3px] rounded-bl-xl', 'right-0 bottom-0 border-r-[3px] border-b-[3px] rounded-br-xl'].map((c) => (
              <span key={c} className={`absolute h-6 w-6 -m-2 border-primary ${c}`} />
            ))}
          </div>
          <motion.div
            className="absolute inset-x-[8%] bottom-[8%] flex items-center gap-3 rounded-2xl bg-white p-3"
            initial={reduce ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1, duration: 0.5, ease: EASE }}
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-500 text-white"><Check size={16} strokeWidth={3} /></span>
            <span className="text-[12px] font-semibold text-fg">Connected to Work laptop</span>
          </motion.div>
        </div>
      );
    case 2:
      return (
        <div className={`flex h-full flex-col bg-white px-[6%] ${top}`}>
          <div className="text-[15px] font-semibold tracking-[-0.02em] text-fg">{ios ? 'Photos' : 'Gallery'}</div>
          <div className="mt-3 grid grid-cols-3 gap-1">
            {[...SCENE_LIST, ...SCENE_LIST].slice(0, 9).map((s, i) => {
              const picked = [0, 2, 4, 7].includes(i);
              return (
                <span key={i} className="relative aspect-square overflow-hidden rounded-md">
                  <Photo scene={s} />
                  {picked && (
                    <motion.span
                      className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-primary text-white ring-2 ring-white"
                      initial={reduce ? false : { scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.35 + [0, 2, 4, 7].indexOf(i) * 0.18, type: 'spring', bounce: 0.5, duration: 0.4 }}
                    >
                      <Check size={11} strokeWidth={3.5} />
                    </motion.span>
                  )}
                </span>
              );
            })}
          </div>
          <div className="mt-auto mb-[9%] rounded-full bg-primary py-3 text-center text-[13px] font-semibold text-white">Add 4 photos</div>
        </div>
      );
    case 3:
      return (
        <div className={`flex h-full flex-col bg-white px-[6%] ${top}`}>
          <div className="text-[15px] font-semibold tracking-[-0.02em] text-fg">Send to</div>
          <div className="mt-3 space-y-2">
            {[
              { name: 'Work laptop', icon: <Laptop size={16} /> },
              { name: 'Living room TV', icon: <Tv size={16} /> },
            ].map((d, i) => (
              <div key={d.name} className={`flex items-center gap-3 rounded-2xl p-3 ${i === 0 ? 'bg-fg text-white' : 'bg-alt text-fg'}`}>
                <span className={`grid h-8 w-8 place-items-center rounded-full ${i === 0 ? 'bg-white/15' : 'bg-white'}`}>{d.icon}</span>
                <span className="text-[13px] font-semibold">{d.name}</span>
                <span className="ml-auto h-2 w-2 rounded-full bg-emerald-400" />
              </div>
            ))}
          </div>
          <div className="mt-5 grid grid-cols-4 gap-1.5">
            {SCENE_LIST.slice(0, 4).map((s) => (
              <span key={s} className="aspect-square overflow-hidden rounded-md"><Photo scene={s} /></span>
            ))}
          </div>
          <div className="relative mt-auto mb-[9%] overflow-hidden rounded-full bg-primary py-3 text-center text-[13px] font-semibold text-white">
            {!reduce && <motion.span className="absolute inset-y-0 left-0 bg-white/25" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ delay: 0.6, duration: 2.2, ease: 'easeInOut' }} />}
            <span className="relative">Sending 4 photos</span>
          </div>
        </div>
      );
    default:
      return (
        <div className={`flex h-full flex-col items-center justify-center bg-white px-[8%] text-center`}>
          <motion.span
            className="grid h-20 w-20 place-items-center rounded-full bg-emerald-500 text-white shadow-[0_16px_36px_-12px_rgb(22_163_74/0.7)]"
            initial={reduce ? false : { scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', bounce: 0.45, duration: 0.6 }}
          >
            <Check size={38} strokeWidth={3} />
          </motion.span>
          <div className="mt-5 text-[17px] font-semibold tracking-[-0.02em] text-fg">Sent to Work laptop</div>
          <div className="mt-1 text-[12px] text-muted">4 photos, 38 MB</div>
          <div className="mt-6 flex -space-x-3">
            {SCENE_LIST.slice(0, 4).map((s) => (
              <span key={s} className="h-12 w-12 overflow-hidden rounded-xl ring-2 ring-white"><Photo scene={s} /></span>
            ))}
          </div>
        </div>
      );
  }
}

function Phone({ step, os }: { step: number; os: Os }) {
  const reduce = useReducedMotion();
  return (
    <PhoneFrame os={os} className="w-full">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={`${os}-${step}`}
          className="absolute inset-0"
          initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, x: -24 }}
          transition={{ duration: 0.35, ease: EASE }}
        >
          <Screen step={step} os={os} />
        </motion.div>
      </AnimatePresence>
    </PhoneFrame>
  );
}

/** One step of the list. It becomes the active step while it sits in the middle of the screen. */
function StepBlock({ i, active, os, onActive, children }: { i: number; active: boolean; os: Os; onActive: (i: number) => void; children: ReactNode }) {
  const ref = useRef<HTMLLIElement>(null);
  const inView = useInView(ref, { margin: '-45% 0px -45% 0px' });
  useEffect(() => {
    if (inView) onActive(i);
  }, [inView, i, onActive]);
  const s = STEPS[i]!;
  return (
    <li ref={ref} className="relative pl-14 lg:flex lg:min-h-[62vh] lg:items-center">
      <span className={`absolute left-0 top-0 grid h-10 w-10 place-items-center rounded-full font-mono text-sm font-medium transition-colors duration-300 lg:top-1/2 lg:-translate-y-1/2 ${active ? 'bg-primary text-white shadow-[0_10px_24px_-8px_rgb(108_76_245/0.8)]' : 'bg-white text-muted shadow-[inset_0_0_0_1px_var(--border)]'}`}>
        {i + 1}
      </span>
      <div className={`transition-opacity duration-300 ${active ? 'opacity-100' : 'lg:opacity-40'}`}>
        <h3 className="text-[1.6rem] font-semibold leading-tight tracking-[-0.035em] text-fg">{s.title}</h3>
        <p className="mt-2 max-w-[40ch] text-[1.02rem] leading-relaxed text-muted">{s.text[os]}</p>
        {/* Phones and tablets: each step shows its own screen under the text. */}
        <div className="mt-6 w-[min(260px,70vw)] lg:hidden">{children}</div>
      </div>
    </li>
  );
}

export function HowToUse() {
  const [os, setOs] = useState<Os>(() => (/iPhone|iPad|Mac/.test(navigator.userAgent) ? 'ios' : 'android'));
  const [step, setStep] = useState(0);
  return (
    <section id="how" className="relative">
      <div className="wrap py-24 sm:py-32">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h2 className="text-[clamp(2.3rem,4.4vw,3.8rem)] font-semibold leading-[1.02] tracking-[-0.05em] text-fg">How to use it</h2>
            <p className="mt-4 max-w-[44ch] text-[1.1rem] leading-relaxed text-muted">From your phone to your computer in five steps. You only connect once.</p>
          </div>
          <LayoutGroup>
            <div role="tablist" aria-label="Phone type" className="glass inline-flex rounded-full p-1.5">
              {(
                [
                  ['android', 'Android', siAndroid],
                  ['ios', 'iPhone', siApple],
                ] as const
              ).map(([k, label, icon]) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={os === k}
                  onClick={() => setOs(k)}
                  className={`relative flex h-10 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${os === k ? 'text-white' : 'text-muted hover:text-fg'}`}
                >
                  {os === k && <motion.span layoutId="os-pill" className="absolute inset-0 rounded-full bg-fg" transition={{ type: 'spring', bounce: 0.15, duration: 0.45 }} />}
                  <span className="relative"><Brand icon={icon} size={15} /></span>
                  <span className="relative">{label}</span>
                </button>
              ))}
            </div>
          </LayoutGroup>
        </div>

        <div className="mt-16 grid gap-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:gap-24">
          <ol className="relative space-y-14 lg:space-y-0">
            {/* The rail: a faint line, with a violet fill up to the active step. */}
            <span aria-hidden="true" className="absolute bottom-0 left-5 top-0 w-px bg-line-strong" />
            <motion.span aria-hidden="true" className="absolute left-5 top-0 hidden w-px origin-top bg-primary lg:block" animate={{ height: `${((step + 0.5) / STEPS.length) * 100}%` }} transition={{ duration: 0.5, ease: EASE }} />
            {STEPS.map((_, i) => (
              <StepBlock key={i} i={i} active={i === step} os={os} onActive={setStep}>
                <PhoneFrame os={os}>
                  <Screen step={i} os={os} />
                </PhoneFrame>
              </StepBlock>
            ))}
          </ol>
          <div className="hidden lg:block">
            <div className="sticky top-[calc(50vh-300px)] mx-auto w-[290px]">
              <Phone step={step} os={os} />
              <div className="mt-6 flex justify-center gap-1.5">
                {STEPS.map((_, i) => (
                  <span key={i} className={`h-1.5 rounded-full transition-all duration-300 ${i === step ? 'w-6 bg-primary' : 'w-1.5 bg-line-strong'}`} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
