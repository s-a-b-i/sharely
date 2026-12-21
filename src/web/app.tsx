import { useEffect, useState } from 'react';
import { Engine } from '../core/engine';
import { migrateStorage } from '../core/migrate';
import { pruneStored } from '../core/sink';
import { unlockSound } from '../core/sound';
import type { OutItem } from '../core/engine';
import type { CommandName, Transfer } from '../core/types';
import { AppPage } from '../ui/AppPage';
import { DialogProvider } from '../ui/Dialog';
import { ClientContext, type Client } from '../ui/client';
import { webHost } from './host';
import { navigate, takePendingFiles } from './nav';
import { SaveTray } from './SaveTray';
import { takeShared } from './shared';
import { findTwin, type Twin } from './twin';
import { LOCAL_SETTINGS, type ExtToWeb, type Mode as TwinMode, type Reply } from '../core/twin';

const toasts = new Set<(t: string) => void>();
const host = webHost(
  (t) => toasts.forEach((fn) => fn(t)),
  () => engine.getState().settings.sounds,
);
// Each save is also passed on to the extension of this browser, if it shares this device (syncSoon).
const saveHere = host.save;
host.save = async (key, value) => {
  await saveHere(key, value);
  syncSoon();
};
const engine: Engine = new Engine(host);
// Browsers allow sound only after an interaction with the page.
document.addEventListener('pointerdown', unlockSound, { once: true, capture: true });
document.addEventListener('keydown', unlockSound, { once: true, capture: true });

const client: Client = {
  kind: 'web',
  subscribe: (fn) => engine.onState(fn),
  async call(cmd: CommandName, ...args: unknown[]) {
    const fn = (engine as unknown as Record<string, (...a: unknown[]) => unknown>)[cmd];
    return (await fn?.apply(engine, args)) as never;
  },
  async sendFiles(code, items) {
    return engine.sendFiles(code, items);
  },
  openFile(t: Transfer, index: number) {
    engine.openFile(t.id, index, false);
  },
  saveAll(t: Transfer) {
    engine.saveAll(t.id);
  },
};

function Toaster() {
  const [list, setList] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    const fn = (text: string) => {
      const id = Date.now() + Math.random();
      setList((l) => [...l, { id, text }].slice(-3));
      setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 4000);
    };
    toasts.add(fn);
    return () => void toasts.delete(fn);
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
      {list.map((t) => (
        <div key={t.id} className="rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-fg shadow-lg">
          {t.text}
        </div>
      ))}
    </div>
  );
}

// Read when the app is first shown (the module may be pre-loaded earlier, on the home page).
let invite: string | undefined; // the whole "#c=CODE&k=KEY"
let initialFiles: OutItem[] = [];
let entryRead = false;
function readEntry() {
  if (entryRead) return;
  entryRead = true;
  if (/[#&]c=[A-Za-z0-9-]+/.test(location.hash)) invite = location.hash;
  initialFiles = takePendingFiles();
}

// Installable app (home screen) and the Android share menu.
if ('serviceWorker' in navigator && location.protocol === 'https:') void navigator.serviceWorker.register('/sw.js').catch(() => undefined);

// Phones turn the screen off and then pause the page: keep it awake while files move.
let wake: { release(): Promise<void> } | null = null;
engine.onState((s) => {
  const busy = s.transfers.some((t) => t.status === 'active' || t.status === 'offered');
  const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } };
  if (busy && !wake && nav.wakeLock && document.visibilityState === 'visible') {
    nav.wakeLock.request('screen').then((w) => (wake = w), () => undefined);
  } else if (!busy && wake) {
    void wake.release().catch(() => undefined);
    wake = null;
  }
});
// Phones freeze a page in the background and its connections die silently. Coming back after a while, connect again
// at once instead of waiting for the old connection to time out.
let hiddenAt = 0;
const isPhone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
document.addEventListener('visibilitychange', () => {
  engine.setAway(document.visibilityState === 'hidden');
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
    return;
  }
  wake = null; // the browser released it while hidden
  const busy = engine.getState().transfers.some((t) => t.status === 'active' || t.status === 'offered');
  if (isPhone && mode === 'ready' && hiddenAt && Date.now() - hiddenAt > 15000 && !busy) engine.reconnect();
  else if (mode === 'ready') engine.refresh();
});

// Automated tests drive the engine directly (only with ?e2e in the address).
if (new URLSearchParams(location.search).has('e2e')) (window as unknown as { __hopdrop: Engine }).__hopdrop = engine;

// ---------- one active tab per browser ----------
// Every tab of this site shares the device code (it is kept in localStorage), and the connection server accepts
// a code only once. So one tab holds a Web Lock and runs DropKiwi; any other tab offers to take over.
// 'extension': the DropKiwi extension of this browser runs it (the website and the extension are one device).
type Mode = 'starting' | 'ready' | 'elsewhere' | 'moved' | 'extension';
let mode: Mode = 'starting';
const modeListeners = new Set<(m: Mode) => void>();
const setMode = (m: Mode) => {
  mode = m;
  modeListeners.forEach((fn) => fn(m));
};
const tabs = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('hopdrop-tabs') : null;
const locks = (navigator as Navigator & { locks?: LockManager }).locks;
let releaseLock: (() => void) | null = null;
const TAKEOVER = 'hopdrop:takeover';

/** Resolves true once this tab holds the lock (wait = queue for it), false if it is taken and wait is false. */
function lead(wait: boolean): Promise<boolean> {
  if (!locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    void locks.request('hopdrop-engine', wait ? {} : { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(false);
        return;
      }
      resolve(true);
      return new Promise<void>((r) => (releaseLock = r)); // held until another tab takes over or the page closes
    });
  });
}

migrateStorage();

let booted = false;
async function boot() {
  if (!booted) {
    booted = true;
    void navigator.storage?.persist?.().catch(() => false); // some browsers ask, and nothing waits for the answer
    // Keep stored files that history still points to.
    const raw = localStorage.getItem('hopdrop:history');
    const keep = new Set<string>();
    for (const t of raw ? (JSON.parse(raw) as Transfer[]) : []) for (const f of t.files) if (f.saved?.key) keep.add(f.saved.key);
    await pruneStored(keep).catch(() => undefined);
  }
  await engine.start(false);
  const id = engine.snapshot().id;
  const found = await findTwin({ t: 'hello', id, running: false });
  if (found) await meetExtension(found.twin, found.reply);
  else run();
  if ('Notification' in window && Notification.permission === 'default') {
    document.addEventListener('click', () => void Notification.requestPermission().catch(() => undefined), { once: true });
  }
}

// ---------- one device with the extension of this browser (src/core/twin.ts) ----------

let twin: Twin | null = null;
/** Opened from a share, an invite link or "Use DropKiwi in this tab": run here rather than in the extension. */
let wantsHere = false;
/** While the extension runs it: transfers running there, and whether this tab waits for them to finish. */
export const extWait = { busy: 0, waiting: false };
let syncTimer: ReturnType<typeof setTimeout> | null = null;

function run() {
  engine.resume();
  setMode('ready');
}

async function meetExtension(t: Twin, hello: Reply) {
  twin = t;
  t.onMessage(onExtension);
  t.onClose(() => {
    if (twin !== t) return;
    twin = null;
    // The service worker restarted (it does after a while), or the extension went away.
    void findTwin({ t: 'hello', id: engine.snapshot().id, running: mode === 'ready' }).then((f) => {
      if (f) {
        twin = f.twin;
        f.twin.onMessage(onExtension);
        f.twin.onClose(() => void (twin === f.twin && (twin = null)));
      } else if (mode === 'extension') run();
    });
  });
  // The first time the two meet, they become one device.
  if (!hello.same) {
    const j = await t.request({ t: 'join', snap: engine.snapshot() });
    if (j?.snap) await engine.adopt(j.snap, [...LOCAL_SETTINGS]);
  }
  if (!hello.running) await takeFromExtension('now');
  else if (wantsHere) await takeFromExtension('check');
  else setMode('extension');
}

/** Run here instead of in the extension. */
export async function takeFromExtension(m: TwinMode) {
  const t = twin;
  if (!t) return run();
  const r = await t.request({ t: 'take', mode: m });
  if (!r) return run();
  if (r.snap) {
    await engine.adopt(r.snap, [...LOCAL_SETTINGS]);
    extWait.busy = 0;
    extWait.waiting = false;
    return run();
  }
  extWait.busy = r.busy ?? 0;
  extWait.waiting = !!r.waiting;
  setMode('extension');
}

async function onExtension(msg: ExtToWeb, reply: (r: Reply) => void) {
  if (msg.t === 'status') return reply({ running: mode === 'ready' });
  if (msg.t === 'handover') {
    if (mode !== 'extension') return;
    await engine.adopt(msg.snap, [...LOCAL_SETTINGS]);
    extWait.busy = 0;
    extWait.waiting = false;
    return run();
  }
  // ask: the extension wants to run it.
  if (mode !== 'ready') return reply({});
  const busy = engine.busy();
  if (busy && msg.mode === 'check') return reply({ busy });
  if (busy && msg.mode === 'idle') {
    reply({ busy, waiting: true });
    await engine.whenIdle();
    if (mode !== 'ready') return;
    const snap = letGo();
    twin?.post({ t: 'release', snap });
    return;
  }
  reply({ snap: letGo() });
}

/** Stops here so the extension can run it; returns what it needs. */
function letGo() {
  const snap = engine.snapshot();
  engine.stop();
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = null;
  setMode('extension');
  return snap;
}

/** While it runs here, the extension keeps a fresh copy, so it can carry on if this tab closes or crashes. */
export function syncSoon() {
  if (!twin || mode !== 'ready' || syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    if (mode === 'ready') twin?.post({ t: 'sync', snap: engine.snapshot() });
  }, 5000);
}

/** Ask the tab that runs DropKiwi to let go, then run it here. */
async function takeOver() {
  if (mode === 'moved') {
    // This tab's state is out of date: reload, and take over during start-up.
    sessionStorage.setItem(TAKEOVER, '1');
    location.reload();
    return;
  }
  setMode('starting');
  tabs?.postMessage('takeover');
  if (await lead(true)) await boot();
}

tabs?.addEventListener('message', (e) => {
  if (e.data !== 'takeover' || (mode !== 'ready' && mode !== 'extension')) return;
  // The new tab talks to the extension from now on; it gets the latest from it.
  if (mode === 'ready') twin?.post({ t: 'sync', snap: engine.snapshot() });
  twin?.close();
  twin = null;
  engine.stop();
  releaseLock?.();
  releaseLock = null;
  setMode('moved');
});

// Disconnect cleanly when the page goes away, so the code is free at once (a reload reconnects immediately).
window.addEventListener('pagehide', () => {
  if (mode !== 'ready') return;
  // The extension carries on with what this tab had.
  twin?.post({ t: 'release', snap: engine.snapshot() });
  engine.stop();
});

// Back through the browser's history: the page was kept, but has said goodbye.
window.addEventListener('pageshow', (e) => {
  if (e.persisted && mode === 'ready') engine.resume();
});

function ExtensionNotice() {
  const [, redraw] = useState(0);
  const [asking, setAsking] = useState(false);
  const use = async (m: TwinMode) => {
    setAsking(true);
    await takeFromExtension(m);
    setAsking(false);
    redraw((n) => n + 1);
  };
  const { busy, waiting } = extWait;
  return (
    <main className="grid min-h-screen place-items-center bg-alt px-5 dark:bg-page">
      <div className="panel w-full max-w-md p-7 text-center">
        <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-fg">DropKiwi is running in the extension</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          {waiting
            ? `It moves here as soon as ${busy === 1 ? 'the transfer running there finishes' : 'the transfers running there finish'}.`
            : busy
              ? `${busy === 1 ? 'A transfer is' : `${busy} transfers are`} running in the extension. Moving now stops ${busy === 1 ? 'it' : 'them'}.`
              : 'The website and the extension of this browser are one device, with one code. It runs in one of them at a time.'}
        </p>
        {waiting ? null : busy ? (
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" disabled={asking} onClick={() => void use('idle')} className="btn btn-primary btn-lg">
              Move when it finishes
            </button>
            <button type="button" disabled={asking} onClick={() => void use('now')} className="btn btn-lg">
              Move now
            </button>
          </div>
        ) : (
          <button type="button" disabled={asking} onClick={() => void use('check')} className="btn btn-primary btn-lg mt-6">
            Use it here
          </button>
        )}
      </div>
    </main>
  );
}

function TabNotice({ moved }: { moved: boolean }) {
  return (
    <main className="grid min-h-screen place-items-center bg-alt px-5 dark:bg-page">
      <div className="panel w-full max-w-md p-7 text-center">
        <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-fg">{moved ? 'DropKiwi moved to another tab' : 'DropKiwi is open in another tab'}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          {moved ? 'You opened DropKiwi in another tab of this browser, so it is running there now.' : 'DropKiwi runs in one tab of this browser at a time, so your device stays reachable under one code.'}
        </p>
        <button
          type="button"
          onClick={() => void takeOver()}
          className="btn btn-primary btn-lg mt-6"
        >
          Use DropKiwi in this tab
        </button>
      </div>
    </main>
  );
}

function Root() {
  const [m, setM] = useState<Mode>(mode);
  const [shared, setShared] = useState<Awaited<ReturnType<typeof takeShared>>>(null);
  useEffect(() => {
    modeListeners.add(setM);
    return () => void modeListeners.delete(setM);
  }, []);
  useEffect(() => {
    void takeShared().then(setShared).catch(() => undefined);
  }, []);
  if (m === 'elsewhere' || m === 'moved') return <TabNotice moved={m === 'moved'} />;
  if (m === 'extension') return <ExtensionNotice />;
  return <AppPage invite={invite} shared={shared} initialFiles={initialFiles} home={() => navigate('/')} />;
}

// Leaving the page stops transfers; warn while one is running.
window.addEventListener('beforeunload', (e) => {
  if (engine.getState().transfers.some((t) => t.status === 'active' || t.status === 'offered')) e.preventDefault();
});

/**
 * Starts DropKiwi the first time the app is shown. Not at import: the home page pre-loads this module in the
 * background, and it must not connect or take the tab lock there.
 */
let starting = false;
function startOnce() {
  if (starting) return;
  starting = true;
  readEntry();
  void (async () => {
    // Opened from a share or an invite link, or after "Use DropKiwi in this tab": take over straight away.
    const takeoverNow = sessionStorage.getItem(TAKEOVER) === '1' || !!invite || new URLSearchParams(location.search).has('shared');
    wantsHere = takeoverNow;
    sessionStorage.removeItem(TAKEOVER);
    if (await lead(false)) await boot();
    else if (takeoverNow) await takeOver();
    else setMode('elsewhere');
  })();
}

/** The app route (lazy-loaded by main.tsx). */
export default function WebApp() {
  readEntry(); // once, before the first render, so Send starts with the files picked on the home page
  useEffect(startOnce, []);
  return (
    <ClientContext.Provider value={client}>
      <DialogProvider>
        <Root />
        <SaveTray />
        <Toaster />
      </DialogProvider>
    </ClientContext.Provider>
  );
}
