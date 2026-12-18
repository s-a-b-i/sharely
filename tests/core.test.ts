import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALPHABET, CODE_LENGTH, codeFromPeerId, formatCode, inviteLink, newCode, normalizeCode, peerId } from '../src/core/codes';
import { formatBytes, formatEta, safePath, safeSegment } from '../src/core/format';
import { frameSize, parseIce, parseMsg } from '../src/core/protocol';

test('codes are 8 characters from the alphabet', () => {
  for (let i = 0; i < 200; i++) {
    const c = newCode();
    assert.equal(c.length, CODE_LENGTH);
    for (const ch of c) assert.ok(ALPHABET.includes(ch), ch);
  }
});

test('typed codes are normalised', () => {
  assert.equal(normalizeCode('k7qm-2xpa'), 'K7QM2XPA');
  assert.equal(normalizeCode(' K7QM 2XPA '), 'K7QM2XPA');
  assert.equal(normalizeCode('https://hopdrop.example.com/#c=K7QM2XPA'), 'K7QM2XPA');
  assert.equal(normalizeCode('K7QM'), null);
  assert.equal(normalizeCode('K7QM-2XPU'), null); // U is not in the alphabet
  assert.equal(formatCode('K7QM2XPA'), 'K7QM-2XPA');
  assert.equal(codeFromPeerId(peerId('K7QM2XPA')), 'K7QM2XPA');
  assert.equal(codeFromPeerId('someone-else'), null);
});

test('invite links need a real web address', () => {
  assert.equal(inviteLink('', 'K7QM2XPA'), null);
  assert.equal(inviteLink('https://x.dev/app/', 'K7QM2XPA'), 'https://x.dev/app/#c=K7QM2XPA');
});

test('received names cannot escape the folder or break Windows', () => {
  assert.deepEqual(safePath('../../etc/passwd'), ['etc', 'passwd']);
  assert.deepEqual(safePath('a\\b/./c'), ['a', 'b', 'c']);
  assert.equal(safeSegment('CON'), '_CON');
  assert.equal(safeSegment('a<b>:c?.txt'), 'a_b__c_.txt');
  assert.equal(safeSegment('...'), 'file');
  assert.ok(safeSegment('x'.repeat(300) + '.mp4').endsWith('.mp4'));
  assert.ok(safeSegment('x'.repeat(300)).length <= 120);
});

test('formatting', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1.50 KB');
  assert.equal(formatBytes(5 * 1024 ** 3), '5.00 GB');
  assert.equal(formatEta(100, 10), '10s left');
  assert.equal(formatEta(0, 10), '');
});

test('protocol helpers', () => {
  assert.deepEqual(parseMsg('{"t":"bye"}'), { t: 'bye' });
  assert.equal(parseMsg('nope'), null);
  assert.equal(frameSize(undefined), 65536);
  assert.equal(frameSize(262144), 262144);
  assert.equal(frameSize(1073741823), 262144);
  assert.deepEqual(parseIce('turn:t.example.com:3478|u|p\nstun:s.example.com:3478\njunk'), [
    { urls: 'turn:t.example.com:3478', username: 'u', credential: 'p' },
    { urls: 'stun:s.example.com:3478' },
  ]);
});

test('saved data moves from the old name to the new one', async () => {
  const { migrateStorage } = await import('../src/core/migrate');
  const m = new Map<string, string>([
    ['sharely:code', '"K7QM2XPA"'],
    ['sharely:devices', '[]'],
    ['hopdrop:settings', '{"sounds":false}'],
    ['sharely:settings', '{"sounds":true}'],
    ['other', 'x'],
  ]);
  const storage = {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  } as Storage;
  migrateStorage(storage);
  assert.equal(m.get('hopdrop:code'), '"K7QM2XPA"');
  assert.equal(m.get('hopdrop:devices'), '[]');
  assert.equal(m.get('hopdrop:settings'), '{"sounds":false}'); // a newer value is kept
  assert.ok(![...m.keys()].some((k) => k.startsWith('sharely:')));
  assert.equal(m.get('other'), 'x');
});

test('every device gets a stable, readable two-word name', async () => {
  const { friendlyName } = await import('../src/core/names');
  assert.equal(friendlyName('K7QM2XPA'), friendlyName('k7qm2xpa'));
  assert.match(friendlyName('K7QM2XPA'), /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  const names = new Set(['K7QM2XPA', 'N3JW8BJ8', 'Q6BRQHN6', '9BGF9N46', 'CCPYA6PP', 'GZXENX9B'].map(friendlyName));
  assert.equal(names.size, 6);
});
