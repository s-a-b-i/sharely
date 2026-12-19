import { useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { Transfer } from '../core/types';
import { DeviceMap, type Star } from '../ui/DeviceMap';

const DEVICES: Pick<Star, 'code' | 'name' | 'platform' | 'far'>[] = [
  { code: 'DEMOAAAA', name: 'iPhone', platform: 'Safari on iOS', far: { km: 0.4, deg: 12 } },
  { code: 'DEMOBBBB', name: 'Office PC', platform: 'Chrome on Windows', far: { km: 6.4, deg: 72 } },
  { code: 'DEMOCCCC', name: 'iPad', platform: 'Safari on iOS', far: { km: 1.2, deg: 130 } },
  { code: 'DEMODDDD', name: 'Pixel', platform: 'DropKiwi app on Android', far: { km: 2.6, deg: 228 } },
  { code: 'DEMOEEEE', name: 'Studio Mac', platform: 'Chrome on macOS', far: { km: 310, deg: 290 } },
];
const ROUNDS = [['DEMOAAAA', 'DEMOEEEE'], ['DEMOBBBB'], ['DEMOCCCC', 'DEMODDDD', 'DEMOBBBB']];
const FILES = ['Holiday.mp4', 'Plans.pdf', 'Photos.zip'];
const going = (code: string, part: number, name: string): Transfer => ({
  id: code, direction: 'out', kind: 'files', peer: code, peerName: '', files: [{ name, dir: '', size: 100, mime: '', done: part * 100 }],
  total: 100, done: part * 100, status: 'active', createdAt: 0, speed: 0,
});

/**
 * The hero picture is the thing itself: the app's map of devices (src/ui/DeviceMap.tsx) with example devices. It chooses
 * some and sends to them, again and again, until somebody taps; then it is theirs.
 */
export function HeroStage() {
  const reduce = useReducedMotion() ?? false;
  // Counts quarter seconds; a round is 32 of them: choose, send, done, a short rest.
  const [tick, setTick] = useState(0);
  const [mine, setMine] = useState<string[] | null>(null);
  // Plays only while on screen: scrolled past, it would re-render the map four times a second for nobody.
  const box = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const view = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting));
    view.observe(el);
    return () => view.disconnect();
  }, []);
  useEffect(() => {
    if (reduce || mine || !inView) return;
    const id = setInterval(() => !document.hidden && setTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [reduce, mine, inView]);

  const round = Math.floor(tick / 32) % ROUNDS.length;
  const t = tick % 32;
  const picks = ROUNDS[round] as string[];
  const chosen = mine ?? (reduce || (t >= 3 && t < 28) ? picks : []);
  const stars = DEVICES.map((d): Star => {
    const i = picks.indexOf(d.code);
    const part = mine || reduce || i < 0 ? 0 : (t - 8 - i * 1.4) / 15;
    return { ...d, kind: 'linked', waiting: false, moving: part > 0 && part < 1 ? going(d.code, part, FILES[round] as string) : undefined };
  });
  return (
    <div>
      <div ref={box} className="h-[430px] sm:h-[600px]">
        <DeviceMap
          stars={stars}
          caption={['Nearby devices', 'Tap as many as you like']}
          chosen={chosen}
          onMe={() => setMine([])}
          onAll={setMine}
          onTap={(s) => setMine(chosen.includes(s.code) ? chosen.filter((c) => c !== s.code) : [...chosen, s.code])}
          onDropOn={() => undefined}
        />
      </div>
      <div className="mx-auto mt-10 grid max-w-[1000px] gap-x-12 gap-y-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <h2 className="text-balance text-[clamp(1.6rem,2.6vw,2.2rem)] font-semibold leading-[1.12] tracking-[-0.035em] text-fg">All your devices on one map</h2>
        <p className="text-[1.08rem] leading-relaxed text-fg/75">
          Tap the devices that should get your files and watch them go straight there. If you turn on your location, the map also shows how far away each device is, and in which direction. These ones are examples, so go ahead and tap them.
        </p>
      </div>
    </div>
  );
}
