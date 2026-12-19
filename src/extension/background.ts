/**
 * Service worker: keeps the offscreen engine alive, shows notifications and the badge, saves received files through
 * chrome.downloads, and offers "Send to device" in the right-click menu.
 */
import type { EngineEvent } from '../core/engine';
import { formatBytes, isUrl } from '../core/format';
import type { Transfer } from '../core/types';
import type { ToBackground, ToEngine } from './messages';

const OFFSCREEN = 'offscreen.html';
let creating: Promise<void> | null = null;

async function ensureEngine(): Promise<void> {
  const contexts = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] });
  if (contexts.length) return;
  if (!creating) {
    creating = chrome.offscreen
      .createDocument({
        url: OFFSCREEN,
        reasons: [chrome.offscreen.Reason.WEB_RTC],
        justification: 'Keeps the peer-to-peer connection to your devices open so files can be received at any time.',
      })
      .catch((e: unknown) => {
        if (!String(e).includes('Only a single offscreen')) throw e;
      })
      .finally(() => {
        creating = null;
      });
  }
  await creating;
}

const toEngine = async (m: ToEngine) => {
  await ensureEngine();
  return chrome.runtime.sendMessage(m).catch(() => undefined);
};

async function openApp(to?: string) {
  const base = chrome.runtime.getURL('app.html');
  const url = to ? `${base}?to=${encodeURIComponent(to)}` : base;
  const [tab] = await chrome.tabs.query({ url: `${base}*` });
  if (tab?.id != null) {
    await chrome.tabs.update(tab.id, { active: true, ...(to ? { url } : {}) });
    if (tab.windowId != null) await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
}

// ---------- notifications ----------

const fileTitle = (t: Transfer) => {
  const n = t.fileCount ?? t.files.length;
  return n === 1 ? (t.files[0]?.name ?? 'a file') : `${n} files`;
};

function notify(id: string, title: string, message: string, buttons?: { title: string }[], sticky = false) {
  chrome.notifications.create(id, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/128.png'),
    title,
    message,
    priority: sticky ? 2 : 0,
    requireInteraction: sticky,
    ...(buttons ? { buttons } : {}),
  });
}

/** What a notification id stands for, kept in session storage because the worker can sleep in between. */
async function remember(id: string, data: unknown) {
  await chrome.storage.session.set({ [`n:${id}`]: data });
}
async function recall<T>(id: string): Promise<T | undefined> {
  const r = await chrome.storage.session.get(`n:${id}`);
  return r[`n:${id}`] as T | undefined;
}

async function onEvent(e: EngineEvent, enabled: boolean) {
  if (e.type === 'badge') {
    await chrome.action.setBadgeBackgroundColor({ color: '#6C4CF5' });
    await chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
    await chrome.action.setBadgeText({ text: e.text });
    return;
  }
  if (!enabled && e.type !== 'request') return;
  if (e.type === 'request') {
    const t = e.transfer;
    const what = t.kind === 'text' ? (isUrl(t.text ?? '') ? 'a link' : 'some text') : `${fileTitle(t)} (${formatBytes(t.total)})`;
    await remember(`req:${t.id}`, { id: t.id });
    notify(`req:${t.id}`, `${t.peerName} wants to send ${what}`, 'Accept to receive it.', [{ title: 'Accept' }, { title: 'Decline' }], true);
  } else if (e.type === 'received') {
    const t = e.transfer;
    if (t.kind === 'text') {
      await remember(`got:${t.id}`, { text: t.text });
      notify(`got:${t.id}`, `${isUrl(t.text ?? '') ? 'Link' : 'Text'} from ${t.peerName}`, (t.text ?? '').slice(0, 200), isUrl(t.text ?? '') ? [{ title: 'Open link' }] : undefined);
    } else {
      await remember(`got:${t.id}`, { downloadId: t.files[0]?.saved?.downloadId });
      notify(`got:${t.id}`, `Received from ${t.peerName}`, `${fileTitle(t)} (${formatBytes(t.total)}) is in your Downloads folder.`, [{ title: 'Show in folder' }]);
    }
  } else if (e.type === 'sent') {
    notify(`sent:${e.transfer.id}`, `Sent to ${e.transfer.peerName}`, e.transfer.kind === 'text' ? (e.transfer.text ?? '').slice(0, 120) : `${fileTitle(e.transfer)} (${formatBytes(e.transfer.total)})`);
  } else if (e.type === 'failed') {
    notify(`fail:${e.transfer.id}`, 'Transfer failed', e.transfer.error || 'Something went wrong');
  } else if (e.type === 'pair') {
    await remember(`pair:${e.device.code}`, { code: e.device.code, name: e.device.name });
    notify(`pair:${e.device.code}`, `${e.device.name} wants to connect`, 'You are connected once you accept.', [{ title: 'Accept' }, { title: 'Decline' }]);
  }
}

chrome.notifications.onButtonClicked.addListener((nid, button) => {
  void (async () => {
    chrome.notifications.clear(nid);
    const [kind] = nid.split(':');
    if (kind === 'req') {
      const d = await recall<{ id: string }>(nid);
      if (d) await toEngine({ target: 'engine', type: 'cmd', cmd: 'respond', args: [d.id, button === 0, false] });
    } else if (kind === 'got') {
      const d = await recall<{ text?: string; downloadId?: number }>(nid);
      if (d?.text && isUrl(d.text)) await chrome.tabs.create({ url: d.text });
      else if (d?.downloadId != null) chrome.downloads.show(d.downloadId);
    } else if (kind === 'pair') {
      const d = await recall<{ code: string; name: string }>(nid);
      if (d) await toEngine(button === 0 ? { target: 'engine', type: 'cmd', cmd: 'addDevice', args: [d.code, d.name] } : { target: 'engine', type: 'cmd', cmd: 'removeDevice', args: [d.code] });
    }
  })();
});

chrome.notifications.onClicked.addListener((nid) => {
  chrome.notifications.clear(nid);
  void openApp();
});

// ---------- downloads ----------

chrome.downloads.onChanged.addListener((d) => {
  const state = d.state?.current;
  if (state === 'complete' || state === 'interrupted') void toEngine({ target: 'engine', type: 'downloaded', downloadId: d.id, ok: state === 'complete' });
});

// ---------- context menu ----------

const CONTEXTS = ['page', 'link', 'image', 'video', 'audio', 'selection'] as [`${chrome.contextMenus.ContextType}`, ...`${chrome.contextMenus.ContextType}`[]];

function buildMenus(devices: { code: string; name: string }[]) {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'root', title: 'Send to device', contexts: CONTEXTS });
    if (!devices.length) {
      chrome.contextMenus.create({ id: 'add', parentId: 'root', title: 'Add a device first…', contexts: CONTEXTS });
      return;
    }
    for (const d of devices) chrome.contextMenus.create({ id: `send:${d.code}`, parentId: 'root', title: d.name, contexts: CONTEXTS });
    chrome.contextMenus.create({ id: 'sep', parentId: 'root', type: 'separator', contexts: CONTEXTS });
    chrome.contextMenus.create({ id: 'open', parentId: 'root', title: 'Open DropKiwi', contexts: CONTEXTS });
  });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const id = String(info.menuItemId);
  if (id === 'add' || id === 'open') return void openApp();
  if (!id.startsWith('send:')) return;
  const code = id.slice(5);
  if (info.selectionText) void toEngine({ target: 'engine', type: 'cmd', cmd: 'sendText', args: [code, info.selectionText] });
  else if (info.srcUrl && (info.mediaType === 'image' || info.mediaType === 'video' || info.mediaType === 'audio'))
    void toEngine({ target: 'engine', type: 'cmd', cmd: 'sendUrl', args: [code, info.srcUrl] });
  else if (info.linkUrl) void toEngine({ target: 'engine', type: 'cmd', cmd: 'sendText', args: [code, info.linkUrl] });
  else if (tab?.url) void toEngine({ target: 'engine', type: 'cmd', cmd: 'sendText', args: [code, tab.url] });
});

// ---------- messages ----------

chrome.runtime.onMessage.addListener((msg: ToBackground, _sender, reply) => {
  if (msg?.target !== 'bg') return;
  switch (msg.type) {
    case 'ensure':
      void ensureEngine().then(
        () => reply({ ok: true }),
        (e) => reply({ ok: false, error: String(e) }),
      );
      return true;
    case 'event':
      void onEvent(msg.event, msg.notifications);
      return;
    case 'download':
      chrome.downloads.download({ url: msg.url, filename: msg.filename, conflictAction: 'uniquify', saveAs: false }, (downloadId) => {
        reply(chrome.runtime.lastError || downloadId == null ? { error: chrome.runtime.lastError?.message ?? 'Download refused' } : { downloadId });
      });
      return true;
    case 'devices':
      buildMenus(msg.devices);
      return;
    case 'openApp':
      void openApp(msg.to);
      return;
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'open-app') void openApp();
});

chrome.runtime.onInstalled.addListener((details) => {
  buildMenus([]);
  void ensureEngine().then(() => toEngine({ target: 'engine', type: 'menuDevices' }));
  if (details.reason === 'install') void openApp();
});
chrome.runtime.onStartup.addListener(() => void ensureEngine());
void ensureEngine();
