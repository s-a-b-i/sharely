import type { ReactNode } from 'react';

/**
 * Clean device frames: plain graphite or silver bezels, no drawn keyboards or ports. Product-shot style, so the
 * screens carry the story. Each frame takes the screen content as children and sizes itself by width.
 */

const SHADOW = 'shadow-[0_40px_80px_-40px_rgb(16_12_40/0.45),0_12px_24px_-16px_rgb(16_12_40/0.25)]';
const GLASS = 'pointer-events-none absolute inset-0 z-30 bg-[linear-gradient(118deg,rgb(255_255_255/0.10),transparent_34%)]';

/** iPhone-style phone: graphite band, thin black bezel, Dynamic Island. Android variant uses a punch-hole camera. */
export function Phone({ className = '', os = 'ios', children }: { className?: string; os?: 'ios' | 'android'; children: ReactNode }) {
  return (
    <div className={`relative aspect-[9/19.2] rounded-[17%/8%] bg-[linear-gradient(145deg,#4a4a50,#1d1d21_40%,#38383e)] p-[2.2%] ${SHADOW} ${className}`}>
      <span className="absolute -right-[1.1%] top-[24%] h-[12%] w-[1.4%] rounded-r bg-[#2a2a2f]" />
      <span className="absolute -left-[1.1%] top-[20%] h-[6%] w-[1.4%] rounded-l bg-[#2a2a2f]" />
      <span className="absolute -left-[1.1%] top-[28%] h-[9%] w-[1.4%] rounded-l bg-[#2a2a2f]" />
      <div className="relative h-full rounded-[15%/7%] bg-black p-[2.6%]">
        <div className="relative h-full overflow-hidden rounded-[12.5%/5.9%] bg-white">
          {os === 'ios' ? (
            <span className="absolute left-1/2 top-[1.8%] z-40 h-[3.6%] w-[30%] -translate-x-1/2 rounded-full bg-black" />
          ) : (
            <span className="absolute left-1/2 top-[2%] z-40 aspect-square w-[5.5%] -translate-x-1/2 rounded-full bg-black" />
          )}
          {children}
          <span className={GLASS} />
        </div>
      </div>
    </div>
  );
}

/** iPad-style tablet, landscape by default. */
export function Tablet({ className = '', portrait = false, children }: { className?: string; portrait?: boolean; children: ReactNode }) {
  return (
    <div className={`relative rounded-[4.2%/5.6%] bg-[linear-gradient(145deg,#4a4a50,#1d1d21_40%,#38383e)] p-[1.1%] ${SHADOW} ${className}`}>
      <div className="rounded-[3.4%/4.6%] bg-black p-[2.2%]">
        <div className={`relative overflow-hidden rounded-[1.8%/2.4%] bg-white ${portrait ? 'aspect-[3/4]' : 'aspect-[4/3]'}`}>
          {children}
          <span className={GLASS} />
        </div>
      </div>
    </div>
  );
}

/** Key grid: dark keys with light gaps, drawn with two repeating gradients. */
const keys = (gap: string, key: string, cols: number, rows: number) => ({
  backgroundImage: `linear-gradient(90deg, ${gap} 0 9%, transparent 9%), linear-gradient(${gap} 0 16%, transparent 16%)`,
  backgroundSize: `${100 / cols}% ${100 / rows}%`,
  backgroundColor: key,
});

/**
 * Laptop, front view: thin black bezel with a notch. With `deck`, the keyboard deck shows in perspective below
 * the lid (keys and trackpad), so it reads as a laptop at a glance. `tone` picks silver or black aluminium.
 */
export function Laptop({ className = '', deck = false, tone = 'silver', children }: { className?: string; deck?: boolean; tone?: 'silver' | 'black'; children: ReactNode }) {
  const black = tone === 'black';
  return (
    <div className={`relative ${className}`}>
      <div className="mx-[7%] rounded-t-[2.6%/4%] bg-[#1c1c20] p-[1.4%] pb-[2.2%] shadow-[inset_0_0_0_1px_#3a3a40]">
        <div className="relative aspect-[16/10.2] overflow-hidden rounded-[0.6%] bg-white">
          {!black && <span className="absolute left-1/2 top-0 z-40 h-[3.4%] w-[11%] -translate-x-1/2 rounded-b-[4px] bg-[#1c1c20]" />}
          {children}
          <span className={GLASS} />
        </div>
      </div>
      {deck ? (
        <div className="drop-shadow-[0_22px_22px_rgb(16_12_40/0.28)]">
          <div
            className="relative aspect-[100/11]"
            style={{
              clipPath: 'polygon(7% 0, 93% 0, 100% 100%, 0 100%)',
              background: black ? 'linear-gradient(#3a3a40, #222226)' : 'linear-gradient(#f1f1f4, #d3d3d9)',
            }}
          >
            <span className="absolute inset-0" style={{ clipPath: 'polygon(14% 10%, 86% 10%, 88.5% 58%, 11.5% 58%)', ...keys(black ? '#3a3a40' : '#d9d9de', black ? '#16161a' : '#2b2b30', 15, 5) }} />
            <span className="absolute inset-0" style={{ clipPath: 'polygon(38% 66%, 62% 66%, 62.8% 92%, 37.2% 92%)', background: black ? '#2c2c31' : '#c9c9cf' }} />
          </div>
          <div className={`h-[clamp(3px,0.45vw,7px)] rounded-b-[50%_100%] ${black ? 'bg-[linear-gradient(#26262a,#0f0f12)]' : 'bg-[linear-gradient(#c3c3ca,#9d9da5)]'}`} />
        </div>
      ) : (
        <div className="relative h-[clamp(6px,1.1vw,14px)] rounded-b-[40%_100%] bg-[linear-gradient(180deg,#e9e9ed,#c6c6cc_70%,#a9a9b0)] shadow-[0_24px_40px_-18px_rgb(16_12_40/0.5)]">
          <span className="absolute left-1/2 top-0 h-[40%] w-[14%] -translate-x-1/2 rounded-b-md bg-[#cfcfd5]" />
        </div>
      )}
    </div>
  );
}

/** Desktop keyboard in perspective, white keys on silver. */
export function Keyboard({ className = '' }: { className?: string }) {
  return (
    <div className={`drop-shadow-[0_10px_10px_rgb(16_12_40/0.22)] ${className}`}>
      <div className="relative aspect-[100/16]" style={{ clipPath: 'polygon(3% 0, 97% 0, 100% 100%, 0 100%)', background: 'linear-gradient(#f4f4f6, #dcdce1)' }}>
        <span className="absolute inset-0" style={{ clipPath: 'polygon(6% 14%, 94% 14%, 96% 86%, 4% 86%)', ...keys('#d4d4da', '#fbfbfc', 16, 5) }} />
      </div>
      <div className="h-[clamp(2px,0.3vw,4px)] rounded-b-[40%_100%] bg-[linear-gradient(#cfcfd5,#a9a9b0)]" />
    </div>
  );
}

/** Desktop mouse, seen from the front and slightly above. */
export function Mouse({ className = '' }: { className?: string }) {
  return <div className={`aspect-[1/0.5] rounded-[50%/60%_60%_40%_40%] bg-[linear-gradient(#ffffff,#d6d6dc)] shadow-[0_8px_10px_-6px_rgb(16_12_40/0.4),inset_0_-2px_3px_rgb(0_0_0/0.08)] ${className}`} />;
}

/** Desktop monitor on a slim stand. */
export function Monitor({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`relative ${className}`}>
      <div className={`rounded-[1.6%/2.6%] bg-[#1c1c20] p-[1.2%] ${SHADOW}`}>
        <div className="relative aspect-[16/9.4] overflow-hidden rounded-[0.5%] bg-white">
          {children}
          <span className={GLASS} />
        </div>
      </div>
      <div className="mx-auto h-[clamp(14px,3vw,40px)] w-[12%] bg-[linear-gradient(90deg,#b9b9c0,#e8e8ec_50%,#b0b0b7)]" />
      <div className="mx-auto h-[clamp(3px,0.5vw,6px)] w-[30%] rounded-t-sm bg-[linear-gradient(#e2e2e6,#b9b9c0)]" />
    </div>
  );
}

/** Television: edge-to-edge panel, hairline bezel, small centre stand. */
export function Tv({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`relative ${className}`}>
      <div className={`rounded-[0.8%/1.4%] bg-[#111114] p-[0.7%] ${SHADOW}`}>
        <div className="relative aspect-[16/9] overflow-hidden rounded-[0.3%] bg-white">
          {children}
          <span className={GLASS} />
        </div>
      </div>
      <div className="mx-auto h-[clamp(6px,1.4vw,18px)] w-[6%] bg-[linear-gradient(90deg,#2a2a2f,#4a4a50,#2a2a2f)]" />
      <div className="mx-auto h-[clamp(3px,0.5vw,6px)] w-[26%] rounded-sm bg-[#2a2a2f]" />
    </div>
  );
}
