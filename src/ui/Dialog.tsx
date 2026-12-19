import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { FOCUS } from './components';
import { followLight } from './glass';

/**
 * The site's one pop-up, used for confirmations and short text input instead of the browser's confirm() and
 * prompt(). Esc or a click outside cancels; Enter confirms. Focus moves into the pop-up and back afterwards.
 */
type Ask =
  | { kind: 'show'; title: string; message?: ReactNode; body: ReactNode; wide?: boolean }
  | { kind: 'confirm'; title: string; message?: ReactNode; confirmLabel?: string; danger?: boolean }
  | { kind: 'prompt'; title: string; message?: ReactNode; confirmLabel?: string; label: string; value?: string; placeholder?: string; maxLength?: number };

interface DialogApi {
  /** Shows content (a QR code, the full activity list) with a Done button. */
  show(opts: Omit<Extract<Ask, { kind: 'show' }>, 'kind'>): Promise<void>;
  confirm(opts: Omit<Extract<Ask, { kind: 'confirm' }>, 'kind'>): Promise<boolean>;
  prompt(opts: Omit<Extract<Ask, { kind: 'prompt' }>, 'kind'>): Promise<string | null>;
  /** Closes what show() opened. */
  close(): void;
}

const DialogContext = createContext<DialogApi | null>(null);

export function useDialog(): DialogApi {
  const d = useContext(DialogContext);
  if (!d) throw new Error('No DialogProvider');
  return d;
}

let lit = false;

export function DialogProvider({ children }: { children: ReactNode }) {
  // Every page of the app and the extension sits in this provider, so the light starts here, once.
  useEffect(() => {
    if (!lit) followLight();
    lit = true;
  }, []);
  const [ask, setAsk] = useState<(Ask & { resolve: (v: boolean | string | null) => void }) | null>(null);
  const confirm = useCallback<DialogApi['confirm']>((o) => new Promise((resolve) => setAsk({ kind: 'confirm', ...o, resolve: (v) => resolve(v === true) })), []);
  const show = useCallback<DialogApi['show']>((o) => new Promise((resolve) => setAsk({ kind: 'show', ...o, resolve: () => resolve() })), []);
  const prompt = useCallback<DialogApi['prompt']>((o) => new Promise((resolve) => setAsk({ kind: 'prompt', ...o, resolve: (v) => resolve(typeof v === 'string' ? v : null) })), []);
  const close = useCallback(() => {
    ask?.resolve(null);
    setAsk(null);
  }, [ask]);
  return (
    <DialogContext.Provider value={{ show, confirm, prompt, close }}>
      {children}
      {ask && (
        <DialogView
          key={ask.title}
          ask={ask}
          onClose={(v) => {
            ask.resolve(v);
            setAsk(null);
          }}
        />
      )}
    </DialogContext.Provider>
  );
}

function DialogView({ ask, onClose }: { ask: Ask; onClose: (v: boolean | string | null) => void }) {
  const [value, setValue] = useState(ask.kind === 'prompt' ? (ask.value ?? '') : '');
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLInputElement & HTMLButtonElement>(null);
  const cancel = () => onClose(ask.kind === 'prompt' || ask.kind === 'show' ? null : false);
  const ok = () => onClose(ask.kind === 'prompt' ? value.trim() : true);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    first.current?.focus();
    if (ask.kind === 'prompt') first.current?.select?.();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel();
      // Keep Tab inside the pop-up.
      if (e.key === 'Tab' && box.current) {
        const items = [...box.current.querySelectorAll<HTMLElement>('button, input')];
        const i = items.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          items[items.length - 1]?.focus();
        } else if (!e.shiftKey && i === items.length - 1) {
          e.preventDefault();
          items[0]?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" onMouseDown={(e) => e.target === e.currentTarget && cancel()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="dialog-title" className={`flex max-h-[calc(100dvh-2rem)] w-full flex-col rounded-[28px] bg-[rgb(247_245_253/0.9)] backdrop-blur-2xl p-5 shadow-2xl sm:p-6 ${ask.kind === 'show' && ask.wide ? 'max-w-5xl' : 'max-w-md'}`}>
        <div className="flex items-start justify-between gap-4">
          <h2 id="dialog-title" className="text-xl font-extrabold tracking-[-0.025em] text-fg">
            {ask.title}
          </h2>
          <button type="button" aria-label="Close" onClick={cancel} className={`-mr-1 -mt-1 grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-alt hover:text-fg ${FOCUS}`}>
            <X size={18} strokeWidth={2} />
          </button>
        </div>
        {ask.message && <div className="mt-2 text-[15px] leading-relaxed text-muted">{ask.message}</div>}
        {ask.kind === 'show' && (
          <>
            <div className="scroll-area mt-4 min-h-0 flex-1 overflow-y-auto">{ask.body}</div>
            <div className="mt-6 flex justify-end">
              <button type="button" ref={first} onClick={() => onClose(null)} className={`btn btn-primary btn-sm ${FOCUS}`}>
                Done
              </button>
            </div>
          </>
        )}
        {ask.kind !== 'show' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ask.kind === 'prompt' && !value.trim()) return;
            ok();
          }}
        >
          {ask.kind === 'prompt' && (
            <label className="mt-4 block">
              <span className="mb-2 block text-sm font-semibold text-fg">{ask.label}</span>
              <input ref={first} value={value} onChange={(e) => setValue(e.target.value)} placeholder={ask.placeholder} maxLength={ask.maxLength ?? 120} className="field h-11" />
            </label>
          )}
          <div className="mt-6 flex justify-end gap-3">
            <button type="button" onClick={cancel} className={`btn btn-sm ${FOCUS}`} ref={ask.kind === 'confirm' ? undefined : undefined}>
              Cancel
            </button>
            <button
              type="submit"
              ref={ask.kind === 'confirm' ? first : undefined}
              disabled={ask.kind === 'prompt' && !value.trim()}
              className={`btn btn-sm ${ask.kind === 'confirm' && ask.danger ? 'btn-danger' : 'btn-primary'} ${FOCUS}`}
            >
              {ask.confirmLabel ?? 'OK'}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
