import { useEffect, useState } from 'react';
import type { OutItem } from '../core/engine';

/** Clean routes without .html: "/" is the home page, "/app" the app. */
export type Route = 'home' | 'app';

const listeners = new Set<() => void>();
export const routeOf = (path = location.pathname): Route => (/\/app\/?$/.test(path) ? 'app' : 'home');

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Shows the other page. The map of devices is on both, so it glides from its place on the home page to its place in the
 * app while the rest fades over (theme.css, "view-transition"). Browsers that cannot do that simply change the page.
 */
function show() {
  const go = () => {
    window.scrollTo(0, 0);
    listeners.forEach((fn) => fn());
  };
  if (!document.startViewTransition || document.hidden || still()) return go();
  const from = document.querySelector('.net');
  document.startViewTransition(async () => {
    go();
    // The app may still be starting: wait a moment for its map, but never long.
    const end = performance.now() + 700;
    for (let now = from; performance.now() < end && (!now || now === from); now = document.querySelector('.net')) await new Promise((r) => setTimeout(r, 20));
  });
}

export function navigate(path: '/' | '/app', keepQuery = false) {
  const url = path + (keepQuery ? location.search + location.hash : '');
  if (location.pathname + (keepQuery ? location.search + location.hash : '') !== url) history.pushState(null, '', url);
  show();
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
