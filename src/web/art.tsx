import type { SimpleIcon } from 'simple-icons';

/**
 * Small illustration pieces shared by the landing page sections: photo thumbnails (drawn, so the page needs no
 * stock images), device frames, a progress ring and brand logos from Simple Icons.
 */
const SCENES = {
  sunset: ['#ffb48a', '#ff7fa8', '#6c4cf5', '#321a8a'],
  sea: ['#bfe3ff', '#7cc4ff', '#3d7bfd', '#1d3f9a'],
  hills: ['#e8ffe1', '#a6e8a0', '#3fae6a', '#1f6b45'],
  dusk: ['#ffd9a8', '#f8a07a', '#a35bd8', '#3c2380'],
  night: ['#2b2672', '#4a3bb5', '#8f74ff', '#120e3a'],
  sand: ['#fff1d6', '#ffd38a', '#f29a4a', '#8a4b1c'],
} as const;
export type Scene = keyof typeof SCENES;
export const SCENE_LIST = Object.keys(SCENES) as Scene[];

/** A drawn landscape photo: sky gradient, a sun or moon, two hills. Fills its box. */
export function Photo({ scene, className = '' }: { scene: Scene; className?: string }) {
  const [a, b, c, d] = SCENES[scene];
  const id = `p-${scene}`;
  return (
    <svg viewBox="0 0 60 60" preserveAspectRatio="xMidYMid slice" className={`block h-full w-full ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="0.6" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
      </defs>
      <rect width="60" height="60" fill={`url(#${id})`} />
      <circle cx="42" cy="20" r="7" fill="#fff" opacity={scene === 'night' ? 0.85 : 0.7} />
      <path d="M0 44 18 30 30 40 42 32 60 44V60H0Z" fill={d} opacity="0.55" />
      <path d="M0 52 14 44 28 52 44 42 60 50V60H0Z" fill={d} opacity="0.9" />
    </svg>
  );
}

/** Circular progress (0..1) with optional content in the middle. */
export function Ring({ value, size = 64, stroke = 5, tone = 'violet', children }: { value: number; size?: number; stroke?: number; tone?: 'violet' | 'green'; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bg-alt)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone === 'green' ? '#16a34a' : 'var(--primary)'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(Math.max(value, 0), 1))}
          style={{ transition: 'stroke-dashoffset 0.25s linear, stroke 0.3s' }}
        />
      </svg>
      <span className="relative">{children}</span>
    </span>
  );
}

/** A brand logo from Simple Icons, in the current text colour. */
export function Brand({ icon, size = 20, className = '' }: { icon: SimpleIcon; size?: number; className?: string }) {
  return (
    <svg role="img" viewBox="0 0 24 24" width={size} height={size} fill="currentColor" className={className}>
      <title>{icon.title}</title>
      <path d={icon.path} />
    </svg>
  );
}

/** Phone frame. `os` changes the hardware details: a Dynamic Island for iPhone, a punch-hole camera for Android. */
export function PhoneFrame({ os = 'ios', className = '', children }: { os?: 'ios' | 'android'; className?: string; children: React.ReactNode }) {
  return (
    <div
      className={`relative aspect-[9/19.2] rounded-[16%/7.6%] bg-[linear-gradient(145deg,#3a3946,#17161d_42%,#2b2a35)] p-[3.6%] shadow-[inset_0_0_0_1.5px_#55536a,0_50px_90px_-40px_rgb(40_24_120/0.55),0_16px_30px_-18px_rgb(0_0_0/0.35)] ${className}`}
    >
      <div className="relative h-full overflow-hidden rounded-[13%/6.2%] bg-white">
        {os === 'ios' ? (
          <span className="absolute left-1/2 top-[2.2%] z-20 h-[4%] w-[32%] -translate-x-1/2 rounded-full bg-[#0c0b11]" />
        ) : (
          <span className="absolute left-1/2 top-[2.2%] z-20 aspect-square w-[5%] -translate-x-1/2 rounded-full bg-[#0c0b11]" />
        )}
        {children}
      </div>
    </div>
  );
}

/** Laptop: aluminium base, dark bezel. */
export function LaptopFrame({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <div className="aspect-[16/10.4] rounded-t-[3.2%/5%] bg-[linear-gradient(180deg,#2a2933,#15141c)] p-[1.9%] shadow-[inset_0_0_0_1.5px_#3d3b48,0_50px_90px_-40px_rgb(40_24_120/0.5)]">
        <div className="relative h-full overflow-hidden rounded-[1.2%/1.9%] bg-[#fbfaff]">{children}</div>
      </div>
      <div className="relative -mx-[7%] h-[10px] sm:h-[14px] lg:h-[18px] rounded-b-[40px] rounded-t-[2px] bg-[linear-gradient(180deg,#eceaf2_0%,#d3d1dc_55%,#a9a7b6_100%)] shadow-[0_30px_50px_-20px_rgb(40_24_120/0.45),inset_0_1px_0_#fff]">
        <span className="absolute left-1/2 top-0 h-[45%] w-[16%] -translate-x-1/2 rounded-b-[10px] bg-[#c3c1cc]" />
      </div>
    </div>
  );
}

/** Television on a slim stand. */
export function TvFrame({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <div className="aspect-[16/9.4] rounded-[2.6%/4.4%] bg-[#141319] p-[1.6%] shadow-[inset_0_0_0_1.5px_#34323f,0_40px_70px_-35px_rgb(40_24_120/0.5)]">
        <div className="relative h-full overflow-hidden rounded-[1.4%/2.4%] bg-[#fbfaff]">{children}</div>
      </div>
      <div className="mx-auto h-[14px] w-[10%] bg-[linear-gradient(90deg,#b9b7c4,#d9d7e0,#b9b7c4)]" />
      <div className="mx-auto h-[6px] w-[36%] rounded-full bg-[linear-gradient(180deg,#d9d7e0,#a9a7b6)] shadow-[0_14px_20px_-10px_rgb(40_24_120/0.45)]" />
    </div>
  );
}
