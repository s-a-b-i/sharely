import { Camera, Check, Download, FileImage, Laptop as LaptopIcon, MoreVertical, Plus, Share } from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion, useInView, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { siAndroid, siApple } from 'simple-icons';
import { Mark, Qr } from '../ui/bits';
import { Boot, Brand, Photo, SCENE_LIST } from './art';
import { Laptop, Phone } from './devices';

/**
 * "How to use": five steps, each showing BOTH devices side by side (the phone and the computer) and what happens on
 * each. The Android / iPhone toggle swaps the phone (Pixel or iPhone) and its wording. On wide screens the devices
 * stay pinned while the steps scroll past; on phones every step carries its own pair of devices.
 */
type Os = 'android' | 'ios';
const EASE = [0.22, 1, 0.36, 1] as const;
const PICKED = [0, 2, 4, 7];

const STEPS: { title: string; phone: Record<Os, string>; computer: string }[] = [
  {
    title: 'Open DropKiwi on both',
    phone: {
      android: 'Open the website in Chrome, tap the menu, then Install app.',
      ios: 'Open the website in Safari, tap Share, then Add to Home Screen.',
    },
    computer: 'Open the website or the extension. It shows a QR code.',
  },
  {
    title: 'Scan to connect',
    phone: { android: 'Point the camera at the QR code.', ios: 'Point the iPhone camera at the QR code.' },
    computer: 'The phone appears as connected. You only do this once.',
  },
  {
    title: 'Pick what to send',
    phone: { android: 'Tap Choose files and pick photos, videos or any file.', ios: 'Tap Choose files and pick from Photos or Files.' },
    computer: 'Waits, ready to receive.',
  },
  {
    title: 'Send',
    phone: { android: 'Tap the laptop, then Send.', ios: 'Tap the Mac, then Send.' },
    computer: 'Shows each file arriving with its progress.',
  },
  {
    title: 'It is there',
    phone: { android: 'Shows Sent.', ios: 'Shows Sent.' },
    computer: 'The files are in Downloads. Nothing was uploaded anywhere.',
  },
];

const phoneName = (os: Os) => (os === 'ios' ? 'iPhone' : 'Pixel');

/** What the phone shows at each step. */
function PhoneScreen({ step, os }: { step: number; os: Os }) {
  const reduce = useReducedMotion();
  const ios = os === 'ios';
  const top = 'pt-[17%]';
  if (step === 0)
    return (
      <div className={`relative flex h-full flex-col bg-[#f2f1f7] ${top}`}>
        <div className="mx-[6%] flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1.5 text-[9px] text-muted shadow-sm">
          dropkiwi.app<span className="ml-auto">{ios ? <Share size={11} /> : <MoreVertical size={11} />}</span>
        </div>
        <div className="mt-[16%] flex flex-col items-center gap-1.5">
          <Mark size={40} />
          <span className="text-[11px] font-semibold text-fg">DropKiwi</span>
        </div>
        <motion.div
          className="absolute inset-x-[4%] bottom-[3%] rounded-[18px] bg-white p-2.5 shadow-[0_-10px_40px_-10px_rgb(40_24_120/0.3)]"
          initial={reduce ? false : { y: '110%' }}
          animate={{ y: 0 }}
          transition={{ delay: 1.9, type: 'spring', bounce: 0.2, duration: 0.6 }}
        >
          {[ios ? 'Copy' : 'New tab', ios ? 'Add to Home Screen' : 'Install app', ios ? 'Add Bookmark' : 'Share'].map((l, i) => (
            <div key={l} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[10px] ${i === 1 ? 'bg-primary-soft font-semibold text-primary' : 'text-fg'}`}>
              {i === 1 ? ios ? <Plus size={12} /> : <Download size={12} /> : <span className="w-3" />}
              {l}
            </div>
          ))}
        </motion.div>
      </div>
    );
  if (step === 1)
    return (
      <div className={`relative flex h-full flex-col items-center bg-[#0f0e17] ${top}`}>
        <span className="flex items-center gap-1 text-[9px] font-medium text-white/70"><Camera size={11} /> Camera</span>
        <div className="relative mt-[22%] rounded-xl bg-white p-1.5">
          <Qr text="https://dropkiwi.app/#c=R2VX8KDM" size={84} alt="" />
          <motion.span className="absolute inset-x-1 h-[2px] bg-primary shadow-[0_0_10px_2px_rgb(108_76_245/0.6)]" animate={reduce ? undefined : { top: ['12%', '86%', '12%'] }} transition={{ duration: 1.8, repeat: Infinity }} />
        </div>
        <motion.div className="absolute inset-x-[7%] bottom-[8%] flex items-center justify-center gap-1.5 sm:justify-start overflow-hidden rounded-xl bg-white p-1.5" initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.2, duration: 0.5, ease: EASE }}>
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-500 text-white"><Check size={13} strokeWidth={3} /></span>
          <span className="hidden min-w-0 truncate text-[10px] font-semibold text-fg sm:inline">Connected</span>
        </motion.div>
      </div>
    );
  if (step === 2)
    return (
      <div className={`flex h-full flex-col bg-white px-[6%] ${top}`}>
        <div className="text-[12px] font-semibold text-fg">{ios ? 'Photos' : 'Gallery'}</div>
        <div className="mt-2 grid grid-cols-3 gap-[3px]">
          {[...SCENE_LIST, ...SCENE_LIST].slice(0, 9).map((s, i) => (
            <span key={i} className="relative aspect-square overflow-hidden rounded-[5px]">
              <Photo scene={s} />
              {PICKED.includes(i) && (
                <motion.span className="absolute right-[6%] top-[6%] grid h-3.5 w-3.5 place-items-center rounded-full bg-primary text-white ring-1 ring-white" initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 + PICKED.indexOf(i) * 0.18, type: 'spring', bounce: 0.5, duration: 0.4 }}>
                  <Check size={8} strokeWidth={4} />
                </motion.span>
              )}
            </span>
          ))}
        </div>
        <div className="mb-[9%] mt-auto rounded-full bg-primary py-2 text-center text-[10px] font-semibold text-white">Add 4 photos</div>
      </div>
    );
  if (step === 3)
    return (
      <div className={`flex h-full flex-col bg-white px-[6%] ${top}`}>
        <div className="text-[12px] font-semibold text-fg">Send to</div>
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-fg p-2 text-white">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-white/15"><LaptopIcon size={12} /></span>
          <span className="text-[10px] font-semibold">MacBook</span>
          <span className="ml-auto h-1.5 w-1.5 rounded-full bg-emerald-400" />
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1">
          {SCENE_LIST.slice(0, 4).map((s) => (
            <span key={s} className="aspect-square overflow-hidden rounded-[4px]"><Photo scene={s} /></span>
          ))}
        </div>
        <div className="relative mb-[9%] mt-auto overflow-hidden rounded-full bg-primary py-2 text-center text-[10px] font-semibold text-white">
          {!reduce && <motion.span className="absolute inset-y-0 left-0 bg-white/25" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ delay: 0.4, duration: 2.4, ease: 'easeInOut' }} />}
          <span className="relative">Sending 4 photos</span>
        </div>
      </div>
    );
  return (
    <div className="flex h-full flex-col items-center justify-center bg-white px-[8%] text-center">
      <motion.span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-500 text-white" initial={reduce ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', bounce: 0.45, duration: 0.6 }}>
        <Check size={28} strokeWidth={3} />
      </motion.span>
      <div className="mt-3 text-[12px] font-semibold text-fg">Sent to MacBook</div>
      <div className="text-[9px] text-muted">4 photos</div>
    </div>
  );
}

/** What the computer shows at the same step. */
function ComputerScreen({ step, os }: { step: number; os: Os }) {
  const reduce = useReducedMotion();
  const name = phoneName(os);
  const center = 'flex h-full flex-col items-center justify-center gap-2 bg-[#fbfaff] text-center';
  if (step === 0 || step === 1)
    return (
      <div className={center}>
        <div className="relative">
          <Qr text="https://dropkiwi.app/#c=K7QM2XPA" size={64} alt="" />
          {step === 1 && (
            <motion.span className="absolute inset-0 grid place-items-center rounded-xl bg-white/90" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2, duration: 0.3 }}>
              <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-500 text-white"><Check size={16} strokeWidth={3} /></span>
            </motion.span>
          )}
        </div>
        <span className="text-[10px] font-semibold text-fg">{step === 1 ? `${name} connected` : 'Scan to connect'}</span>
      </div>
    );
  if (step === 2)
    return (
      <div className={center}>
        <Mark size={26} />
        <span className="text-[10px] font-semibold text-fg">Ready to receive</span>
        <span className="flex items-center gap-1 text-[8px] text-muted"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{name} online</span>
      </div>
    );
  const done = step === 4;
  return (
    <div className="flex h-full flex-col justify-center gap-1.5 bg-[#fbfaff] px-[14%]">
      <span className="text-[10px] font-semibold text-fg">{done ? 'Saved to Downloads' : `Receiving from ${name}`}</span>
      {SCENE_LIST.slice(0, 4).map((s, i) => (
        <div key={s} className="flex items-center gap-1.5">
          <span className="h-4 w-4 shrink-0 overflow-hidden rounded-[3px]"><Photo scene={s} /></span>
          <span className="flex-1">
            <span className="block h-1 overflow-hidden rounded-full bg-primary-soft">
              <motion.span className={`block h-full rounded-full ${done ? 'bg-emerald-500' : 'bg-primary'}`} initial={reduce || done ? false : { width: '0%' }} animate={{ width: '100%' }} transition={{ delay: 0.4 + i * 0.35, duration: 1.1, ease: 'easeInOut' }} />
            </span>
          </span>
          {done ? <Check size={9} strokeWidth={3} className="text-emerald-600" /> : <FileImage size={9} className="text-muted" />}
        </div>
      ))}
    </div>
  );
}

/** The pair of devices for one step. The first step starts each device with its maker's logo. */
function Pair({ step, os, animated = true }: { step: number; os: Os; animated?: boolean }) {
  const reduce = useReducedMotion();
  const swap = (key: string, node: ReactNode) =>
    animated ? (
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={key} className="absolute inset-0" initial={reduce ? { opacity: 0 } : { opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={reduce ? { opacity: 0 } : { opacity: 0, x: -18 }} transition={{ duration: 0.35, ease: EASE }}>
          {node}
        </motion.div>
      </AnimatePresence>
    ) : (
      <div className="absolute inset-0">{node}</div>
    );
  return (
    <div className="grid grid-cols-[minmax(0,0.36fr)_minmax(0,1fr)] items-end gap-[6%]">
      <div>
        <Phone os={os}>
          {swap(`p-${os}-${step}`, step === 0 ? <Boot logo={os === 'ios' ? 'apple' : 'google'} dark={os === 'ios'}><PhoneScreen step={0} os={os} /></Boot> : <PhoneScreen step={step} os={os} />)}
        </Phone>
        <p className="mt-4 text-center text-[0.8rem] text-muted">{os === 'ios' ? 'iPhone' : 'Android phone'}</p>
      </div>
      <div>
        <Laptop>
          {swap(`c-${os}-${step}`, step === 0 ? <Boot logo="apple"><ComputerScreen step={0} os={os} /></Boot> : <ComputerScreen step={step} os={os} />)}
        </Laptop>
        <p className="mt-4 text-center text-[0.8rem] text-muted">Computer</p>
      </div>
    </div>
  );
}

/** One step of the list. It becomes the active step while it sits in the middle of the screen. */
function StepBlock({ i, active, os, onActive }: { i: number; active: boolean; os: Os; onActive: (i: number) => void }) {
  const ref = useRef<HTMLLIElement>(null);
  const inView = useInView(ref, { margin: '-45% 0px -45% 0px' });
  useEffect(() => {
    if (inView) onActive(i);
  }, [inView, i, onActive]);
  const s = STEPS[i]!;
  return (
    <li ref={ref} className="relative pl-14 lg:flex lg:min-h-[58vh] lg:items-center">
      <span className={`absolute left-0 top-0 grid h-10 w-10 place-items-center rounded-full border text-sm tabular-nums transition-colors duration-300 lg:top-1/2 lg:-translate-y-1/2 ${active ? 'border-primary bg-primary text-white' : 'border-black/15 bg-[#f7f7f9] text-fg'}`}>
        {i + 1}
      </span>
      <div className={`w-full transition-opacity duration-300 ${active ? 'opacity-100' : 'lg:opacity-40'}`}>
        <h3 className="text-[clamp(1.5rem,2.2vw,1.9rem)] font-normal leading-tight tracking-[-0.04em] text-fg">{s.title}</h3>
        <dl className="mt-4 grid max-w-[46ch] border-t border-black/10 text-[0.96rem] leading-relaxed">
          <div className="flex gap-4 border-b border-black/10 py-3">
            <dt className="w-20 shrink-0 text-[0.8rem] text-primary">Phone</dt>
            <dd className="text-fg/75">{s.phone[os]}</dd>
          </div>
          <div className="flex gap-4 border-b border-black/10 py-3">
            <dt className="w-20 shrink-0 text-[0.8rem] text-muted">Computer</dt>
            <dd className="text-fg/75">{s.computer}</dd>
          </div>
        </dl>
        {/* Phones and tablets: each step shows its own pair of devices under the text. */}
        <div className="mt-6 max-w-[440px] lg:hidden">
          <Pair step={i} os={os} animated={false} />
        </div>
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
            <h2 className="text-[clamp(2.3rem,4.4vw,3.8rem)] font-normal leading-[1.02] tracking-[-0.05em] text-fg">The simple way to send</h2>
            <p className="mt-4 max-w-[46ch] text-[1.1rem] leading-relaxed text-muted">Your phone and your computer, side by side, in five steps. You only connect once.</p>
          </div>
          <LayoutGroup>
            <div role="tablist" aria-label="Phone type" className="inline-flex rounded-full bg-white p-1 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)]">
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

        <div className="mt-16 grid gap-16 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
          <ol className="relative space-y-14 lg:space-y-0">
            <span aria-hidden="true" className="absolute bottom-0 left-5 top-0 w-px bg-black/10" />
            <motion.span aria-hidden="true" className="absolute left-5 top-0 hidden w-px origin-top bg-primary lg:block" animate={{ height: `${((step + 0.5) / STEPS.length) * 100}%` }} transition={{ duration: 0.5, ease: EASE }} />
            {STEPS.map((_, i) => (
              <StepBlock key={i} i={i} active={i === step} os={os} onActive={setStep} />
            ))}
          </ol>
          <div className="hidden lg:block">
            <div className="sticky top-[calc(50vh-230px)]">
              <Pair step={step} os={os} />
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
