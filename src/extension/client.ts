import type { OutItem } from '../core/engine';
import { uid } from '../core/format';
import type { CommandName, EngineState, Transfer } from '../core/types';
import type { Client } from '../ui/client';
import { CHANNEL, type EngineToPage, type PageToEngine, type ToBackground } from './messages';

/** UI side of the extension: state and commands over a BroadcastChannel to the offscreen engine. */
export function extensionClient(): Client {
  const bc = new BroadcastChannel(CHANNEL);
  const listeners = new Set<(s: EngineState) => void>();
  const waiting = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let last: EngineState | null = null;

  bc.onmessage = (e: MessageEvent<EngineToPage>) => {
    const m = e.data;
    if (m.kind === 'state') {
      last = m.state;
      for (const fn of listeners) fn(m.state);
    } else if (m.kind === 'res') {
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      if (m.ok) w.resolve(m.result);
      else w.reject(new Error(m.error));
    }
  };

  const post = (m: PageToEngine) => bc.postMessage(m);
  const request = (m: PageToEngine & { id: string }) =>
    new Promise<unknown>((resolve, reject) => {
      waiting.set(m.id, { resolve, reject });
      post(m);
      setTimeout(() => {
        if (waiting.delete(m.id)) reject(new Error('DropKiwi is not responding. Try again.'));
      }, 20000);
    });

  // Wake the engine (the service worker creates the offscreen page), then ask for state until it answers.
  const boot = async () => {
    await chrome.runtime.sendMessage({ target: 'bg', type: 'ensure' } satisfies ToBackground).catch(() => undefined);
    for (let i = 0; i < 60 && !last; i++) {
      post({ kind: 'hello' });
      await new Promise((r) => setTimeout(r, i < 10 ? 150 : 500));
    }
  };
  void boot();

  return {
    kind: 'extension',
    subscribe(fn) {
      listeners.add(fn);
      if (last) fn(last);
      return () => listeners.delete(fn);
    },
    call(cmd: CommandName, ...args: unknown[]) {
      return request({ kind: 'cmd', id: uid(), cmd, args }) as never;
    },
    sendFiles(code: string, items: OutItem[]) {
      return request({ kind: 'files', id: uid(), code, items }) as Promise<string>;
    },
    openFile(t: Transfer, index: number, show: boolean) {
      const id = t.files[index]?.saved?.downloadId;
      if (id == null) return;
      if (show) chrome.downloads.show(id);
      else void chrome.downloads.open(id);
    },
    openApp(to?: string) {
      void chrome.runtime.sendMessage({ target: 'bg', type: 'openApp', to } satisfies ToBackground);
      if (location.pathname.endsWith('popup.html')) window.close();
    },
    async currentTab() {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      return tab?.url ? { url: tab.url, title: tab.title ?? '' } : null;
    },
  };
}
