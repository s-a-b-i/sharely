/** The website's engine host: localStorage for state, OPFS for received files, browser downloads to save them. */
import type { Host } from '../core/engine';
import { getStored, removeStored } from '../core/sink';
import { playSound, soundFor } from '../core/sound';

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export type Toast = (text: string) => void;

export function webHost(toast: Toast, soundsOn: () => boolean): Host {
  return {
    kind: 'web',
    async load(key) {
      const raw = localStorage.getItem(`sharely:${key}`);
      return raw ? JSON.parse(raw) : undefined;
    },
    async save(key, value) {
      localStorage.setItem(`sharely:${key}`, JSON.stringify(value));
    },
    async saveFile(_t, _i, file, _path, key) {
      // Kept in the browser's private storage until removed from the list, so it can be saved again.
      // Saving right away works on desktop and Android; iOS asks first, and the Save button is always there.
      try {
        download(file);
      } catch {
        /* the Save button still works */
      }
      return { key };
    },
    openFile(t, index) {
      const f = t.files[index];
      if (!f?.saved?.key) return;
      void getStored(f.saved.key, f.name, f.mime).then((file) => (file ? download(file) : toast('That file is no longer stored here.')));
    },
    forget(t) {
      for (const f of t.files) if (f.saved?.key) void removeStored(f.saved.key);
    },
    discoveryUrl(s) {
      if (s.discoveryUrl.trim()) return s.discoveryUrl.trim();
      // The Netlify Function next to the site (not available on a plain local preview, which is fine).
      return location.protocol === 'https:' ? `${location.origin}/api/nearby` : null;
    },
    event(e) {
      const sound = soundFor(e.type);
      if (sound && soundsOn()) playSound(sound);
      let text = '';
      if (e.type === 'request') text = `${e.transfer.peerName} wants to send you something`;
      else if (e.type === 'received') text = `Received from ${e.transfer.peerName}`;
      else if (e.type === 'sent') text = `Sent to ${e.transfer.peerName}`;
      else if (e.type === 'failed') text = e.transfer.error || 'Transfer failed';
      else if (e.type === 'pair') text = `${e.device.name} added you`;
      if (!text) return;
      toast(text);
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification('Sharely', { body: text, icon: 'icons/192.png' });
        } catch {
          /* some mobile browsers only allow notifications from a service worker */
        }
      }
    },
  };
}
