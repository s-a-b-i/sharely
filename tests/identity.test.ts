import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { checkProof, isDeviceId, isKey, makeProof, newDeviceId, newKey } from '../src/core/identity';
import type { Device, Settings, Transfer } from '../src/core/types';

// The same example is checked in apps/flutter/test/core_test.dart, so both apps make the same proofs.
const KEY = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8'; // bytes 0..31
const PROOF = 'k3r4b1Pm2ZbjLPWLwAVUZFrncEmR0JiHfhHcmCkRTHc';

test('proofs: HMAC-SHA256 of "dk1|from|to", base64url, the same as the Flutter app', async () => {
  const raw = Buffer.from(Array.from({ length: 32 }, (_, i) => i));
  assert.equal(raw.toString('base64url'), KEY);
  const expected = createHmac('sha256', raw).update('dk1|K7QM2XPA|N3JW8BJ8').digest('base64url');
  assert.equal(await makeProof(KEY, 'K7QM2XPA', 'N3JW8BJ8'), expected);
  assert.equal(expected, PROOF);
  assert.equal(await checkProof(KEY, PROOF, 'K7QM2XPA', 'N3JW8BJ8'), true);
});

test('proofs: another sender, receiver, key or a damaged proof fails', async () => {
  assert.equal(await checkProof(KEY, PROOF, 'N3JW8BJ8', 'K7QM2XPA'), false);
  assert.equal(await checkProof(KEY, PROOF, 'K7QM2XPA', 'ZZZZ2222'), false);
  assert.equal(await checkProof(newKey(), PROOF, 'K7QM2XPA', 'N3JW8BJ8'), false);
  assert.equal(await checkProof(KEY, PROOF.slice(0, -1) + 'x', 'K7QM2XPA', 'N3JW8BJ8'), false);
  assert.equal(await checkProof(KEY, undefined, 'K7QM2XPA', 'N3JW8BJ8'), false);
  assert.equal(await checkProof('short', PROOF, 'K7QM2XPA', 'N3JW8BJ8'), false);
});

test('ids and keys: random, well formed, and garbage is refused', () => {
  const a = newDeviceId();
  assert.ok(isDeviceId(a) && a.length === 22 && a !== newDeviceId());
  assert.ok(isKey(newKey()));
  for (const bad of ['', 'x'.repeat(15), 'has space in it 12345', '<script>alert(1)</script>', 42, null]) assert.equal(isDeviceId(bad), false);
});

// ---------- the engine: recognising a saved device under a new code ----------

(globalThis as Record<string, unknown>).__VERSION__ = 'test';
// PeerJS is a browser bundle; these tests never open a connection, so a stand-in is enough.
registerHooks({
  resolve: (spec, ctx, next) => (spec === 'peerjs' ? { url: 'data:text/javascript,export class Peer {}', shortCircuit: true } : next(spec, ctx)),
});

const ME = 'HHHH2222';
const OLD = 'K7QM2XPA';
const NEW = 'N3JW8BJ8';
const BOB_ID = 'bob-device-id-123456';

interface Sent {
  t: string;
  [k: string]: unknown;
}

async function setup(saved: Partial<Device>[] = []) {
  const { Engine } = await import('../src/core/engine');
  const events: { type: string; [k: string]: unknown }[] = [];
  const stored = new Map<string, unknown>();
  const engine = new Engine({
    kind: 'web',
    load: async <T,>(k: string) => stored.get(k) as T | undefined,
    save: async (k, v) => void stored.set(k, v),
    saveFile: async () => ({}),
    openFile: () => undefined,
    forget: () => undefined,
    event: (e) => void events.push(e as never),
  });
  // Reach into the private state: no network in a unit test.
  const e = engine as unknown as {
    me: { code: string; name: string; status: string };
    id: string;
    settings: Settings;
    devices: Map<string, Device>;
    transfers: Map<string, Transfer>;
    links: Map<string, unknown>;
    nearby: { code: string; name: string; platform: string; id?: string }[];
    onMsg(link: unknown, m: unknown): void;
    persist(): Promise<void>;
    dial(code: string): void;
  };
  e.me = { code: ME, name: 'Me', status: 'online' };
  e.id = 'my-own-device-id-000';
  e.dial = () => undefined;
  for (const d of saved) e.devices.set(d.code!, { name: 'Bob laptop', platform: 'Chrome', paired: true, pairedBack: false, online: false, ...d } as Device);
  const link = (code: string) => {
    const sent: Sent[] = [];
    const l = { code, open: true, openedAt: Date.now(), initiator: code, wake: () => undefined, conn: { send: (s: string) => void sent.push(JSON.parse(s)), close: () => undefined } };
    e.links.set(code, l);
    return { l, sent };
  };
  const settle = () => new Promise((r) => setTimeout(r, 30));
  return { engine, e, events, stored, link, settle };
}

const hello = (extra: Record<string, unknown>) => ({ t: 'hello', v: 1, name: 'Bob laptop', platform: 'Chrome', paired: true, app: 'x', ...extra });

test('engine: a saved device proving itself under a new code moves to it, with your name for it and its waiting files', async () => {
  const { e, events, link, settle } = await setup([{ code: OLD, alias: 'Office PC', id: BOB_ID, vk: KEY, pk: newKey(), met: true }]);
  e.transfers.set('t1', { id: 't1', direction: 'out', kind: 'text', peer: OLD, peerName: 'Office PC', files: [], text: 'hi', total: 0, done: 0, status: 'queued', createdAt: 1, speed: 0 });
  const { l } = link(NEW);
  e.onMsg(l, hello({ id: BOB_ID, knows: true, proof: await makeProof(KEY, NEW, ME) }));
  await settle();
  assert.equal(e.devices.has(OLD), false);
  const d = e.devices.get(NEW)!;
  assert.equal(d.paired, true);
  assert.equal(d.alias, 'Office PC');
  assert.equal(d.vk, KEY);
  assert.equal(d.id, BOB_ID);
  assert.equal(e.transfers.get('t1')!.peer, NEW);
  assert.deepEqual(events.filter((x) => x.type === 'moved').map((x) => x.from), [OLD]);
  // Not shown as a stranger asking to connect.
  assert.equal(events.some((x) => x.type === 'pair'), false);
});

test('engine: a device claiming a saved id without the right proof changes nothing', async () => {
  const { e, events, link, settle } = await setup([{ code: OLD, alias: 'Office PC', id: BOB_ID, vk: KEY }]);
  const { l } = link(NEW);
  // Its proof is for another receiver, and then none at all.
  e.onMsg(l, hello({ id: BOB_ID, proof: await makeProof(KEY, NEW, 'ZZZZ2222') }));
  await settle();
  e.onMsg(l, hello({ id: BOB_ID }));
  await settle();
  assert.equal(e.devices.get(OLD)?.alias, 'Office PC');
  const stranger = e.devices.get(NEW)!;
  assert.equal(stranger.paired, false);
  assert.equal(stranger.id, undefined, 'it does not get the claimed id');
  assert.equal(events.some((x) => x.type === 'moved'), false);
  assert.equal(events.filter((x) => x.type === 'pair').length, 1, 'it is a new device asking to connect');
});

test('engine: saved devices swap keys once, and a later hello carries a proof the other side can check', async () => {
  const { e, link, settle, stored } = await setup([{ code: OLD, id: BOB_ID }]);
  const { l, sent } = link(OLD);
  e.onMsg(l, hello({ id: BOB_ID, knows: false }));
  await settle();
  const key = sent.find((m) => m.t === 'key');
  assert.ok(key && isKey(key.k), 'gives it a key');
  assert.equal(e.devices.get(OLD)!.pk, key.k);
  e.onMsg(l, hello({ id: BOB_ID, knows: false }));
  await settle();
  assert.equal(sent.filter((m) => m.t === 'key').length, 1, 'once per connection');
  // It gives one back.
  const theirs = newKey();
  e.onMsg(l, { t: 'key', k: theirs });
  e.onMsg(l, { t: 'key', k: 'not a key' });
  assert.equal(e.devices.get(OLD)!.vk, theirs);
  // This device's hello proves itself with the key it gave.
  await (e as unknown as { hello(l: unknown): Promise<void> }).hello(l);
  const h = sent.filter((m) => m.t === 'hello').pop()!;
  assert.equal(h.id, 'my-own-device-id-000');
  assert.equal(h.knows, true);
  assert.equal(await checkProof(key.k as string, h.proof, ME, OLD), true);
  // Saved with the device, but never in the state the pages get.
  await e.persist();
  const saved = (stored.get('devices') as Device[])[0]!;
  assert.equal(saved.vk, theirs);
  assert.equal(saved.pk, key.k);
  assert.equal(saved.id, BOB_ID);
  const shown = (e as unknown as { getState(): { devices: Device[] } }).getState().devices[0]!;
  assert.equal(shown.vk, undefined);
  assert.equal(shown.pk, undefined);
});

test('engine: an old app without ids gets no key and nothing breaks', async () => {
  const { e, link, settle } = await setup([{ code: OLD }]);
  const { l, sent } = link(OLD);
  e.onMsg(l, hello({}));
  await settle();
  assert.equal(sent.some((m) => m.t === 'key'), false);
  assert.equal(e.devices.get(OLD)!.online, true);
});

test('engine: a saved offline device seen nearby under a new code is offered, and followed on your word', async () => {
  const { engine, e, settle } = await setup([
    { code: OLD, id: BOB_ID, vk: KEY },
    { code: 'ZZZZ2222', id: 'carol-device-id-12345' },
  ]);
  e.nearby = [
    { code: NEW, name: 'Bob laptop', platform: 'Chrome', id: BOB_ID },
    { code: 'MMMM3333', name: 'Carol', platform: 'Safari', id: 'carol-device-id-12345' },
  ];
  const state = engine.getState();
  assert.equal(state.devices.find((d) => d.code === OLD)!.movedTo, NEW);
  assert.equal(state.devices.find((d) => d.code === 'ZZZZ2222')!.movedTo, 'MMMM3333');
  assert.deepEqual(state.nearby, [], 'not listed twice');
  // With a key: it must still prove itself, so sending goes to the saved entry for now.
  assert.equal(engine.followDevice(OLD), OLD);
  // Without a key, your word moves it at once.
  assert.equal(engine.followDevice('ZZZZ2222'), 'MMMM3333');
  await settle();
  assert.equal(e.devices.has('ZZZZ2222'), false);
  assert.equal(e.devices.get('MMMM3333')!.paired, true);
  // An online device is not "moved", whatever the nearby list says.
  e.devices.get(OLD)!.online = true;
  assert.equal(engine.getState().devices.find((d) => d.code === OLD)!.movedTo, undefined);
});

test('engine: a followed code that does not prove itself is reported, and the saved device stays', async () => {
  const { engine, e, events, link, settle } = await setup([{ code: OLD, alias: 'Office PC', id: BOB_ID, vk: KEY }]);
  e.nearby = [{ code: NEW, name: 'Office PC', platform: 'Chrome', id: BOB_ID }];
  engine.followDevice(OLD);
  const { l } = link(NEW);
  e.onMsg(l, hello({ id: BOB_ID, proof: 'x'.repeat(43) }));
  await settle();
  assert.deepEqual(events.filter((x) => x.type === 'notSame').map((x) => x.code), [NEW]);
  assert.equal(e.devices.get(OLD)?.alias, 'Office PC');
});

// ---------- the website and the extension of one browser become one device ----------

test('merge: the side with more saved devices keeps its code and id; lists and histories are joined', async () => {
  const { Engine } = await import('../src/core/engine');
  const { DEFAULT_SETTINGS } = await import('../src/core/types');
  const dev = (code: string, extra: Partial<Device> = {}) => ({ code, name: code, platform: '', paired: true, pairedBack: false, online: false, ...extra }) as Device;
  const tr = (id: string, at: number) => ({ id, direction: 'in', kind: 'text', peer: 'K7QM2XPA', peerName: 'x', files: [], total: 0, done: 0, status: 'done', createdAt: at, speed: 0 }) as Transfer;
  const ext = { code: 'EEEE2222', id: 'extension-id-0000000', devices: [dev('K7QM2XPA', { vk: KEY }), dev('N3JW8BJ8')], history: [tr('a', 1), tr('b', 3)], settings: { ...DEFAULT_SETTINGS, deviceName: '' } };
  const web = { code: 'WWWW3333', id: 'website-id-000000000', devices: [dev('K7QM2XPA', { alias: 'Office', pk: KEY }), dev('ZZZZ2222'), dev('EEEE2222')], history: [tr('b', 3), tr('c', 2)], settings: { ...DEFAULT_SETTINGS, deviceName: 'Laptop' } };
  const m = Engine.merge(ext, web);
  // The website has more saved devices here (one of them is the extension itself, which is dropped).
  assert.equal(m.code, 'WWWW3333');
  assert.deepEqual(m.devices.map((d) => d.code).sort(), ['K7QM2XPA', 'N3JW8BJ8', 'ZZZZ2222']);
  const k = m.devices.find((d) => d.code === 'K7QM2XPA')!;
  assert.equal(k.vk, KEY, 'keys from both sides are kept');
  assert.equal(k.pk, KEY);
  assert.equal(k.alias, 'Office');
  assert.deepEqual(m.history.map((t) => t.id), ['b', 'c', 'a']);
  assert.equal(m.settings.deviceName, 'Laptop');
  // A tie keeps the first (the extension's) identity.
  assert.equal(Engine.merge(ext, { ...web, devices: web.devices.slice(0, 2) }).code, 'EEEE2222');
});

test('adopt: a stopped engine takes over the snapshot, keeps its local settings, and fails what cannot continue', async () => {
  const { e, engine, stored } = await setup([{ code: OLD }]);
  const { DEFAULT_SETTINGS } = await import('../src/core/types');
  (e as unknown as { started: boolean; stopped: boolean }).started = true;
  (e as unknown as { stopped: boolean }).stopped = true;
  e.settings = { ...DEFAULT_SETTINGS, folder: 'Mine', webUrl: 'https://here.example' };
  await engine.adopt(
    {
      code: NEW,
      id: BOB_ID,
      devices: [{ code: 'ZZZZ2222', name: 'Z', platform: '', paired: true, pairedBack: false, online: true, vk: KEY }],
      history: [{ id: 't', direction: 'out', kind: 'text', peer: 'ZZZZ2222', peerName: 'Z', files: [], total: 0, done: 0, status: 'active', createdAt: 1, speed: 5 }],
      settings: { ...DEFAULT_SETTINGS, folder: 'Theirs', webUrl: 'https://there.example', deviceName: 'Shared name' },
    },
    ['folder', 'webUrl'],
  );
  const s = engine.getState();
  assert.equal(s.me.code, NEW);
  assert.equal(s.me.name, 'Shared name');
  assert.equal(s.settings.folder, 'Mine');
  assert.equal(s.settings.webUrl, 'https://here.example');
  assert.deepEqual(s.devices.map((d) => [d.code, d.online]), [['ZZZZ2222', false]]);
  assert.equal(s.transfers[0]!.status, 'failed');
  assert.equal(stored.get('code'), NEW);
  assert.equal(stored.get('id'), BOB_ID);
  assert.equal((stored.get('devices') as Device[])[0]!.vk, KEY);
  // It refuses while connected: two engines would answer under one code.
  (e as unknown as { stopped: boolean }).stopped = false;
  await assert.rejects(engine.adopt(engine.snapshot()));
});
