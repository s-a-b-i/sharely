import { Plus } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { Phone } from './devices';
import { Mark } from '../ui/bits';
import { FOCUS } from '../ui/components';

/**
 * Why DropKiwi, in three parts:
 * 1. a dark story panel (why it exists) with a phone showing the brand wallpaper;
 * 2. DropKiwi in numbers: big numerals over hairlines, each with a numbered label;
 * 3. what you get: a list that opens one row at a time.
 */
const EASE = [0.22, 1, 0.36, 1] as const;

const NUMBERS = [
  { label: 'Uploaded to a server', value: '0', unit: 'MB', note: 'Files go straight to the other device.' },
  { label: 'File size limit', value: 'None', unit: '', note: 'A photo or a 40 GB folder, the same way.' },
  { label: 'To pair a new device', value: '1', unit: 'scan', note: 'Scan a QR code once. After that it just connects.' },
];

const POINTS = [
  { title: 'Private by design', body: 'The connection is encrypted and runs between your two devices. Nothing is uploaded or kept anywhere else.' },
  { title: 'Any file, any size', body: 'Photos, videos, whole folders. Files stream from one device to the other, so size does not matter.' },
  { title: 'Picks up where it stopped', body: 'If the connection drops, the transfer resumes instead of starting over.' },
  { title: 'Every device you own', body: 'Phones, tablets, computers and TVs. If it has a modern browser, it works.' },
];

function Reveal({ delay = 0, className = '', children }: { delay?: number; className?: string; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} initial={reduce ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.25 }} transition={{ delay, duration: 0.7, ease: EASE }}>
      {children}
    </motion.div>
  );
}

function List() {
  const [open, setOpen] = useState(0);
  const reduce = useReducedMotion();
  return (
    <ul className="border-t border-black/10">
      {POINTS.map((p, i) => {
        const on = open === i;
        return (
          <li key={p.title} className="border-b border-black/10">
            <button type="button" aria-expanded={on} onClick={() => setOpen(on ? -1 : i)} className={`group flex w-full items-center gap-5 py-6 text-left ${FOCUS}`}>
              <span className="w-8 text-[0.85rem] tabular-nums text-muted">0{i + 1}</span>
              <span className="flex-1 text-[clamp(1.2rem,1.8vw,1.55rem)] font-normal tracking-[-0.03em] text-fg">{p.title}</span>
              <span className={`grid h-9 w-9 place-items-center rounded-full border transition-[transform,background-color,border-color,color] duration-300 ${on ? 'rotate-45 border-primary bg-primary text-white' : 'border-black/15 text-fg group-hover:border-black/30'}`}>
                <Plus size={16} strokeWidth={1.8} />
              </span>
            </button>
            <AnimatePresence initial={false}>
              {on && (
                <motion.div initial={reduce ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: EASE }} className="overflow-hidden">
                  <p className="max-w-[52ch] pb-6 pl-[3.25rem] text-[1rem] leading-relaxed text-muted">{p.body}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </li>
        );
      })}
    </ul>
  );
}

export function Features() {
  return (
    <section id="features" className="relative">
      <div className="wrap space-y-5">
        {/* 1. Story panel. */}
        <Reveal>
          <div className="relative grid overflow-hidden rounded-[28px] bg-[#0f0b1f] text-white lg:grid-cols-[1.2fr_0.8fr]">
            <div className="relative px-8 py-14 sm:px-14 sm:py-20">
              <h2 className="text-[clamp(2.2rem,4.4vw,3.8rem)] font-normal leading-[1.02] tracking-[-0.05em]">
                Made for the files
                <br />
                chat apps refuse
              </h2>
              <div className="mt-8 grid max-w-[560px] gap-5 text-[1rem] leading-relaxed text-white/65 sm:grid-cols-2">
                <p>Messaging apps shrink your photos and cap your videos. Cloud drives make you upload first and download later.</p>
                <p>DropKiwi skips the middle. Open it on two devices and the file goes straight across, at full quality.</p>
              </div>
            </div>
            <div className="relative hidden items-end justify-center px-10 pt-14 lg:flex">
              <Phone className="w-[220px] translate-y-10">
                <div className="flex h-full flex-col items-center justify-center gap-3 bg-white">
                  <span className="grid h-16 w-16 place-items-center rounded-[22px] bg-[#f4f3f9]">
                    <Mark size={38} />
                  </span>
                  <span className="text-[14px] font-medium tracking-[-0.02em] text-fg">dropkiwi</span>
                </div>
              </Phone>
            </div>
          </div>
        </Reveal>

        {/* 2. In numbers. */}
        <Reveal>
          <div className="rounded-[28px] bg-white px-8 py-14 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.06)] sm:px-14">
            <h3 className="text-[clamp(1.9rem,3.4vw,2.9rem)] font-normal tracking-[-0.045em] text-fg">DropKiwi in numbers</h3>
            <div className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
              {NUMBERS.map((n, i) => (
                <div key={n.label} className="border-t-2 border-primary/80 pt-5">
                  <div className="flex items-center justify-between text-[0.85rem] text-muted">
                    <span className="grid h-6 w-6 place-items-center rounded-full border border-black/15 text-[0.72rem] text-fg">{i + 1}</span>
                    {n.label}
                  </div>
                  <p className="mt-6 flex items-baseline gap-2 text-[clamp(3.6rem,7vw,6rem)] font-light leading-none tracking-[-0.06em] text-fg">
                    {n.value}
                    {n.unit && <span className="text-[0.32em] font-normal tracking-[-0.02em] text-muted">{n.unit}</span>}
                  </p>
                  <p className="mt-5 max-w-[30ch] text-[0.95rem] leading-relaxed text-muted">{n.note}</p>
                </div>
              ))}
            </div>
          </div>
        </Reveal>

        {/* 3. What you get. */}
        <Reveal>
          <div className="grid gap-10 rounded-[28px] bg-white px-8 py-14 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.06)] sm:px-14 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <h3 className="text-[clamp(1.9rem,3.4vw,2.9rem)] font-normal leading-[1.05] tracking-[-0.045em] text-fg">
                What you get
                <br />
                with it
              </h3>
              <p className="mt-5 max-w-[34ch] text-[1rem] leading-relaxed text-muted">Free and open source. No account, no ads, nothing to sign up for.</p>
            </div>
            <List />
          </div>
        </Reveal>
      </div>
    </section>
  );
}
