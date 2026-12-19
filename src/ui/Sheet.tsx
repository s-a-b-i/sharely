import { X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { IconButton } from './components';

/**
 * A side panel that slides in from the right (bottom sheet on phones) for secondary screens: devices, settings.
 * One entrance for the container; its content is simply there. Esc or a click on the backdrop closes it, focus moves
 * in and back, and the page behind does not scroll.
 */
export function Sheet({ open, onClose, title, subtitle, children }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    addEventListener('keydown', onKey);
    requestAnimationFrame(() => box.current?.focus());
    return () => {
      removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [open, onClose]);

  const low = typeof matchMedia === 'function' && matchMedia('(max-width: 639px)').matches;
  const slide = reduce ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } } : low ? { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } } : { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div className="absolute inset-0 bg-[rgb(12_12_15/0.38)] backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} />
          <motion.div
            ref={box}
            tabIndex={-1}
            {...slide}
            transition={{ duration: 0.34, ease: [0.32, 0.72, 0, 1] }}
            className="absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col bg-[rgb(247_245_253/0.86)] backdrop-blur-2xl max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:max-h-[90dvh] max-sm:max-w-none max-sm:rounded-t-[32px] sm:border-l sm:border-line shadow-[-24px_0_60px_-30px_rgb(18_18_23/0.35)] outline-none"
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6 sm:py-5">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold tracking-[-0.02em] text-fg">{title}</h2>
                {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
              </div>
              <IconButton label="Close" onClick={onClose}>
                <X size={17} strokeWidth={2} />
              </IconButton>
            </div>
            <div className="scroll-area min-h-0 flex-1 overflow-y-auto px-5 pb-[calc(env(safe-area-inset-bottom)+28px)] pt-5 sm:px-6 sm:py-6">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
