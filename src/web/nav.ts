import { useEffect, useState } from 'react';
import type { OutItem } from '../core/engine';

/** Clean routes without .html: "/" is the home page, "/app" the app. */
export type Route = 'home' | 'app';

const listeners = new Set<() => void>();
export const routeOf = (path = location.pathname): Route => (/\/app\/?$/.test(path) ? 'app' : 'home');

export function navigate(path: '/' | '/app', keepQuery = false) {
  const url = path + (keepQuery ? location.search + location.hash : '');
  if (location.pathname + (keepQuery ? location.search + location.hash : '') !== url) history.pushState(null, '', url);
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

/** Files picked on the home page, handed to the app's Send panel once. */
let pending: OutItem[] = [];
export const setPendingFiles = (items: OutItem[]) => (pending = items);
export function takePendingFiles(): OutItem[] {
  const p = pending;
  pending = [];
  return p;
}
