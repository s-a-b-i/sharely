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
import { LOCAL_SETTINGS, RESUME_DELAY, type BgToExt, type ExtToWeb, type Mode, type Reply, type WebToExt } from '../core/twin';
import type { CommandName, EngineState, Snapshot, Transfer } from '../core/types';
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

// ---------- one device with the website of this browser (src/core/twin.ts) ----------

/** The website of this browser runs DropKiwi now; the engine here waits. */
let webRunning = false;
let resumeTimer: ReturnType<typeof setTimeout> | null = null;

const toWeb = (msg: ExtToWeb, wait: boolean) =>
  chrome.runtime.sendMessage({ target: 'bg', type: 'toWeb', msg, wait } satisfies ToBackground).catch(() => null) as Promise<Reply | null>;

const shown = (s: EngineState): EngineState => (webRunning ? { ...s, elsewhere: 'web' } : s);
const repost = () => post({ kind: 'state', state: shown(engine.getState()) });

/** The website takes over: stop here. */
function hold() {
  if (resumeTimer) clearTimeout(resumeTimer);
  resumeTimer = null;
  webRunning = true;
  if (engine.running) engine.stop();
  repost();
}

/** Run here again, with what the website had (if it said). */
async function carryOn(snap?: Snapshot) {
  if (resumeTimer) clearTimeout(resumeTimer);
  resumeTimer = null;
  if (snap && !engine.running) await engine.adopt(snap, [...LOCAL_SETTINGS]);
  webRunning = false;
  engine.resume();
  repost();
}

/** The website let go; wait a moment in case another of its tabs takes over. */
function resumeSoon(snap?: Snapshot) {
  if (resumeTimer) clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => void carryOn(snap), RESUME_DELAY);
}

async function onTwin(msg: WebToExt | BgToExt): Promise<Reply> {
  await loaded;
  switch (msg.t) {
    case 'hello':
      if (msg.running) hold();
      else if (resumeTimer && webRunning) {
        // A website tab is back before the extension carried on: it will take over.
        clearTimeout(resumeTimer);
        resumeTimer = null;
      }
      return { running: engine.running, busy: engine.busy(), same: msg.id === engine.snapshot().id };
    case 'join': {
      const merged = Engine.merge(engine.snapshot(), msg.snap);
      const was = engine.running;
      if (was) engine.stop();
      await engine.adopt(merged, [...LOCAL_SETTINGS]);
      if (was) engine.resume();
      repost();
      return { snap: merged };
    }
    case 'take': {
      const busy = engine.running ? engine.busy() : 0;
      if (busy && msg.mode === 'check') return { busy };
      if (busy && msg.mode === 'idle') {
        void engine.whenIdle().then(async () => {
          if (!engine.running) return;
          hold();
          // The website closed meanwhile: carry on here.
          if (!(await toWeb({ t: 'handover', snap: engine.snapshot() }, false))) void carryOn();
        });
        return { busy, waiting: true };
      }
      hold();
      return { snap: engine.snapshot() };
    }
    case 'sync':
      if (webRunning && !engine.running) await engine.adopt(msg.snap, [...LOCAL_SETTINGS]);
      return {};
    case 'release':
      // Keep what it had now: a website tab that comes back within the delay takes it from here.
      if (webRunning && !engine.running) await engine.adopt(msg.snap, [...LOCAL_SETTINGS]);
      if (webRunning) resumeSoon();
      return {};
    case 'gone':
      if (webRunning && !resumeTimer) resumeSoon();
      return {};
    case 'ping':
      return {};
  }
}

/** "Use it here" in the popup or the extension's page. */
async function moveHere(mode: Mode): Promise<{ busy: number; moved: boolean }> {
  if (!webRunning) {
    if (!engine.running) await carryOn();
    return { busy: 0, moved: true };
  }
  const r = await toWeb({ t: 'ask', mode }, true);
  if (r?.snap || !r) {
    await carryOn(r?.snap);
    return { busy: 0, moved: true };
  }
  return { busy: r.busy ?? 0, moved: false };
}

async function run(cmd: CommandName, args: unknown[]) {
  if (cmd === 'useHere') return moveHere(args[0] as Mode);
  const fn = (engine as unknown as Record<string, (...a: unknown[]) => unknown>)[cmd];
  if (typeof fn !== 'function') throw new Error(`Unknown command ${cmd}`);
  return await fn.apply(engine, args);
}

bc.onmessage = (e: MessageEvent<PageToEngine>) => {
  const m = e.data;
  if (m.kind === 'hello') {
    const state = engine.getState();
    if (state.me.code) post({ kind: 'state', state: shown(state) });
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
  if (msg.type === 'twin') {
    void onTwin(msg.msg).then(reply, (e: unknown) => reply({ error: e instanceof Error ? e.message : String(e) }));
    return true;
  }
});

engine.onState((s) => {
  settingsNotifications = s.settings.notifications;
  settingsSounds = s.settings.sounds;
  post({ kind: 'state', state: shown(s) });
  pushDevices();
});

// Release the device code on the server at once if this page closes (extension reload or update).
window.addEventListener('pagehide', () => engine.stop());

/** Everything stored is loaded (the engine is not connected yet): only then can it answer the website. */
let markLoaded: () => void = () => undefined;
const loaded = new Promise<void>((r) => (markLoaded = r));

void (async () => {
  // Staged files from an earlier run were either handed to Downloads already or belong to transfers that can no
  // longer finish. Ask the browser to keep this storage (big transfers need room).
  await pruneStored(new Set()).catch(() => undefined);
  await navigator.storage?.persist?.().catch(() => false);
  await engine.start(false);
  markLoaded();
  // The website of this browser may run DropKiwi already (this document was restarted): then wait.
  const r = await toWeb({ t: 'status' }, true);
  if (r?.running) hold();
  else engine.resume();
})();
