/**
 * Short, soft sounds made with Web Audio (no audio files to load). Each is a few bell-like notes: a sine tone
 * with a quieter octave partial, a quick attack and a long gentle fade, plus a faint echo for space.
 */
export type SoundName = 'received' | 'request' | 'sent' | 'connected' | 'failed';

type Note = { f: number; at: number; len: number; gain?: number };

// Frequencies in Hz. Major chords for good news, a gentle falling minor third for a problem.
const E5 = 659.25, G5 = 783.99, A5 = 880, C6 = 1046.5, E6 = 1318.51, G6 = 1567.98, A4 = 440, F4 = 349.23;

const SOUNDS: Record<SoundName, Note[]> = {
  // Three rising notes, the last one held: a small bell chime.
  received: [
    { f: C6, at: 0, len: 0.5 },
    { f: E6, at: 0.09, len: 0.5 },
    { f: G6, at: 0.18, len: 1.1, gain: 0.9 },
  ],
  // Ding-dong: someone wants to send you something.
  request: [
    { f: A5, at: 0, len: 0.7 },
    { f: E5, at: 0.22, len: 1.0 },
  ],
  // A soft rising pop: your file arrived on the other device.
  sent: [
    { f: G5, at: 0, len: 0.25, gain: 0.7 },
    { f: C6, at: 0.07, len: 0.6, gain: 0.8 },
  ],
  // A light blip: a device came online or asked to connect.
  connected: [
    { f: E5, at: 0, len: 0.2, gain: 0.6 },
    { f: A5, at: 0.06, len: 0.35, gain: 0.6 },
  ],
  // Low and soft, falling: something did not work.
  failed: [
    { f: A4, at: 0, len: 0.35, gain: 0.7 },
    { f: F4, at: 0.16, len: 0.6, gain: 0.7 },
  ],
};

let ctx: AudioContext | null = null;
let out: GainNode | null = null;

function context(): AudioContext | null {
  if (ctx) return ctx;
  const AC = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  out = ctx.createGain();
  out.gain.value = 0.22;
  // A faint echo gives the notes some air without a reverb file.
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.16;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.22;
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  out.connect(ctx.destination);
  out.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(ctx.destination);
  return ctx;
}

/** Browsers only allow sound after the user has interacted with the page; call this from the first click. */
export function unlockSound() {
  const c = context();
  if (c && c.state === 'suspended') void c.resume().catch(() => undefined);
}

/** Which sound an engine event plays (null: none). */
export function soundFor(type: string): SoundName | null {
  return type === 'received' ? 'received' : type === 'request' ? 'request' : type === 'sent' ? 'sent' : type === 'failed' ? 'failed' : type === 'pair' ? 'connected' : null;
}

export function playSound(name: SoundName) {
  const c = context();
  if (!c || !out) return;
  if (c.state === 'suspended') void c.resume().catch(() => undefined);
  const t0 = c.currentTime + 0.02;
  for (const n of SOUNDS[name]) {
    const peak = 0.9 * (n.gain ?? 1);
    for (const [mult, level, type] of [
      [1, 1, 'sine'],
      [2, 0.18, 'sine'], // octave partial: the "bell" colour
      [3, 0.05, 'triangle'],
    ] as const) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.value = n.f * mult;
      const start = t0 + n.at;
      const end = start + n.len * (mult === 1 ? 1 : 0.6);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(peak * level, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(end + 0.05);
    }
  }
}
