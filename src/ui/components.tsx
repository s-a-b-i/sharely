import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

// Hopdrop UI (website and extension): theme colours come from CSS variables (src/ui/theme.css), so every component works in light and dark.
// Buttons and text boxes use the DoItAll-style tactile 3D classes (.btn, .hbtn, .field) defined there.
export const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
/** Kept for the landing page: pressed state for link-buttons. */
export const PRESS = '';

/** A main area of the page: icon tile, title, one-line subtitle, optional action on the right. */
export function Panel({
  icon,
  title,
  subtitle,
  action,
  children,
  className = '',
  tone = 'plain',
  scroll = false,
}: {
  icon?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  tone?: 'plain' | 'attention';
  /** Fixed-height column: the header stays, the content scrolls inside. */
  scroll?: boolean;
}) {
  return (
    <section className={`panel flex min-w-0 flex-col p-5 sm:p-6 ${tone === 'attention' ? '!border-primary !bg-primary-soft' : ''} ${className}`}>
      {(title || action) && (
        <div className="mb-5 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-3">
          {/* The title block may shrink to 12rem before the action moves to its own line. */}
          <div className="flex min-w-[12rem] flex-1 items-center gap-3.5">
            {icon && <span className="icon-tile">{icon}</span>}
            <div className="min-w-0">
              {title && <h2 className="text-[1.4rem] font-extrabold leading-tight tracking-[-0.03em] text-fg">{title}</h2>}
              {subtitle && <p className="mt-1 text-[15px] leading-snug text-muted">{subtitle}</p>}
            </div>
          </div>
          {/* min-w-0 and max-w-full: an action that is wider than the panel wraps instead of pushing it off-screen. */}
          {action && <div className="min-w-0 max-w-full">{action}</div>}
        </div>
      )}
      {/* Inside a fixed-height column the content is a flex column at least as tall as the space, so a card can
          sit at the bottom (mt-auto) instead of leaving an empty white area. */}
      {scroll ? (
        <div className="scroll-area -mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          <div className="flex min-h-full flex-col">{children}</div>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/** Settings group: a heading and rows inside one panel. */
export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel title={title}>
      <div className="-my-3.5 divide-y divide-line">{children}</div>
    </Panel>
  );
}

export function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <div className="text-base font-semibold text-fg">{title}</div>
        {hint && <div className="mt-0.5 text-[14.5px] leading-relaxed text-muted">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function Field({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="py-3.5">
      <div className="mb-2 text-[15px] font-semibold text-fg">{title}</div>
      {children}
      {hint && <div className="mt-2 text-sm leading-relaxed text-muted">{hint}</div>}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${FOCUS} ${checked ? 'bg-primary' : 'bg-line-strong'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

type Tone = 'violet' | 'card' | 'danger';

export function PrimaryButton({ tone = 'violet', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return <button type="button" {...props} className={`btn btn-lg btn-block ${tone === 'violet' ? 'btn-primary' : ''} ${FOCUS} ${className}`} />;
}

export function Button({ tone = 'card', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return <button type="button" {...props} className={`btn btn-sm ${tone === 'violet' ? 'btn-primary' : ''} ${FOCUS} ${className}`} />;
}

export function IconButton({ label, tone = 'card', className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: Tone }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={`hbtn ${tone === 'violet' ? 'hbtn-primary' : ''} ${FOCUS} ${className}`}>
      {children}
    </button>
  );
}

/** Text-only action: for secondary links like "Clear". */
export function TextButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className={`rounded text-sm font-semibold text-primary hover:underline disabled:opacity-40 ${FOCUS} ${className}`} />;
}

export const INPUT = 'field';

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`field h-11 ${className}`} />;
}

export function ProgressBar({ value, tone = 'violet', className = '' }: { value: number; tone?: 'violet' | 'muted' | 'ok'; className?: string }) {
  const unknown = value < 0;
  const pct = unknown ? 35 : Math.round(Math.min(Math.max(value, 0), 1) * 1000) / 10;
  const fill = tone === 'muted' ? 'bg-muted' : tone === 'ok' ? 'bg-emerald-500' : 'bg-primary';
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={unknown ? undefined : pct} className={`relative h-1.5 overflow-hidden rounded-full bg-alt ${className}`}>
      <div className={`absolute inset-y-0 left-0 rounded-full ${fill} ${unknown ? 'animate-slide' : 'transition-[width] duration-300'}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Status as coloured text: green for good, red for a problem, grey otherwise. */
export function Status({ tone, children, dot = false }: { tone: 'ok' | 'bad' | 'muted'; children: ReactNode; dot?: boolean }) {
  const color = tone === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'bad' ? 'text-red-600 dark:text-red-400' : 'text-muted';
  const dotColor = tone === 'ok' ? 'bg-emerald-500' : tone === 'bad' ? 'bg-red-500' : 'bg-line-strong';
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold ${color}`}>
      {dot && <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotColor}`} />}
      {children}
    </span>
  );
}

export function Hint({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`text-[15px] leading-relaxed text-muted ${className}`}>{children}</p>;
}
