import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { siAndroid, siApple, siGoogle, siGooglechrome, siGoogletv, siLinux, siSamsung, type SimpleIcon } from 'simple-icons';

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

/** Shine across the glass of a screen. */
const GLARE = 'pointer-events-none absolute inset-0 z-30 rounded-[inherit] bg-[linear-gradient(115deg,rgb(255_255_255/0.2),transparent_34%,transparent_72%,rgb(255_255_255/0.05))]';

/**
 * Phones. iOS: iPhone Pro with a brushed titanium edge, side buttons and the Dynamic Island.
 * Android: Google Pixel with a satin frame and a centred punch-hole camera.
 */
export function PhoneFrame({ os = 'ios', className = '', children }: { os?: 'ios' | 'android'; className?: string; children: React.ReactNode }) {
  const ios = os === 'ios';
  return (
    <div className={`relative aspect-[9/18.6] ${className}`}>
      {/* side buttons */}
      {ios ? (
        <>
          <span className="absolute -left-[1.6%] top-[22%] h-[6%] w-[2%] rounded-l-sm bg-[linear-gradient(90deg,#77746e,#c8c5be)]" />
          <span className="absolute -left-[1.6%] top-[30%] h-[10%] w-[2%] rounded-l-sm bg-[linear-gradient(90deg,#77746e,#c8c5be)]" />
          <span className="absolute -right-[1.6%] top-[27%] h-[14%] w-[2%] rounded-r-sm bg-[linear-gradient(90deg,#c8c5be,#77746e)]" />
        </>
      ) : (
        <span className="absolute -right-[1.4%] top-[26%] h-[18%] w-[1.8%] rounded-r-sm bg-[#a9a6b4]" />
      )}
      <div
        className={`h-full p-[3%] shadow-[0_40px_70px_-30px_rgb(20_10_60/0.5),inset_0_0_0_1px_rgb(255_255_255/0.5)] ${
          ios
            ? 'rounded-[18%/8.6%] bg-[linear-gradient(135deg,#d9d6cf,#8d8a84_18%,#f1eee8_34%,#7d7a74_52%,#c9c6bf_70%,#6f6c66)]'
            : 'rounded-[16%/7.8%] bg-[linear-gradient(135deg,#e9e7f1,#b9b6c4_40%,#f3f1f8_60%,#a9a6b4)]'
        }`}
      >
        <div className={`relative h-full p-[3%] ${ios ? 'rounded-[15.5%/7.4%] bg-[#050505]' : 'rounded-[14%/6.8%] bg-[#0b0b0d] p-[3.6%]'}`}>
          <div className={`relative h-full overflow-hidden bg-white ${ios ? 'rounded-[13%/6.2%]' : 'rounded-[11.5%/5.6%]'}`}>
            {ios ? (
              <span className="absolute left-1/2 top-[2.4%] z-20 h-[4.6%] w-[33%] -translate-x-1/2 rounded-full bg-black" />
            ) : (
              <span className="absolute left-1/2 top-[2.6%] z-20 aspect-square w-[6.5%] -translate-x-1/2 rounded-full bg-black shadow-[0_0_0_2px_#1a1a1d]" />
            )}
            {children}
            <span className={GLARE} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Laptop: a silver MacBook Air, lid open, the keyboard deck tilted toward you so the keys and trackpad show. */
export function LaptopFrame({
  className = '',
  children,
  facing,
  tone = 'silver',
}: {
  className?: string;
  children: React.ReactNode;
  /** Three-quarter view (K3 pose): the side the screen turns toward. Omit for straight on. */
  facing?: 'left' | 'right';
  /** silver = MacBook Air; black = ThinkPad-style with a red pointing stick. */
  tone?: 'silver' | 'black';
}) {
  const black = tone === 'black';
  const pose = facing === 'right' ? '[transform:rotateY(24deg)_rotateX(12deg)]' : facing === 'left' ? '[transform:rotateY(-24deg)_rotateX(12deg)]' : '';
  const edge = facing === 'right' ? '10px 0 0 -4px' : facing === 'left' ? '-10px 0 0 -4px' : '0 0 0 0';
  return (
    <div className={`[perspective:1400px] ${className}`}>
      <div className={`relative [transform-style:preserve-3d] ${pose}`}>
        <div className={`relative aspect-[16/10.4] origin-bottom rounded-t-[4%/6%] rounded-b-[1%] p-[1.8%] ${black ? 'bg-[#1b1b1e] shadow-[inset_0_0_0_1.5px_#2c2c31]' : 'bg-[#e4e4e9] shadow-[inset_0_0_0_1.5px_#c9c9cf]'} ${facing ? '[transform:rotateX(-14deg)]' : '[transform:rotateX(-6deg)]'}`}>
          <div className={`relative h-full overflow-hidden bg-[#fbfaff] ${black ? 'rounded-[0.6%]' : 'rounded-[1.6%/2.4%] shadow-[0_0_0_3px_#0d0d0f]'}`}>
            {!black && <span className="absolute left-1/2 top-0 z-20 h-[4%] w-[13%] -translate-x-1/2 rounded-b-[6px] bg-[#0d0d0f]" />}
            {children}
            <span className={GLARE} />
          </div>
        </div>
        <div
          className={`relative -mt-px aspect-[16/7.6] origin-top rounded-b-[6%/12%] rounded-t-[1%] px-[12%] pb-[4%] pt-[3.5%] ${black ? 'bg-[linear-gradient(#2a2a2f,#18181b)]' : 'bg-[linear-gradient(#ececf0,#d6d6dc)]'} ${facing ? '[transform:rotateX(44deg)]' : '[transform:rotateX(46deg)]'}`}
          style={{ boxShadow: `inset 0 1px 0 ${black ? '#3d3d44' : '#fff'}, ${edge} ${black ? '#0f0f11' : '#b9b9c0'}, 0 34px 40px -22px rgb(20 10 60 / 0.45)` }}
        >
          {!black && <span className="absolute bottom-[34%] left-[2%] top-[6%] w-[2.4%] bg-[radial-gradient(circle,rgb(0_0_0/0.35)_0.7px,transparent_0.8px)] bg-[length:4px_4px]" />}
          {!black && <span className="absolute bottom-[34%] right-[2%] top-[6%] w-[2.4%] bg-[radial-gradient(circle,rgb(0_0_0/0.35)_0.7px,transparent_0.8px)] bg-[length:4px_4px]" />}
          <div className="relative grid grid-cols-[repeat(14,1fr)] gap-[0.7%]">
            {Array.from({ length: 64 }, (_, i) => (
              <i key={i} className={`aspect-[1.3/1] rounded-[18%] ${black ? 'bg-[#0c0c0e] shadow-[0_1px_0_#333]' : 'bg-[#1d1d20] shadow-[0_1px_0_#000]'} ${i === 56 ? 'col-span-2 aspect-auto' : ''} ${i === 59 ? 'col-span-6 aspect-auto' : ''}`} />
            ))}
            {black && <span className="absolute left-1/2 top-[60%] aspect-square w-[2.2%] -translate-x-1/2 rounded-full bg-[#e2231a]" />}
          </div>
          <div className={`mx-auto mt-[3.5%] h-[30%] w-[40%] rounded-[8%/14%] ${black ? 'bg-[#222226] shadow-[inset_0_0_0_1px_#34343a]' : 'bg-[#dcdce2] shadow-[inset_0_0_0_1px_#c3c3ca]'}`} />
        </div>
      </div>
    </div>
  );
}

/** A tablet (iPad style): even bezel all round. */
export function TabletFrame({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={`aspect-[3/4] rounded-[10%/7.5%] bg-[linear-gradient(135deg,#d9d9de,#9a9aa2_40%,#e9e9ee_60%,#8f8f97)] p-[3.5%] shadow-[0_18px_30px_-16px_rgb(20_10_60/0.45)] ${className}`}>
      <div className="relative h-full overflow-hidden rounded-[7%/5%] bg-black p-[3.5%]">
        <div className="relative h-full overflow-hidden rounded-[4%/3%]">
          {children}
          <span className={GLARE} />
        </div>
      </div>
    </div>
  );
}

/** Windows desktop: monitor on a stand, a tower beside it, keyboard and mouse in front. */
export function DesktopFrame({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={`relative ${className}`}>
      <div className="flex items-end gap-[4%]">
        <div className="w-[74%]">
          <div className="aspect-[16/10] rounded-[2%/3%] bg-[#18181b] p-[1.6%] shadow-[0_18px_30px_-16px_rgb(20_10_60/0.45)]">
            <div className="relative h-full overflow-hidden rounded-[0.6%] bg-[#fbfaff]">
              {children}
              <span className={GLARE} />
            </div>
          </div>
          <div className="mx-auto h-[clamp(8px,1.6vw,22px)] w-[10%] bg-[linear-gradient(90deg,#3a3a40,#5a5a62_50%,#2e2e33)]" />
          <div className="mx-auto h-[4px] w-[34%] rounded-sm bg-[linear-gradient(#4a4a52,#232327)]" />
        </div>
        {/* Tower: dark case, glass side panel with a violet glow, power button. */}
        <div className="relative aspect-[1/2.05] w-[22%] rounded-[6%/3%] bg-[linear-gradient(90deg,#1e1e22,#33333a)] shadow-[0_18px_30px_-16px_rgb(20_10_60/0.5)]">
          <span className="absolute inset-[10%_14%_16%] rounded-[4%] bg-[linear-gradient(160deg,#2b2346,#14121c)] shadow-[inset_0_0_14px_rgb(108_76_245/0.55)]" />
          <span className="absolute left-1/2 top-[4%] aspect-square w-[12%] -translate-x-1/2 rounded-full bg-[#6c4cf5] shadow-[0_0_6px_#6c4cf5]" />
          <span className="absolute inset-x-[18%] bottom-[5%] h-[5%] rounded-sm bg-[repeating-linear-gradient(90deg,#0d0d0f_0_2px,transparent_2px_5px)]" />
        </div>
      </div>
      <div className="mt-[3%] flex items-center gap-[4%] pl-[8%]">
        <div className="grid aspect-[5.4/1] w-[52%] grid-cols-[repeat(16,1fr)] gap-[2%] rounded-[6%/30%] bg-[#d9d9de] p-[1.6%] shadow-[0_8px_14px_-8px_rgb(20_10_60/0.4),inset_0_1px_0_#fff]">
          {Array.from({ length: 64 }, (_, i) => (
            <i key={i} className="rounded-[20%] bg-[#2a2a2f]" />
          ))}
        </div>
        <div className="relative aspect-[0.62/1] w-[6%] rounded-[50%/40%] bg-[linear-gradient(#eeeef1,#cfcfd5)] shadow-[0_6px_10px_-6px_rgb(20_10_60/0.45)]">
          <span className="absolute left-1/2 top-[8%] h-[26%] w-px -translate-x-1/2 bg-[#b2b2b9]" />
        </div>
      </div>
    </div>
  );
}

/** Television: OLED panel with a thin black bezel on two angled metal feet. */
export function TvFrame({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <div className="relative aspect-[16/9] rounded-[1.4%/2.4%] bg-[linear-gradient(135deg,#1c1c20,#3a3a40_50%,#141416)] p-[1.2%] shadow-[0_30px_50px_-26px_rgb(20_10_60/0.55)]">
        <div className="relative h-full overflow-hidden rounded-[0.6%/1%] bg-[#fbfaff]">
          {children}
          <span className={GLARE} />
        </div>
      </div>
      <div className="flex justify-between px-[16%]">
        <i className="h-[clamp(8px,1.6vw,20px)] w-[1.6%] origin-top skew-x-[-18deg] rounded-sm bg-[linear-gradient(90deg,#8d8f96,#c9cbd1)]" />
        <i className="h-[clamp(8px,1.6vw,20px)] w-[1.6%] origin-top skew-x-[18deg] rounded-sm bg-[linear-gradient(90deg,#8d8f96,#c9cbd1)]" />
      </div>
    </div>
  );
}

/** The maker's start-up logo, shown on a device's screen before DropKiwi's own screen appears. */
export type BootLogo = 'apple' | 'google' | 'googletv' | 'windows' | 'android' | 'linux' | 'chrome' | 'samsung';
export function BootSplash({ logo, dark = true }: { logo: BootLogo; dark?: boolean }) {
  const icon = { apple: siApple, google: siGoogle, googletv: siGoogletv, android: siAndroid, linux: siLinux, chrome: siGooglechrome, samsung: siSamsung, windows: null }[logo];
  return (
    <div className={`absolute inset-0 z-10 grid place-items-center ${dark ? 'bg-black text-white' : 'bg-white text-fg'}`}>
      {icon ? (
        <svg viewBox="0 0 24 24" className={logo === 'samsung' ? 'w-[52%]' : 'w-[26%] max-w-[64px]'} fill={logo === 'google' && !dark ? undefined : 'currentColor'} aria-hidden="true">
          <path d={icon.path} />
        </svg>
      ) : (
        // Windows has no Simple Icons entry: four panes, as plain squares.
        <span className="grid w-[22%] max-w-[56px] grid-cols-2 gap-[6%]">
          {[0, 1, 2, 3].map((i) => <span key={i} className="aspect-square bg-[#3fa9f5]" />)}
        </span>
      )}
    </div>
  );
}

/** Shows the maker's logo for a moment, then fades it away to reveal the screen underneath. */
export function Boot({ logo, dark = true, ms = 1300, children }: { logo: BootLogo; dark?: boolean; ms?: number; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const [on, setOn] = useState(!reduce);
  useEffect(() => {
    if (!on) return;
    const id = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(id);
  }, [on, ms]);
  return (
    <>
      {children}
      <AnimatePresence>
        {on && (
          <motion.div className="absolute inset-0 z-10" exit={{ opacity: 0 }} transition={{ duration: 0.45 }}>
            <BootSplash logo={logo} dark={dark} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
