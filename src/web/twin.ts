/**
 * The website's side of "one device with the extension of this browser" (src/core/twin.ts). The extension's id is
 * known when the site is built: VITE_EXTENSION_IDS, comma-separated (the Chrome Web Store id, and for development
 * the id of an unpacked build). Without it, or without the extension, the website runs on its own as before.
 */
import { PORT, type Envelope, type ExtToWeb, type Reply, type WebToExt } from '../core/twin';

type Chrome = { runtime?: { connect?(id: string, info: { name: string }): ChromePort; lastError?: unknown } };
interface ChromePort {
  postMessage(m: unknown): void;
  disconnect(): void;
  onMessage: { addListener(fn: (m: unknown) => void): void };
  onDisconnect: { addListener(fn: () => void): void };
}

const IDS = String(import.meta.env.VITE_EXTENSION_IDS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter((s) => /^[a-p]{32}$/.test(s));

export interface Twin {
  request(msg: WebToExt, timeout?: number): Promise<Reply | null>;
  post(msg: WebToExt): void;
  /** Requests and pushes from the extension; answer requests with `reply`. */
  onMessage(fn: (msg: ExtToWeb, reply: (r: Reply) => void) => void): void;
  /** The port closed (the extension's service worker restarted, or the extension went away). */
  onClose(fn: () => void): void;
  close(): void;
}

function open(id: string): Twin | null {
  const connect = (globalThis as { chrome?: Chrome }).chrome?.runtime?.connect;
  if (!connect) return null;
  let port: ChromePort;
  try {
    port = connect(id, { name: PORT });
  } catch {
    return null;
  }
  const waiting = new Map<string, (r: Reply | null) => void>();
  const handlers: ((msg: ExtToWeb, reply: (r: Reply) => void) => void)[] = [];
  const closers: (() => void)[] = [];
  let closed = false;
  port.onMessage.addListener((raw) => {
    const env = raw as Envelope<ExtToWeb>;
    if (env.reply && env.rid) {
      waiting.get(env.rid)?.(env.reply);
      waiting.delete(env.rid);
      return;
    }
    if (!env.msg) return;
    const rid = env.rid;
    for (const fn of handlers) fn(env.msg, (r) => rid && !closed && port.postMessage({ rid, reply: r } satisfies Envelope<never>));
  });
  port.onDisconnect.addListener(() => {
    void (globalThis as { chrome?: Chrome }).chrome?.runtime?.lastError; // read it, or Chrome logs it as unchecked
    closed = true;
    for (const done of waiting.values()) done(null);
    waiting.clear();
    for (const fn of closers) fn();
  });
  return {
    request(msg, timeout = 4000) {
      if (closed) return Promise.resolve(null);
      const rid = crypto.randomUUID();
      return new Promise((resolve) => {
        waiting.set(rid, resolve);
        port.postMessage({ rid, msg } satisfies Envelope<WebToExt>);
        setTimeout(() => {
          if (waiting.delete(rid)) resolve(null);
        }, timeout);
      });
    },
    post(msg) {
      if (!closed) port.postMessage({ msg } satisfies Envelope<WebToExt>);
    },
    onMessage: (fn) => void handlers.push(fn),
    onClose: (fn) => void closers.push(fn),
    close() {
      if (closed) return;
      closed = true;
      port.disconnect();
    },
  };
}

/** The extension of this browser, if it is installed and answers; `hello` is the first request. */
export async function findTwin(hello: WebToExt): Promise<{ twin: Twin; reply: Reply } | null> {
  for (const id of IDS) {
    const twin = open(id);
    if (!twin) continue;
    const reply = await twin.request(hello, 1500);
    if (reply && !reply.error) return { twin, reply };
    twin.close();
  }
  return null;
}
