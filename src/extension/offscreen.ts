/**
 * The offscreen document: runs the engine for the whole browser, so DropKiwi stays reachable while no DropKiwi page
 * is open. Offscreen documents only get chrome.runtime, so settings and history live in this page's localStorage,
 * and downloads/notifications are asked of the service worker.
 */
import { Engine, type Host } from '../core/engine';
import { migrateStorage } from '../core/migrate';
import { DEFAULT_SITE } from '../core/site';
import { pruneStored, removeStored } from '../core/sink';
import { playSound, soundFor } from '../core/sound';
import type { CommandName, Transfer } from '../core/types';
import { CHANNEL, type EngineToPage, type PageToEngine, type ToBackground, type ToEngine } from './messages';

const toBg = (m: ToBackground) => chrome.runtime.sendMessage(m).catch(() => undefined);



/** downloadId -> what to free once Chrome has the file. */
const pendingDownloads = new Map<number, { url: string; key: string }>();
let settingsNotifications = true;
let settingsSounds = true;

const host: Host = {
  kind: 'extension',
  async load(key) {
    const raw = localStorage.getItem(`hopdrop:${key}`);
    return raw ? JSON.parse(raw) : undefined;
  },
  async save(key, value) {
    localStorage.setItem(`hopdrop:${key}`, JSON.stringify(value));
  },
  async saveFile(_t, _i, file, path, key) {
    const url = URL.createObjectURL(file);
    const res = (await chrome.runtime.sendMessage({ target: 'bg', type: 'download', url, filename: path.join('/') } satisfies ToBackground)) as
      | { downloadId?: number; error?: string }
      | undefined;
    if (!res?.downloadId) {
      URL.revokeObjectURL(url);
      throw new Error(res?.error || 'The download could not start');
    }
    pendingDownloads.set(res.downloadId, { url, key });
    return { downloadId: res.downloadId, key };
  },
  openFile() {
    // Pages open files themselves through chrome.downloads (it needs their user gesture).
  },
  forget(t: Transfer) {
    const busy = new Set([...pendingDownloads.values()].map((p) => p.key));
    for (const f of t.files) if (f.saved?.key && !busy.has(f.saved.key)) void removeStored(f.saved.key);
  },
  site: (s) => s.webUrl.trim().replace(/\/+$/, '') || null,
  discoveryUrl(s) {
    if (s.discoveryUrl.trim()) return s.discoveryUrl.trim();
    const site = (s.webUrl.trim() || DEFAULT_SITE).replace(/\/+$/, '');
    return site ? `${site}/api/nearby` : null;
  },
  event(event) {
    const sound = soundFor(event.type);
    if (sound && settingsSounds) playSound(sound);
    void toBg({ target: 'bg', type: 'event', event, notifications: settingsNotifications });
  },
};

migrateStorage();
const engine = new Engine(host);
const bc = new BroadcastChannel(CHANNEL);
const post = (m: EngineToPage) => bc.postMessage(m);

async function run(cmd: CommandName, args: unknown[]) {
  const fn = (engine as unknown as Record<string, (...a: unknown[]) => unknown>)[cmd];
  if (typeof fn !== 'function') throw new Error(`Unknown command ${cmd}`);
  return await fn.apply(engine, args);
}

bc.onmessage = (e: MessageEvent<PageToEngine>) => {
  const m = e.data;
  if (m.kind === 'hello') {
    const state = engine.getState();
    if (state.me.code) post({ kind: 'state', state });
  }
  else if (m.kind === 'cmd') {
    void run(m.cmd, m.args).then(
      (result) => post({ kind: 'res', id: m.id, ok: true, result }),
      (err) => post({ kind: 'res', id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) }),
    );
  } else if (m.kind === 'files') {
    try {
      post({ kind: 'res', id: m.id, ok: true, result: engine.sendFiles(m.code, m.items) });
    } catch (err) {
      post({ kind: 'res', id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
};

let menuSig = '';
function pushDevices(force = false) {
  const devices = engine
    .getState()
    .devices.filter((d) => d.paired)
    .map((d) => ({ code: d.code, name: d.alias || d.name }));
  const sig = JSON.stringify(devices);
  if (!force && sig === menuSig) return;
  menuSig = sig;
  void toBg({ target: 'bg', type: 'devices', devices });
}

chrome.runtime.onMessage.addListener((msg: ToEngine, _sender, reply) => {
  if (msg?.target !== 'engine') return;
  if (msg.type === 'cmd') {
    void run(msg.cmd, msg.args).then(
      (result) => reply({ ok: true, result }),
      (err) => reply({ ok: false, error: err instanceof Error ? err.message : String(err) }),
    );
    return true;
  }
  if (msg.type === 'downloaded') {
    const p = pendingDownloads.get(msg.downloadId);
    if (p) {
      pendingDownloads.delete(msg.downloadId);
      URL.revokeObjectURL(p.url);
      // Chrome now has its own copy in Downloads; free the staging copy.
      if (msg.ok) void removeStored(p.key);
    }
    reply({ ok: true });
    return;
  }
  if (msg.type === 'menuDevices') {
    pushDevices(true);
    reply({ ok: true });
  }
});

engine.onState((s) => {
  settingsNotifications = s.settings.notifications;
  settingsSounds = s.settings.sounds;
  post({ kind: 'state', state: s });
  pushDevices();
});

// Release the device code on the server at once if this page closes (extension reload or update).
window.addEventListener('pagehide', () => engine.stop());

void (async () => {
  // Staged files from an earlier run were either handed to Downloads already or belong to transfers that can no
  // longer finish. Ask the browser to keep this storage (big transfers need room).
  await pruneStored(new Set()).catch(() => undefined);
  await navigator.storage?.persist?.().catch(() => false);
  await engine.start();
})();
