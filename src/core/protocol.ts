/** Messages on the data channel. Control messages are JSON strings; file bytes are raw ArrayBuffer frames. */
export const PROTOCOL = 1;

export interface WireFile {
  name: string;
  dir: string;
  size: number;
  mime: string;
}

export type Msg =
  /**
   * `id`: the device's lasting id (src/core/identity.ts). `knows`: the sender holds a key from the receiver to check
   * it with. `proof`: made with the key the sender gave the receiver, so the receiver can tell it is the same device
   * even under a new code.
   */
  | { t: 'hello'; v: number; name: string; platform: string; paired: boolean; app: string; site?: string; id?: string; knows?: boolean; proof?: string }
  /** "Keep this key: I will prove who I am with it." Sent once to a saved device that does not hold one yet. */
  | { t: 'key'; k: string }
  | { t: 'offer'; id: string; files: WireFile[]; total: number }
  | { t: 'text'; id: string; text: string }
  /** Receiver is ready; start (or resume) at file `index`, byte `offset`. */
  | { t: 'accept'; id: string; index: number; offset: number }
  | { t: 'decline'; id: string }
  /** File start: binary frames that follow belong to this file, from `offset`. */
  | { t: 'fs'; id: string; index: number; offset: number }
  | { t: 'fe'; id: string; index: number }
  /** Receiver wrote `bytes` of the transfer to disk. Drives the sender's window and progress. */
  | { t: 'ack'; id: string; bytes: number }
  | { t: 'got'; id: string }
  | { t: 'done'; id: string }
  | { t: 'cancel'; id: string; reason?: string }
  | { t: 'fail'; id: string; reason: string }
  | { t: 'place'; lat?: number; lon?: number }
  | { t: 'away'; on: boolean }
  | { t: 'leave' }
  | { t: 'bye' };

export function parseMsg(data: string): Msg | null {
  try {
    const m = JSON.parse(data) as Msg;
    return m && typeof m === 'object' && typeof m.t === 'string' ? m : null;
  } catch {
    return null;
  }
}

/** Bytes read from disk at once on the sending side, then cut into frames. */
export const READ_BLOCK = 4 * 1024 * 1024;
/** Unacknowledged bytes in flight (sent but not yet written by the receiver). */
export const WINDOW = 24 * 1024 * 1024;
/** Keep the data channel's own buffer below this. */
export const MAX_BUFFERED = 6 * 1024 * 1024;
/** Receiver sends an ack after this many new bytes. */
export const ACK_EVERY = 2 * 1024 * 1024;
export const MAX_TEXT = 1024 * 1024;

export function frameSize(maxMessageSize: number | null | undefined): number {
  if (!maxMessageSize || !Number.isFinite(maxMessageSize)) return 64 * 1024;
  return Math.max(16 * 1024, Math.min(maxMessageSize, 256 * 1024));
}

/** Extra ICE servers from settings, one per line: "stun:host:port" or "turn:host:port|user|password". */
export function parseIce(text: string): RTCIceServer[] {
  const out: RTCIceServer[] = [];
  for (const line of text.split(/\n/)) {
    const [urls, username, credential] = line.trim().split('|').map((s) => s.trim());
    if (!urls || !/^(stun|turns?):/i.test(urls)) continue;
    out.push(username ? { urls, username, credential: credential ?? '' } : { urls });
  }
  return out;
}
