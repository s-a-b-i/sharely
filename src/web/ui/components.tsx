import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

// Website UI rules:
// - The page is light grey; each main area (Send, Activity, Devices, This device) is one white panel on a grid.
//   Inside a panel, content is laid out as tiles or rows, not more nested boxes.
// - One accent colour (violet). Green and red appear only as status text.
// - Buttons and the logo are the only things with the 3D look (ink outline, hard shadow, press down).
export const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet';
export const PRESS = 'transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none';

/** A main area of the page. */
export function Panel({ title, action, children, className = '', tone = 'plain' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; tone?: 'plain' | 'attention' }) {
  const look = tone === 'attention' ? 'border-violet/40 bg-violet/[0.04]' : 'border-gray-200 bg-white';
  return (
    <section className={`rounded-2xl border p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6 ${look} ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {title && <h2 className="text-base font-semibold text-gray-900">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Settings group: a heading and rows inside one panel. */
export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel title={title}>
      <div className="-my-3.5 divide-y divide-gray-100">{children}</div>
    </Panel>
  );
}

export function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <div className="text-sm text-gray-900">{title}</div>
        {hint && <div className="mt-0.5 text-xs leading-relaxed text-gray-500">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function Field({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="py-3.5">
      <div className="mb-1.5 text-sm text-gray-900">{title}</div>
      {children}
      {hint && <div className="mt-1.5 text-xs leading-relaxed text-gray-500">{hint}</div>}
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
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${FOCUS} ${checked ? 'bg-violet' : 'bg-gray-300'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

type Tone = 'violet' | 'card' | 'danger';
const FILL: Record<Tone, string> = {
  violet: 'bg-violet text-white',
  card: 'bg-white text-gray-900 hover:bg-gray-50',
  danger: 'bg-coral text-white',
};
/** The 3D look: buttons only. */
const BUTTON_3D = 'border-2 border-ink shadow-brut-sm disabled:pointer-events-none disabled:opacity-40';

export function PrimaryButton({ tone = 'violet', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      type="button"
      {...props}
      className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-[15px] font-semibold ${BUTTON_3D} ${FILL[tone]} ${PRESS} ${FOCUS} ${className}`}
    />
  );
}

export function Button({ tone = 'card', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-3.5 text-sm font-medium ${BUTTON_3D} ${FILL[tone]} ${PRESS} ${FOCUS} ${className}`}
    />
  );
}

export function IconButton({ label, tone = 'card', className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: Tone }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={`grid shrink-0 place-items-center rounded-lg ${BUTTON_3D} ${FILL[tone]} ${PRESS} ${FOCUS} ${className}`}
    >
      {children}
    </button>
  );
}

/** Text-only action (no 3D): for secondary links like "Clear". */
export function TextButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className={`rounded text-sm font-medium text-violet hover:underline disabled:opacity-40 ${FOCUS} ${className}`} />;
}

export const INPUT = `w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-violet focus:outline-none focus:ring-2 focus:ring-violet/20`;

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`h-10 ${INPUT} ${className}`} />;
}

export function ProgressBar({ value, tone = 'violet', className = '' }: { value: number; tone?: 'violet' | 'muted' | 'ok'; className?: string }) {
  const unknown = value < 0;
  const pct = unknown ? 35 : Math.round(Math.min(Math.max(value, 0), 1) * 1000) / 10;
  const fill = tone === 'muted' ? 'bg-gray-400' : tone === 'ok' ? 'bg-emerald-500' : 'bg-violet';
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={unknown ? undefined : pct} className={`relative h-1.5 overflow-hidden rounded-full bg-gray-100 ${className}`}>
      <div className={`absolute inset-y-0 left-0 rounded-full ${fill} ${unknown ? 'animate-slide' : 'transition-[width] duration-300'}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Status as coloured text: green for good, red for a problem, grey otherwise. */
export function Status({ tone, children }: { tone: 'ok' | 'bad' | 'muted'; children: ReactNode }) {
  const color = tone === 'ok' ? 'text-emerald-600' : tone === 'bad' ? 'text-red-600' : 'text-gray-500';
  return <span className={`text-xs font-medium ${color}`}>{children}</span>;
}

export function Hint({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`text-sm leading-relaxed text-gray-500 ${className}`}>{children}</p>;
}
