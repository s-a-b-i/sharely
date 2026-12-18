import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import { uniqueNames, zip } from '../src/core/zip';

test('zip: every file can be read back, with folders, accents and equal names', async () => {
  const files = [
    { name: 'a.jpg', file: new Blob([new Uint8Array([1, 2, 3, 250])]) },
    { name: 'a.jpg', file: new Blob(['second']) },
    { name: 'Ferien/Käse 🧀.txt', file: new Blob(['x'.repeat(70000)]) },
    { name: 'empty', file: new Blob([]) },
  ];
  const b = Buffer.from(await (await zip(files)).arrayBuffer());
  const end = b.length - 22;
  assert.equal(b.readUInt32LE(end), 0x06054b50);
  assert.equal(b.readUInt16LE(end + 10), files.length);
  let at = b.readUInt32LE(end + 16);
  const names: string[] = [];
  for (const f of files) {
    assert.equal(b.readUInt32LE(at), 0x02014b50);
    const size = b.readUInt32LE(at + 24);
    const n = b.readUInt16LE(at + 28);
    names.push(b.toString('utf8', at + 46, at + 46 + n));
    const local = b.readUInt32LE(at + 42);
    assert.equal(b.readUInt32LE(local), 0x04034b50);
    const data = b.subarray(local + 30 + n, local + 30 + n + size);
    assert.deepEqual(data, Buffer.from(await f.file.arrayBuffer()));
    assert.equal(b.readUInt32LE(at + 16), crc32(data));
    at += 46 + n;
  }
  assert.equal(at, end);
  assert.deepEqual(names, ['a.jpg', 'a (2).jpg', 'Ferien/Käse 🧀.txt', 'empty']);
});

test('zip: names stay unique whatever comes in', () => {
  assert.deepEqual(uniqueNames(['a.b/x', 'a.b/x', 'A.B/X', '.env', '.env']), ['a.b/x', 'a.b/x (2)', 'A.B/X (3)', '.env', '.env (2)']);
});
