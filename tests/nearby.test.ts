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
