import { useEffect, useState } from 'react';
import type { OutItem } from '../core/engine';

/** Clean routes: "/" is the app itself, "/download" offers the installable app and the browser extension. */
export type Route = 'app' | 'download';

const listeners = new Set<() => void>();
export const routeOf = (path = location.pathname): Route => (/^\/download\/?$/.test(path) ? 'download' : 'app');

export function navigate(path: '/' | '/download') {
  if (location.pathname !== path) history.pushState(null, '', path);
  window.scrollTo(0, 0);
  listeners.forEach((fn) => fn());
}

window.addEventListener('popstate', () => listeners.forEach((fn) => fn()));

export function useRoute(): Route {
  const [r, setR] = useState<Route>(routeOf);
  useEffect(() => {
    const fn = () => setR(routeOf());
    listeners.add(fn);
    return () => void listeners.delete(fn);
  }, []);
  return r;
}

/** Files handed to the Send panel when the app opens (kept for share flows). */
let pending: OutItem[] = [];
export const setPendingFiles = (items: OutItem[]) => (pending = items);
export function takePendingFiles(): OutItem[] {
  const p = pending;
  pending = [];
  return p;
}

// ---------- installing the website as an app ----------

type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
let installEvent: InstallPrompt | null = null;
const installListeners = new Set<() => void>();

// Chrome, Edge and Android offer installation through this event; keep it for the "Install" button.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e as InstallPrompt;
  installListeners.forEach((fn) => fn());
});
window.addEventListener('appinstalled', () => {
  installEvent = null;
  installListeners.forEach((fn) => fn());
});

export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function useInstall(): { canPrompt: boolean; install: () => Promise<boolean> } {
  const [, tick] = useState(0);
  useEffect(() => {
    const fn = () => tick((n) => n + 1);
    installListeners.add(fn);
    return () => void installListeners.delete(fn);
  }, []);
  return {
    canPrompt: !!installEvent,
    install: async () => {
      if (!installEvent) return false;
      await installEvent.prompt();
      const { outcome } = await installEvent.userChoice;
      installEvent = null;
      installListeners.forEach((fn) => fn());
      return outcome === 'accepted';
    },
  };
}
