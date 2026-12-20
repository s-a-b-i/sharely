/** The website's engine host: localStorage for state, OPFS for received files, browser downloads to save them. */
import { formatCode } from '../core/codes';
import type { Host } from '../core/engine';
import { getStored, removeStored } from '../core/sink';
import { playSound, soundFor } from '../core/sound';
import { download, isIOS, offer, withdraw } from './save';

export type Toast = (text: string) => void;

export function webHost(toast: Toast, soundsOn: () => boolean): Host {
  return {
    kind: 'web',
    async load(key) {
      const raw = localStorage.getItem(`hopdrop:${key}`);
      return raw ? JSON.parse(raw) : undefined;
    },
    async save(key, value) {
      localStorage.setItem(`hopdrop:${key}`, JSON.stringify(value));
    },
    async saveFile(_t, _i, file, _path, key) {
      // Kept in the browser's private storage until removed from the list, so it can be saved again.
      // Saving right away works on desktop and Android. On iOS the files wait for one tap instead (save.ts).
      if (isIOS) return { key };
      try {
        download(file, file.name);
      } catch {
        /* the Save button still works */
      }
      return { key };
    },
    openFile(t, index) {
      const f = t.files[index];
      if (!f?.saved?.key) return;
      if (isIOS) return offer(t, index);
      void getStored(f.saved.key, f.name, f.mime).then((file) => (file ? download(file, file.name) : toast('That file is no longer stored here.')));
    },
    forget(t) {
      withdraw(t);
      for (const f of t.files) if (f.saved?.key) void removeStored(f.saved.key);
    },
    discoveryUrl(s) {
      if (s.discoveryUrl.trim()) return s.discoveryUrl.trim();
      // The Netlify Function next to the site (not available on a plain local preview, which is fine).
      return location.protocol === 'https:' || import.meta.env.DEV ? `${location.origin}/api/nearby` : null;
    },
    site: () => (location.protocol === 'https:' ? location.origin : null),
    event(e) {
      if (isIOS && e.type === 'received') offer(e.transfer);
      const sound = soundFor(e.type);
      if (sound && soundsOn()) playSound(sound);
      let text = '';
      if (e.type === 'request') text = `${e.transfer.peerName} wants to send you something`;
      // Sent and received show the completion animation (src/ui/Celebration.tsx) instead of a text toast.
      else if (e.type === 'failed') text = e.transfer.error || 'Transfer failed';
      else if (e.type === 'pair') text = `${e.device.name} wants to connect`;
      else if (e.type === 'moved') text = `${e.device.alias || e.device.name} has a new code: ${formatCode(e.device.code)}. Your list uses it now.`;
      else if (e.type === 'notSame') text = `${formatCode(e.code)} could not prove it is ${e.device.alias || e.device.name}, so nothing goes there.`;
      else if (e.type === 'renewed') text = `This code was in use on another device too, so this one has a new code: ${formatCode(e.code)}.`;
      if (!text) return;
      // A connect request is a question in the middle of the screen already.
      if (e.type !== 'pair') toast(text);
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification('DropKiwi', { body: text, icon: 'icons/192.png' });
        } catch {
          /* some mobile browsers only allow notifications from a service worker */
        }
      }
    },
  };
}
