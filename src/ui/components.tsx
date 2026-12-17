import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

// App UI: calm and flat. Only buttons keep the 3D look (ink outline, hard shadow, press down);
// cards, text and inputs stay plain, and colour is used only where it means something.
export const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet';
export const PRESS = 'transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none';

export function Card({ children, tone = 'plain', className = '' }: { children: ReactNode; tone?: 'plain' | 'highlight' | 'success'; className?: string }) {
  const fill = tone === 'highlight' ? 'border-violet/30 bg-violet/[0.05]' : tone === 'success' ? 'border-mint/50 bg-mint/10' : 'border-gray-200 bg-white';
  return <div className={`rounded-xl border p-4 ${fill} ${className}`}>{children}</div>;
}

/** Small section heading above a card. */
export function Tag({ children, className = '' }: { children: ReactNode; tone?: string; className?: string }) {
  return <h2 className={`mb-2 text-sm font-semibold text-gray-900 ${className}`}>{children}</h2>;
}

export function Section({ title, children, right }: { title: string; children: ReactNode; tone?: string; right?: ReactNode }) {
  return (
    <section>
      <div className="flex items-start justify-between gap-2">
        <Tag>{title}</Tag>
        {right}
      </div>
      <Card>
        <div className="divide-y divide-gray-100">{children}</div>
      </Card>
    </section>
  );
}

export function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-gray-900">{title}</div>
        {hint && <div className="mt-0.5 text-xs text-gray-500">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function Field({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="py-3 first:pt-0 last:pb-0">
      <div className="mb-1.5 text-sm font-medium text-gray-900">{title}</div>
      {children}
      {hint && <div className="mt-1.5 text-xs text-gray-500">{hint}</div>}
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
/** The 3D look, used only on buttons. */
const BUTTON_3D = 'border-2 border-ink shadow-brut-sm disabled:pointer-events-none disabled:opacity-40';

export function PrimaryButton({ tone = 'violet', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      type="button"
      {...props}
      className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ${BUTTON_3D} ${FILL[tone]} ${PRESS} ${FOCUS} ${className}`}
    />
  );
}

export function Button({ tone = 'card', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${BUTTON_3D} ${FILL[tone]} ${PRESS} ${FOCUS} ${className}`}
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

export const INPUT = `w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-violet focus:outline-none focus:ring-2 focus:ring-violet/20`;

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`h-9 ${INPUT} ${className}`} />;
}

export function ProgressBar({ value, tone = 'violet' }: { value: number; tone?: 'violet' | 'mint' | 'muted' }) {
  const unknown = value < 0;
  const pct = unknown ? 35 : Math.round(Math.min(Math.max(value, 0), 1) * 1000) / 10;
  const fill = tone === 'mint' ? 'bg-mint' : tone === 'muted' ? 'bg-gray-400' : 'bg-violet';
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={unknown ? undefined : pct} className="relative h-1.5 overflow-hidden rounded-full bg-gray-100">
      <div className={`absolute inset-y-0 left-0 rounded-full ${fill} ${unknown ? 'animate-slide' : 'transition-[width] duration-300'}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Dot({ on }: { on: boolean }) {
  return <span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-full ${on ? 'bg-mint' : 'bg-gray-300'}`} />;
}

/** Small status text with a coloured dot. */
export function Chip({ children, tone = 'muted', title }: { children: ReactNode; tone?: 'ok' | 'wait' | 'bad' | 'muted'; title?: string }) {
  const dot = tone === 'ok' ? 'bg-mint' : tone === 'wait' ? 'bg-sun' : tone === 'bad' ? 'bg-coral' : 'bg-gray-300';
  return (
    <span title={title} className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600">
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />
      {children}
    </span>
  );
}
