import { createContext, useContext, useEffect, useId, useState } from 'react';

/** Each scene's own id prefix, so two scenes on one page don't share gradients and paths. */
const Ids = createContext('sc');
const useIds = () => {
  const p = useContext(Ids);
  return (name: string) => `${p}-${name}`;
};

/**
 * The home page landscape: clay-like hills and round textured trees, with a laptop on one hill and a phone on the
 * other, and files (a document and a photo) hopping from one screen to the other along a dotted trail. Drawn in SVG so it is sharp on
 * any screen and switches to a dusk palette in dark mode (the colours are CSS variables in theme.css, .scene).
 * A grain filter gives the hills and trees their matte clay look; the moving parts sit outside the filter so it
 * is drawn only once. Nothing moves for people who ask for less motion.
 */

// Trees: x, y (bottom), radius. Far ones are small, near ones big.
const TREES: [number, number, number][] = [
  [120, 312, 22], [178, 300, 16], [300, 278, 18], [520, 268, 14], [590, 262, 12], [690, 270, 13],
  [880, 288, 15], [1110, 238, 17], [1170, 232, 13], [1300, 258, 20], [1360, 266, 15],
  [230, 392, 30], [600, 372, 20], [660, 380, 14], [930, 372, 22], [1190, 366, 30], [1265, 382, 24],
  [70, 470, 46], [190, 490, 38], [1250, 484, 40], [1375, 462, 50],
];

// Files hop from the laptop's screen to the phone's screen.
const HOP = 'M 440 220 Q 730 30 1000 238';

function Tree({ x, y, r, i }: { x: number; y: number; r: number; i: number }) {
  const id = useIds();
  // Every third tree is brown, the rest olive; the crown is a few overlapping blobs with lumpy clay edges.
  const fill = `url(#${id(i % 3 === 1 ? 'tree-b' : 'tree')})`;
  const cy = y - r * 1.05;
  return (
    <g>
      <ellipse cx={x + r * 0.2} cy={y} rx={r * 1.1} ry={r * 0.26} fill="var(--sc-shadow)" />
      <rect x={x - r * 0.12} y={y - r * 0.5} width={r * 0.24} height={r * 0.5} rx={r * 0.08} fill="var(--sc-trunk)" />
      <g filter={`url(#${id('lumpy')})`}>
        <circle cx={x - r * 0.42} cy={cy + r * 0.18} r={r * 0.7} fill={fill} />
        <circle cx={x + r * 0.45} cy={cy + r * 0.12} r={r * 0.74} fill={fill} />
        <circle cx={x} cy={cy - r * 0.1} r={r * 0.9} fill={fill} />
        <circle cx={x} cy={cy} r={r * 1.05} fill={`url(#${id('tufts')})`} />
      </g>
      <ellipse cx={x - r * 0.3} cy={cy - r * 0.5} rx={r * 0.38} ry={r * 0.24} fill="#fff" opacity="0.14" />
    </g>
  );
}

function Laptop({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  // A chunky clay laptop standing on the hill, drawn around (0, 0) = middle of its base.
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="6" cy="2" rx="96" ry="12" fill="var(--sc-shadow)" />
      {/* base with a lip and a trackpad */}
      <path d="M -88 -6 L 88 -6 L 100 4 L -100 4 Z" fill="var(--sc-dev-edge)" />
      <path d="M -80 -14 L 80 -14 L 88 -6 L -88 -6 Z" fill="var(--sc-dev)" />
      <rect x="-18" y="-12" width="36" height="4" rx="2" fill="var(--sc-dev-edge)" opacity="0.6" />
      {/* lid and screen */}
      <rect x="-76" y="-120" width="152" height="106" rx="10" fill="var(--sc-dev-edge)" />
      <rect x="-72" y="-118" width="144" height="100" rx="8" fill="var(--sc-dev)" />
      <rect x="-64" y="-110" width="128" height="84" rx="5" fill="var(--sc-screen)" />
      {/* on screen: the drop zone with a file going out */}
      <rect x="-48" y="-98" width="96" height="60" rx="8" fill="none" stroke="var(--sc-hop)" strokeWidth="2.4" strokeDasharray="5 5" opacity="0.8" />
      <path d="M 0 -56 v -24 M -9 -71 l 9 -9 l 9 9" fill="none" stroke="var(--sc-hop)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="-64" y="-110" width="128" height="20" rx="5" fill="#fff" opacity="0.08" />
    </g>
  );
}

function Phone({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  // A clay phone standing upright, slightly turned, drawn around (0, 0) = middle of its base.
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="6" cy="2" rx="44" ry="9" fill="var(--sc-shadow)" />
      <rect x="-30" y="-128" width="64" height="130" rx="14" fill="var(--sc-dev-edge)" />
      <rect x="-34" y="-128" width="64" height="128" rx="14" fill="var(--sc-dev)" />
      <rect x="-28" y="-120" width="52" height="112" rx="9" fill="var(--sc-screen)" />
      <rect x="-12" y="-116" width="20" height="5" rx="2.5" fill="var(--sc-dev-edge)" />
      {/* on screen: a file arriving with a check */}
      <circle cx="-2" cy="-70" r="17" fill="var(--sc-ok)" />
      <path d="M -10 -70 l 6 6 l 11 -12" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="-18" y="-42" width="32" height="5" rx="2.5" fill="var(--sc-hop)" opacity="0.55" />
      <rect x="-14" y="-32" width="24" height="5" rx="2.5" fill="var(--sc-hop)" opacity="0.3" />
      <rect x="-28" y="-120" width="52" height="22" rx="9" fill="#fff" opacity="0.08" />
    </g>
  );
}

function useMotion() {
  const [ok, setOk] = useState(() => typeof matchMedia !== 'function' || !matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setOk(!mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return ok;
}

/**
 * align: 'xMidYMin slice' keeps the devices and the hopping files in view and crops the foreground when the box is
 * short (the hero); 'xMidYMax slice' keeps the ground and crops the sky (a low strip, like the footer).
 * devices: false leaves out the laptop, the phone and the hopping files, for a plain strip of hills.
 */
export function Scene({ className = '', align = 'xMidYMin slice', devices = true }: { className?: string; align?: string; devices?: boolean }) {
  const prefix = `sc${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Ids.Provider value={prefix}>
      <SceneSvg className={className} align={align} devices={devices} />
    </Ids.Provider>
  );
}

function SceneSvg({ className, align, devices }: { className: string; align: string; devices: boolean }) {
  const motion = useMotion();
  const id = useIds();
  return (
    <svg className={`scene block ${className}`} viewBox="0 90 1440 510" preserveAspectRatio={align} role="img" aria-label="A laptop and a phone on rolling hills, with files hopping from one to the other">
      <defs>
        <linearGradient id={id('far')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--sc-far-1)' }} />
          <stop offset="1" style={{ stopColor: 'var(--sc-far-2)' }} />
        </linearGradient>
        <linearGradient id={id('far-back')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--sc-far-0)' }} />
          <stop offset="1" style={{ stopColor: 'var(--sc-far-1)' }} />
        </linearGradient>
        <linearGradient id={id('meadow')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--sc-meadow-1)' }} />
          <stop offset="1" style={{ stopColor: 'var(--sc-meadow-2)' }} />
        </linearGradient>
        <linearGradient id={id('front')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--sc-front-1)' }} />
          <stop offset="1" style={{ stopColor: 'var(--sc-front-2)' }} />
        </linearGradient>
        <radialGradient id={id('tree')} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" style={{ stopColor: 'var(--sc-tree-1)' }} />
          <stop offset="1" style={{ stopColor: 'var(--sc-tree-2)' }} />
        </radialGradient>
        <radialGradient id={id('tree-b')} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" style={{ stopColor: 'var(--sc-tree-b1)' }} />
          <stop offset="1" style={{ stopColor: 'var(--sc-tree-b2)' }} />
        </radialGradient>
        {/* Little knobbly tufts all over the trees, like topiary in a clay diorama. */}
        <pattern id={id('tufts')} width="9" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <circle cx="2.2" cy="2.4" r="2" fill="#fff" opacity="0.12" />
          <circle cx="6.8" cy="6" r="2.2" fill="#000" opacity="0.14" />
          <circle cx="6.6" cy="1.4" r="1.2" fill="#fff" opacity="0.08" />
        </pattern>
        {/* Wobbles the edges of the tree crowns so they look hand-made, not drawn with a compass. */}
        <filter id={id('lumpy')} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="3" result="t" />
          <feDisplacementMap in="SourceGraphic" in2="t" scale="6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id={id('grain')} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.28 0" result="dark" />
          <feComposite in="dark" in2="SourceGraphic" operator="in" result="grain" />
          <feMerge>
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="grain" />
          </feMerge>
        </filter>
        <path id={id('hop')} d={HOP} />
      </defs>

      <g filter={`url(#${id('grain')})`}>
        {/* back ridge, far hills with a lit rim */}
        <path d="M0 250 C 150 180, 300 190, 420 230 C 520 262, 600 200, 720 205 C 860 212, 930 250, 1020 238 C 1140 222, 1230 160, 1340 176 C 1400 185, 1430 205, 1440 210 L1440 600 L0 600Z" fill={`url(#${id('far-back')})`} opacity="0.75" />
        <path d="M0 312 C 120 250, 260 238, 380 282 C 470 315, 540 262, 640 266 C 760 272, 820 312, 900 302 C 1000 282, 1080 212, 1200 226 C 1320 240, 1390 282, 1440 272 L1440 600 L0 600Z" fill={`url(#${id('far')})`} />
        <path d="M0 312 C 120 250, 260 238, 380 282 C 470 315, 540 262, 640 266 C 760 272, 820 312, 900 302 C 1000 282, 1080 212, 1200 226 C 1320 240, 1390 282, 1440 272" fill="none" stroke="#fff" strokeOpacity="0.22" strokeWidth="3" />
        {/* meadow */}
        <path d="M0 392 C 200 338, 420 352, 620 366 C 820 380, 1000 336, 1200 342 C 1320 346, 1400 362, 1440 368 L1440 600 L0 600Z" fill={`url(#${id('meadow')})`} />
        <path d="M0 392 C 200 338, 420 352, 620 366 C 820 380, 1000 336, 1200 342 C 1320 346, 1400 362, 1440 368" fill="none" stroke="#fff" strokeOpacity="0.18" strokeWidth="3" />
        {TREES.slice(0, 17).map(([x, y, r], i) => (
          <Tree key={i} i={i} x={x} y={y} r={r} />
        ))}
        {devices && (
          <>
            <Laptop x={420} y={400} s={1.25} />
            <Phone x={1015} y={390} s={1.3} />
          </>
        )}
        {/* foreground mounds framing the corners */}
        <path d="M0 470 C 90 420, 230 430, 330 500 C 380 535, 400 600, 400 600 L0 600Z" fill={`url(#${id('front')})`} />
        <path d="M1440 450 C 1350 405, 1200 420, 1110 490 C 1065 525, 1040 600, 1040 600 L1440 600Z" fill={`url(#${id('front')})`} />
        {TREES.slice(17).map(([x, y, r], i) => (
          <Tree key={i} i={i} x={x} y={y} r={r} />
        ))}
      </g>

      {devices && (
        <>
          {/* Files hopping from the laptop to the phone: outside the grain filter. */}
          <path d={HOP} fill="none" stroke="var(--sc-hop)" strokeWidth="4" strokeLinecap="round" strokeDasharray="0.1 14" opacity="0.9" />
          {motion ? (
            <>
              <g>
                <animateMotion dur="3.2s" repeatCount="indefinite" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.45 0 0.4 1">
                  <mpath href={`#${id('hop')}`} />
                </animateMotion>
                <FileChip />
              </g>
              <g>
                <animateMotion dur="3.2s" begin="-1.6s" repeatCount="indefinite" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.45 0 0.4 1">
                  <mpath href={`#${id('hop')}`} />
                </animateMotion>
                <PhotoChip />
              </g>
            </>
          ) : (
            <g transform="translate(730 130)">
              <FileChip />
            </g>
          )}
            </>
      )}
    </svg>
  );
}

function FileChip() {
  return (
    <g transform="translate(-15 -19)">
      <ellipse cx="15" cy="44" rx="11" ry="3" fill="var(--sc-shadow)" opacity="0.5" />
      <path d="M2 4 a4 4 0 0 1 4 -4 h14 l9 9 v25 a4 4 0 0 1 -4 4 h-19 a4 4 0 0 1 -4 -4 z" fill="#fff" stroke="var(--sc-hop)" strokeWidth="2" />
      <path d="M20 0 v6 a3 3 0 0 0 3 3 h6" fill="none" stroke="var(--sc-hop)" strokeWidth="2" />
      <path d="M15 14 v12 M10 21 l5 5 l5 -5" fill="none" stroke="var(--sc-hop)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function PhotoChip() {
  return (
    <g transform="translate(-17 -15)">
      <rect x="0" y="0" width="34" height="30" rx="5" fill="#fff" stroke="var(--sc-hop)" strokeWidth="2" />
      <circle cx="11" cy="10" r="3.5" fill="var(--sc-ok)" />
      <path d="M4 25 l8 -8 l6 5 l5 -4 l8 7" fill="none" stroke="var(--sc-hop)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
    </g>
  );
}
