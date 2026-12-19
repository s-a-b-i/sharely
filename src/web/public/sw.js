// DropKiwi service worker: makes the site installable and usable offline (the app shell), and receives
// files and links from the Android share menu (Web Share Target) and hands them to the app.
const SHELL = 'hopdrop-shell-v1';
const SHARED = 'hopdrop-shared';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function receiveShare(request) {
  const form = await request.formData();
  const cache = await caches.open(SHARED);
  for (const key of await cache.keys()) await cache.delete(key);
  let i = 0;
  for (const f of form.getAll('files')) {
    if (!(f instanceof File)) continue;
    await cache.put(
      new Request(`shared/${i++}`),
      new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'file') } }),
    );
  }
  const text = ['title', 'text', 'url'].map((k) => form.get(k)).filter((v) => typeof v === 'string' && v.trim()).join('\n');
  if (text) await cache.put(new Request('shared/text'), new Response(text));
  return Response.redirect('/app?shared=1', 303);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith(receiveShare(e.request));
    return;
  }
  if (e.request.method !== 'GET') return;
  // Network first (always the newest version), the cached copy when offline.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && res.type === 'basic' && !url.pathname.endsWith('.zip')) {
          const copy = res.clone();
          void caches.open(SHELL).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(async () => (await caches.match(e.request)) || (e.request.mode === 'navigate' ? (await caches.match('/')) || Response.error() : Response.error())),
  );
});
