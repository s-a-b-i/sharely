import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error plain JS module shared with the Netlify Function
import { handle, memoryStore, networkOf, roomOf, TTL } from '../netlify/nearby-core.mjs';

test('IPv6 addresses on one network share a room, IPv4 is kept whole', () => {
  assert.equal(networkOf('2a02:810:1:2:aaaa::1'), networkOf('2a02:0810:0001:0002:bbbb:cccc:dddd:eeee'));
  assert.notEqual(networkOf('2a02:810:1:2::1'), networkOf('2a02:810:1:3::1'));
  assert.equal(networkOf('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(roomOf('203.0.113.7'), roomOf('203.0.113.7'));
  assert.notEqual(roomOf('203.0.113.7'), roomOf('203.0.113.8'));
});

test('devices in the same room see each other, other rooms do not', async () => {
  const s = memoryStore();
  const home = roomOf('203.0.113.7');
  const other = roomOf('198.51.100.1');
  assert.deepEqual(await handle(s, home, { code: 'K7QM2XPA', name: 'Laptop', platform: 'Chrome on Windows' }, 1000), { devices: [] });
  assert.deepEqual(await handle(s, other, { code: 'ZZZZ2222', name: 'Stranger' }, 1000), { devices: [] });
  const r = await handle(s, home, { code: 'N3JW8BJ8', name: 'iPhone', platform: 'Safari on iOS' }, 2000);
  assert.deepEqual(r, { devices: [{ code: 'K7QM2XPA', name: 'Laptop', platform: 'Chrome on Windows' }] });
});

test('entries expire, leave removes at once, bad codes are refused', async () => {
  const s = memoryStore();
  const room = roomOf('203.0.113.7');
  await handle(s, room, { code: 'K7QM2XPA', name: 'Laptop' }, 0);
  assert.equal((await handle(s, room, { code: 'N3JW8BJ8' }, TTL + 1)).devices.length, 0);
  await handle(s, room, { code: 'K7QM2XPA' }, TTL + 2);
  await handle(s, room, { code: 'K7QM2XPA', leave: true }, TTL + 3);
  assert.equal((await handle(s, room, { code: 'N3JW8BJ8' }, TTL + 4)).devices.length, 0);
  assert.ok((await handle(s, room, { code: 'bad' })).error);
  assert.ok((await handle(s, room, { code: 'K7QM2XPU' })).error);
});

test('the Vercel function: same answers, and it writes only now and then', async () => {
  // @ts-expect-error plain JS module
  const { POST, OPTIONS } = await import('../api/nearby.js');
  const ask = async (ip: string, body: unknown) => (await POST(new Request('https://x.test/api/nearby', { method: 'POST', headers: { 'x-real-ip': ip, 'content-type': 'application/json' }, body: JSON.stringify(body) }))).json();
  assert.equal(OPTIONS().status, 204);
  assert.deepEqual(await ask('203.0.113.9', { code: 'K7QM2XPA', name: 'Laptop', platform: 'Chrome on Windows' }), { devices: [] });
  assert.deepEqual(await ask('198.51.100.9', { code: 'ZZZZ2222', name: 'Stranger' }), { devices: [] });
  assert.deepEqual(await ask('203.0.113.9', { code: 'N3JW8BJ8', name: 'iPhone' }), { devices: [{ code: 'K7QM2XPA', name: 'Laptop', platform: 'Chrome on Windows' }] });
  await ask('203.0.113.9', { code: 'K7QM2XPA', leave: true });
  assert.deepEqual(await ask('203.0.113.9', { code: 'N3JW8BJ8', name: 'iPhone' }), { devices: [] });
  assert.ok((await ask('203.0.113.9', { code: 'bad' })).error);
});

test('a check-in reads the room once and writes only when something changed', async () => {
  // @ts-expect-error plain JS module
  const { checkIn, REFRESH } = await import('../netlify/nearby-core.mjs');
  const room: Record<string, { at: number }> = {};
  for (let i = 0; i < 30; i++) checkIn(room, { code: `K7QM${String(2222 + i).replace(/[01]/g, '2')}`.slice(0, 8), name: `Device ${i}` }, 1000);
  assert.equal(Object.keys(room).length > 1, true);
  assert.equal(checkIn(room, { code: 'N3JW8BJ8', name: 'iPhone' }, 2000).changed, true);
  // The same device again soon after, with the same name: nothing to write.
  assert.equal(checkIn(room, { code: 'N3JW8BJ8', name: 'iPhone' }, 2000 + REFRESH - 1).changed, false);
  // A new name is written at once; an old entry is refreshed.
  assert.equal(checkIn(room, { code: 'N3JW8BJ8', name: 'Sara’s iPhone' }, 2001).changed, true);
  assert.equal(checkIn(room, { code: 'N3JW8BJ8', name: 'Sara’s iPhone' }, 2001 + REFRESH).changed, true);
});

test('a room keeps at most MAX_STORED devices, the most recent ones, and answers at most MAX_ROOM', async () => {
  // @ts-expect-error plain JS module
  const { checkIn, MAX_STORED, MAX_ROOM } = await import('../netlify/nearby-core.mjs');
  const room: Record<string, { at: number }> = {};
  const alphabet = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
  const code = (i: number) => `AAAA${[0, 1, 2, 3].map((p) => alphabet[Math.floor(i / alphabet.length ** p) % alphabet.length]).join('')}`;
  for (let i = 0; i < MAX_STORED + 50; i++) checkIn(room, { code: code(i), name: `D${i}` }, 1000 + i);
  assert.equal(Object.keys(room).length, MAX_STORED);
  assert.ok(code(MAX_STORED + 49) in room, 'the newest stays');
  assert.ok(!(code(0) in room), 'the oldest goes');
  const r = checkIn(room, { code: 'N3JW8BJ8' }, 2000 + MAX_STORED).result as { devices: unknown[] };
  assert.equal(r.devices.length, MAX_ROOM);
});

test('Netlify: two devices writing one room at the same time are both kept', async () => {
  // @ts-expect-error plain JS module
  const { checkInRoom } = await import('../netlify/functions/nearby.mjs');
  // A blob store with ETags, like Netlify Blobs: a conditional write fails if someone wrote since the read.
  const blobs = new Map<string, { data: string; etag: string }>();
  let n = 0;
  let reads = 0;
  let before: (() => Promise<void>) | null = null;
  const store = {
    async getWithMetadata(key: string) {
      reads++;
      const b = blobs.get(key);
      return b ? { data: JSON.parse(b.data), etag: b.etag, metadata: {} } : null;
    },
    async setJSON(key: string, value: unknown, opts: { onlyIfMatch?: string; onlyIfNew?: boolean }) {
      const hook = before;
      before = null;
      if (hook) await hook();
      const b = blobs.get(key);
      if (opts.onlyIfNew ? b : opts.onlyIfMatch !== undefined && opts.onlyIfMatch !== b?.etag) return { modified: false };
      blobs.set(key, { data: JSON.stringify(value), etag: String(++n) });
      return { modified: true, etag: String(n) };
    },
  };
  const room = 'r1';
  const now = Date.UTC(2026, 11, 19, 12);
  await checkInRoom(store, room, { code: 'K7QM2XPA', name: 'Laptop' }, now);
  // The iPhone reads; before its write lands, the tablet writes the same room.
  before = async () => void (await checkInRoom(store, room, { code: 'ZZZZ2222', name: 'Tablet' }, now + 1));
  await checkInRoom(store, room, { code: 'N3JW8BJ8', name: 'iPhone' }, now + 1);
  const seen = (await checkInRoom(store, room, { code: 'K7QM2XPA', name: 'Laptop' }, now + 2)) as { devices: { name: string }[] };
  assert.deepEqual(seen.devices.map((d) => d.name).sort(), ['Tablet', 'iPhone']);
  // A device that only checks in again reads once and writes nothing.
  const writes = n;
  reads = 0;
  await checkInRoom(store, room, { code: 'K7QM2XPA', name: 'Laptop' }, now + 3);
  assert.equal(reads, 1);
  assert.equal(n, writes);
});

test('self-hosted: rooms nobody checked in to lately are forgotten', async () => {
  const s = memoryStore();
  await handle(s, roomOf('203.0.113.7'), { code: 'K7QM2XPA' }, 0);
  await handle(s, roomOf('198.51.100.1'), { code: 'N3JW8BJ8' }, 50_000);
  s.sweep(60_000, TTL);
  assert.equal(s.size, 1);
  await handle(s, roomOf('198.51.100.1'), { code: 'N3JW8BJ8', leave: true }, 60_001);
  assert.equal(s.size, 0);
});

test('device ids: passed on when well formed, and a device that changed code is listed once', async () => {
  const s = memoryStore();
  const room = roomOf('203.0.113.9');
  const id = 'bob-device-id-123456';
  await handle(s, room, { code: 'K7QM2XPA', name: 'Bob', platform: 'Chrome', id }, 1000);
  await handle(s, room, { code: 'ZZZZ2222', name: 'Eve', platform: 'Chrome', id: '<script>' }, 1000);
  let r = await handle(s, room, { code: 'HHHH2222', name: 'Me' }, 2000);
  assert.deepEqual(r.devices.map((d: { code: string; id?: string }) => [d.code, d.id]).sort(), [['K7QM2XPA', id], ['ZZZZ2222', undefined]]);
  // Bob makes a new code: his old entry goes at once instead of after the expiry.
  await handle(s, room, { code: 'N3JW8BJ8', name: 'Bob', platform: 'Chrome', id }, 3000);
  r = await handle(s, room, { code: 'HHHH2222', name: 'Me' }, 4000);
  assert.deepEqual(r.devices.map((d: { code: string }) => d.code).sort(), ['N3JW8BJ8', 'ZZZZ2222']);
});
