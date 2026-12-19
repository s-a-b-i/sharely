// Daily cleanup for nearby discovery: deletes the rooms of days before yesterday (they only held who was online then),
// so the store does not grow with every network that ever used DropKiwi. Also empties the store of the earlier
// layout (one blob per device), which nothing reads any more.
import { getStore } from '@netlify/blobs';
import { dayOf, ROOMS_STORE } from '../nearby-core.mjs';

async function empty(store, keep) {
  let n = 0;
  for await (const page of store.list({ paginate: true })) {
    for (const b of page.blobs) {
      if (keep(b.key)) continue;
      await store.delete(b.key);
      n++;
    }
  }
  return n;
}

export default async () => {
  const now = Date.now();
  const recent = new Set([dayOf(now), dayOf(now - 86_400_000)]);
  const rooms = await empty(getStore({ name: ROOMS_STORE }), (key) => recent.has(key.slice(0, 10)));
  const old = await empty(getStore({ name: 'hopdrop-nearby' }), () => false);
  console.log(`nearby sweep: ${rooms} old rooms, ${old} entries of the earlier layout`);
};

export const config = { schedule: '@daily' };
