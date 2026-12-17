import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Engine } from '../core/engine';
import { pruneStored } from '../core/sink';
import type { CommandName, Transfer } from '../core/types';
import { AppPage } from './ui/AppPage';
import { ClientContext, type Client } from '../ui/client';
import './web.css';
import { webHost } from './host';
import { takeShared } from './shared';

const toasts = new Set<(t: string) => void>();
const engine = new Engine(webHost((t) => toasts.forEach((fn) => fn(t))));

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
        <div key={t.id} className="rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg">
          {t.text}
        </div>
      ))}
    </div>
  );
}

const invite = /[#&]c=([A-Za-z0-9-]+)/.exec(location.hash)?.[1];

// Installable app (home screen) and the Android share menu.
if ('serviceWorker' in navigator && location.protocol === 'https:') void navigator.serviceWorker.register('sw.js').catch(() => undefined);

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
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') wake = null; // the browser released it while hidden
});

// Automated tests drive the engine directly (only with ?e2e in the address).
if (new URLSearchParams(location.search).has('e2e')) (window as unknown as { __sharely: Engine }).__sharely = engine;

// ---------- one active tab per browser ----------
// Every tab of this site shares the device code (it is kept in localStorage), and the connection server accepts
// a code only once. So one tab holds a Web Lock and runs Sharely; any other tab offers to take over.
type Mode = 'starting' | 'ready' | 'elsewhere' | 'moved';
let mode: Mode = 'starting';
const modeListeners = new Set<(m: Mode) => void>();
const setMode = (m: Mode) => {
  mode = m;
  modeListeners.forEach((fn) => fn(m));
};
const tabs = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('sharely-tabs') : null;
const locks = (navigator as Navigator & { locks?: LockManager }).locks;
let releaseLock: (() => void) | null = null;
const TAKEOVER = 'sharely:takeover';

/** Resolves true once this tab holds the lock (wait = queue for it), false if it is taken and wait is false. */
function lead(wait: boolean): Promise<boolean> {
  if (!locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    void locks.request('sharely-engine', wait ? {} : { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(false);
        return;
      }
      resolve(true);
      return new Promise<void>((r) => (releaseLock = r)); // held until another tab takes over or the page closes
    });
  });
}

let booted = false;
async function boot() {
  if (!booted) {
    booted = true;
    await navigator.storage?.persist?.().catch(() => false);
    // Keep stored files that history still points to.
    const raw = localStorage.getItem('sharely:history');
    const keep = new Set<string>();
    for (const t of raw ? (JSON.parse(raw) as Transfer[]) : []) for (const f of t.files) if (f.saved?.key) keep.add(f.saved.key);
    await pruneStored(keep).catch(() => undefined);
  }
  await engine.start();
  setMode('ready');
  if ('Notification' in window && Notification.permission === 'default') {
    document.addEventListener('click', () => void Notification.requestPermission().catch(() => undefined), { once: true });
  }
}

/** Ask the tab that runs Sharely to let go, then run it here. */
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
  if (e.data !== 'takeover' || mode !== 'ready') return;
  engine.stop();
  releaseLock?.();
  releaseLock = null;
  setMode('moved');
});

// Disconnect cleanly when the page goes away, so the code is free at once (a reload reconnects immediately).
window.addEventListener('pagehide', () => {
  if (mode === 'ready') engine.stop();
});

function TabNotice({ moved }: { moved: boolean }) {
  return (
    <main className="grid min-h-screen place-items-center bg-gray-50 px-5">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-7 text-center">
        <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-gray-900">{moved ? 'Sharely moved to another tab' : 'Sharely is open in another tab'}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-gray-500">
          {moved ? 'You opened Sharely in another tab of this browser, so it is running there now.' : 'Sharely runs in one tab of this browser at a time, so your device stays reachable under one code.'}
        </p>
        <button
          type="button"
          onClick={() => void takeOver()}
          className="mt-6 inline-flex h-12 items-center justify-center rounded-xl border-2 border-ink bg-violet px-5 text-[15px] font-semibold text-white shadow-brut-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          Use Sharely in this tab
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
  return <AppPage invite={invite} shared={shared} />;
}

// Leaving the page stops transfers; warn while one is running.
window.addEventListener('beforeunload', (e) => {
  if (engine.getState().transfers.some((t) => t.status === 'active' || t.status === 'offered')) e.preventDefault();
});

void (async () => {
  // Opened from a share or an invite link, or after "Use Sharely in this tab": take over straight away.
  const takeoverNow = sessionStorage.getItem(TAKEOVER) === '1' || !!invite || new URLSearchParams(location.search).has('shared');
  sessionStorage.removeItem(TAKEOVER);
  if (await lead(false)) await boot();
  else if (takeoverNow) await takeOver();
  else setMode('elsewhere');
})();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ClientContext.Provider value={client}>
      <Root />
      <Toaster />
    </ClientContext.Provider>
  </StrictMode>,
);
