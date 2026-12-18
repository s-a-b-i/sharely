/**
 * Packs files into one ZIP without compressing them (photos and videos don't get smaller). The files are referenced,
 * not copied, so only the small headers are made in memory; each file is read once for its checksum.
 */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

async function crc32(file: Blob): Promise<number> {
  let c = 0xffffffff;
  for (let at = 0; at < file.size; at += 4 * 1024 * 1024) {
    const part = new Uint8Array(await file.slice(at, at + 4 * 1024 * 1024).arrayBuffer());
    for (let i = 0; i < part.length; i++) c = (TABLE[(c ^ (part[i] as number)) & 255] as number) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Little-endian header: [size in bytes, value] pairs. */
function header(...fields: [2 | 4, number][]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(fields.reduce((a, [n]) => a + n, 0));
  const v = new DataView(out.buffer);
  let at = 0;
  for (const [n, value] of fields) {
    if (n === 2) v.setUint16(at, value, true);
    else v.setUint32(at, value, true);
    at += n;
  }
  return out;
}

/** Two files with the same name would overwrite each other when unpacked: "a.jpg", "a (2).jpg". */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const slash = name.lastIndexOf('/') + 1;
    const dot = name.lastIndexOf('.');
    const cut = dot > slash ? dot : name.length;
    let out = name;
    for (let n = 2; used.has(out.toLowerCase()); n++) out = `${name.slice(0, cut)} (${n})${name.slice(cut)}`;
    used.add(out.toLowerCase());
    return out;
  });
}

/** Up to 4 GB in total (callers pack far less at once). Names may contain folders ("Trip/a.jpg"). */
export async function zip(files: { name: string; file: Blob }[], when = new Date()): Promise<Blob> {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const names = uniqueNames(files.map((f) => f.name));
  const body: BlobPart[] = [];
  const index: BlobPart[] = [];
  let at = 0;
  let indexSize = 0;
  for (const [i, { file }] of files.entries()) {
    const name = new TextEncoder().encode(names[i]);
    const crc = await crc32(file);
    const size = file.size;
    const UTF8 = 0x0800;
    const local = header([4, 0x04034b50], [2, 20], [2, UTF8], [2, 0], [2, time], [2, date], [4, crc], [4, size], [4, size], [2, name.length], [2, 0]);
    const entry = header([4, 0x02014b50], [2, 20], [2, 20], [2, UTF8], [2, 0], [2, time], [2, date], [4, crc], [4, size], [4, size], [2, name.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, at]);
    body.push(local, name, file);
    index.push(entry, name);
    at += local.length + name.length + size;
    indexSize += entry.length + name.length;
  }
  const end = header([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, indexSize], [4, at], [2, 0]);
  return new Blob([...body, ...index, end], { type: 'application/zip' });
}
