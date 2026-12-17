import type { OutItem } from '../core/engine';

/** Files and text that arrived from the Android share menu (stored by sw.js), read once. */
export async function takeShared(): Promise<{ items: OutItem[]; text: string } | null> {
  if (!new URLSearchParams(location.search).has('shared') || !('caches' in window)) return null;
  const cache = await caches.open('sharely-shared');
  const items: OutItem[] = [];
  let text = '';
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    if (!res) continue;
    if (req.url.endsWith('/shared/text')) text = await res.text();
    else {
      const blob = await res.blob();
      const name = decodeURIComponent(res.headers.get('x-name') || 'file');
      items.push({ file: new File([blob], name, { type: blob.type }), dir: '' });
    }
  }
  await caches.delete('sharely-shared');
  history.replaceState(null, '', location.pathname);
  return items.length || text ? { items, text } : null;
}
