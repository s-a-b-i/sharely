import { Zap } from 'lucide-react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

// The landing page's own bold neubrutalist pieces (the app itself uses the simpler src/ui/components.tsx).
export const FOCUS = 'focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-violet';
export const PRESS = 'transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none';

export function Card({ children, tone = 'card', className = '' }: { children: ReactNode; tone?: 'card' | 'sun' | 'violet' | 'mint'; className?: string }) {
  const fill = tone === 'sun' ? 'bg-sun text-black' : tone === 'violet' ? 'bg-violet text-white' : tone === 'mint' ? 'bg-mint text-black' : 'bg-card';
  return <div className={`rounded-xl border-2 border-ink p-3 shadow-brut ${fill} ${className}`}>{children}</div>;
}

export function Tag({ children, tone = 'ink', className = '' }: { children: ReactNode; tone?: 'ink' | 'violet' | 'coral'; className?: string }) {
  const fill = tone === 'violet' ? 'bg-violet text-white' : tone === 'coral' ? 'bg-coral text-white' : 'bg-ink text-paper';
  return (
    <h2 className={`mb-2 inline-block rounded-md border-2 border-ink px-2 py-0.5 font-mono text-[11px] font-extrabold uppercase tracking-wider ${fill} ${className}`}>
      {children}
    </h2>
  );
}

export function Section({ title, children, tone, right }: { title: string; children: ReactNode; tone?: 'ink' | 'violet' | 'coral'; right?: ReactNode }) {
  return (
    <section>
      <div className="flex items-start justify-between gap-2">
        <Tag tone={tone}>{title}</Tag>
        {right}
      </div>
      <Card>
        <div className="divide-y-2 divide-dashed divide-ink">{children}</div>
      </Card>
    </section>
  );
}

export function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-sm font-extrabold">{title}</div>
        {hint && <div className="mt-0.5 text-xs font-medium opacity-70">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function Field({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="py-2.5 first:pt-0 last:pb-0">
      <div className="mb-2 text-sm font-extrabold">{title}</div>
      {children}
      {hint && <div className="mt-1.5 text-xs font-medium opacity-70">{hint}</div>}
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
      className={`relative h-8 w-[58px] shrink-0 rounded-lg border-2 border-ink shadow-brut-sm ${PRESS} ${FOCUS} ${checked ? 'bg-violet' : 'bg-paper'}`}
    >
      <span className={`absolute top-[3px] h-5 w-5 rounded-[5px] border-2 border-ink bg-ink transition-all ${checked ? 'left-[31px]' : 'left-[3px]'}`} />
      <span className={`absolute top-1/2 -translate-y-1/2 font-mono text-[10px] font-extrabold ${checked ? 'left-1.5 text-white' : 'right-1.5 text-ink'}`}>
        {checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

type Tone = 'violet' | 'sun' | 'mint' | 'coral' | 'card' | 'ink';
const FILL: Record<Tone, string> = {
  violet: 'bg-violet text-white',
  sun: 'bg-sun text-black',
  mint: 'bg-mint text-black',
  coral: 'bg-coral text-white',
  card: 'bg-card text-ink hover:bg-paper',
  ink: 'bg-ink text-paper',
};

export function PrimaryButton({ tone = 'violet', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      type="button"
      {...props}
      className={`flex w-full items-center justify-center gap-2 rounded-xl border-2 border-ink px-4 py-3 text-sm font-extrabold shadow-brut hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 disabled:pointer-events-none disabled:opacity-50 ${FILL[tone]} ${PRESS} ${FOCUS} ${className}`}
    />
  );
}

export function Button({ tone = 'card', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border-2 border-ink px-2.5 py-1.5 text-xs font-extrabold shadow-brut-sm disabled:pointer-events-none disabled:opacity-50 ${FILL[tone]} ${PRESS} ${FOCUS} ${className}`}
    />
  );
}

export function IconButton({ label, tone = 'card', className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: Tone }) {
  const fill = tone === 'card' ? 'bg-card hover:bg-sky hover:text-white' : FILL[tone];
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={`grid shrink-0 place-items-center rounded-lg border-2 border-ink shadow-brut-sm disabled:pointer-events-none disabled:opacity-50 ${fill} ${PRESS} ${FOCUS} ${className}`}
    >
      {children}
    </button>
  );
}

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`h-9 w-full min-w-0 rounded-lg border-2 border-ink bg-card px-2.5 text-sm font-bold shadow-brut-sm placeholder:font-medium placeholder:opacity-50 ${FOCUS} ${className}`} />;
}

export function ProgressBar({ value, tone = 'violet' }: { value: number; tone?: 'violet' | 'sun' | 'mint' | 'ink' }) {
  const unknown = value < 0;
  const pct = unknown ? 35 : Math.round(Math.min(Math.max(value, 0), 1) * 1000) / 10;
  const fill = tone === 'sun' ? 'bg-sun' : tone === 'mint' ? 'bg-mint' : tone === 'ink' ? 'bg-ink' : 'bg-violet';
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={unknown ? undefined : pct} className="relative h-3 overflow-hidden rounded-md border-2 border-ink bg-paper">
      <div className={`absolute inset-y-0 left-0 border-r-2 border-ink ${fill} ${unknown ? 'animate-slide' : 'transition-[width] duration-300'}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Dot({ on }: { on: boolean }) {
  return <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full border-2 border-ink ${on ? 'bg-mint' : 'bg-paper'}`} />;
}

export function Chip({ children, tone = 'sun', title }: { children: ReactNode; tone?: Tone; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-md border-2 border-ink px-1.5 py-px font-mono text-[11px] font-extrabold shadow-brut-sm ${FILL[tone]}`}>
      {children}
    </span>
  );
}

export function Logo({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const box = size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';
  return (
    <div className="flex items-center gap-2.5">
      <span className={`grid ${box} place-items-center rounded-lg border-2 border-ink bg-beam text-ink shadow-brut-sm`}>
        <Zap size={size === 'lg' ? 20 : 17} strokeWidth={2.8} />
      </span>
      <span className={`${size === 'lg' ? 'text-xl' : 'text-base'} font-extrabold uppercase tracking-tight`}>Sharely</span>
    </div>
  );
}
