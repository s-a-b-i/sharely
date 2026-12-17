import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Engine } from '../core/engine';
import { pruneStored } from '../core/sink';
import type { CommandName, Transfer } from '../core/types';
import { AppPage } from '../ui/AppPage';
import { ClientContext, type Client } from '../ui/client';
import '../pages/index.css';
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
        <div key={t.id} className="rounded-lg border-2 border-ink bg-sun px-3 py-2 text-sm font-extrabold text-black shadow-brut">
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

function Root() {
  const [shared, setShared] = useState<Awaited<ReturnType<typeof takeShared>>>(null);
  useEffect(() => {
    void takeShared().then(setShared).catch(() => undefined);
  }, []);
  return <AppPage invite={invite} shared={shared} />;
}

// Leaving the page stops transfers; warn while one is running.
window.addEventListener('beforeunload', (e) => {
  if (engine.getState().transfers.some((t) => t.status === 'active' || t.status === 'offered')) e.preventDefault();
});

void (async () => {
  await navigator.storage?.persist?.().catch(() => false);
  // Keep stored files that history still points to.
  const raw = localStorage.getItem('sharely:history');
  const keep = new Set<string>();
  for (const t of (raw ? (JSON.parse(raw) as Transfer[]) : [])) for (const f of t.files) if (f.saved?.key) keep.add(f.saved.key);
  await pruneStored(keep).catch(() => undefined);
  await engine.start();
  if ('Notification' in window && Notification.permission === 'default') {
    document.addEventListener('click', () => void Notification.requestPermission().catch(() => undefined), { once: true });
  }
})();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ClientContext.Provider value={client}>
      <Root />
      <Toaster />
    </ClientContext.Provider>
  </StrictMode>,
);
