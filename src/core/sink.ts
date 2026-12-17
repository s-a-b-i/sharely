/**
 * Where received bytes go: a file in the origin private file system (OPFS), written as they arrive,
 * so a 50 GB file never sits in memory. Browsers without OPFS writable streams (older Safari) fall back
 * to memory, which is fine for phone-sized files.
 */
const DIR = 'sharely-incoming';
/** Coalesce small frames into one disk write. */
const BATCH = 4 * 1024 * 1024;

export interface Sink {
  write(buf: ArrayBuffer): Promise<void>;
  /** Commits what was written (also used when pausing). Returns the finished file. */
  close(): Promise<File>;
  abort(): Promise<void>;
  readonly written: number;
}

async function dir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (!navigator.storage?.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(DIR, { create: true });
  } catch {
    return null;
  }
}

let opfsWritable: boolean | null = null;
async function canStream(): Promise<boolean> {
  if (opfsWritable !== null) return opfsWritable;
  const d = await dir();
  opfsWritable = false;
  if (d) {
    try {
      const h = await d.getFileHandle('.probe', { create: true });
      const w = await (h as FileSystemFileHandle & { createWritable?: () => Promise<FileSystemWritableFileStream> }).createWritable?.();
      if (w) {
        await w.close();
        opfsWritable = true;
      }
      await d.removeEntry('.probe').catch(() => undefined);
    } catch {
      opfsWritable = false;
    }
  }
  return opfsWritable;
}

const memory = new Map<string, Blob>();

/** Opens the sink for `key`, keeping the first `offset` bytes if they are already there (resume). */
export async function openSink(key: string, name: string, mime: string, offset: number): Promise<Sink> {
  if (await canStream()) {
    const d = (await dir()) as FileSystemDirectoryHandle;
    const h = await d.getFileHandle(key, { create: true });
    const existing = (await h.getFile()).size;
    const keep = offset > 0 && existing >= offset;
    const w = await h.createWritable({ keepExistingData: keep });
    if (keep) {
      await w.truncate(offset);
      await w.seek(offset);
    }
    let written = keep ? offset : 0;
    let parts: Uint8Array[] = [];
    let pending = 0;
    const flush = async () => {
      if (!pending) return;
      const buf = new Uint8Array(pending);
      let o = 0;
      for (const p of parts) {
        buf.set(p, o);
        o += p.byteLength;
      }
      parts = [];
      pending = 0;
      await w.write(buf);
    };
    let closed = false;
    return {
      get written() {
        return written;
      },
      async write(b) {
        parts.push(new Uint8Array(b));
        pending += b.byteLength;
        written += b.byteLength;
        if (pending >= BATCH) await flush();
      },
      async close() {
        if (!closed) {
          closed = true;
          await flush();
          await w.close();
        }
        const f = await h.getFile();
        return new File([f], name, { type: mime || f.type });
      },
      async abort() {
        closed = true;
        await w.abort().catch(() => undefined);
        await d.removeEntry(key).catch(() => undefined);
      },
    };
  }

  // Memory fallback.
  const prev = memory.get(key);
  const parts: BlobPart[] = prev && offset > 0 && prev.size >= offset ? [prev.slice(0, offset)] : [];
  let written = prev && parts.length ? offset : 0;
  return {
    get written() {
      return written;
    },
    async write(b) {
      parts.push(b);
      written += b.byteLength;
    },
    async close() {
      const blob = new Blob(parts, { type: mime });
      memory.set(key, blob);
      return new File([blob], name, { type: mime });
    },
    async abort() {
      memory.delete(key);
    },
  };
}

/** A received file that is still kept (website: so it can be saved again). */
export async function getStored(key: string, name: string, mime: string): Promise<File | null> {
  const m = memory.get(key);
  if (m) return new File([m], name, { type: mime });
  const d = await dir();
  if (!d) return null;
  try {
    const f = await (await d.getFileHandle(key)).getFile();
    return new File([f], name, { type: mime || f.type });
  } catch {
    return null;
  }
}

export async function removeStored(key: string): Promise<void> {
  memory.delete(key);
  const d = await dir();
  await d?.removeEntry(key).catch(() => undefined);
}

/** Deletes everything stored except `keep` (keys still referenced by history). */
export async function pruneStored(keep: Set<string>): Promise<void> {
  const d = await dir();
  if (!d) return;
  const names: string[] = [];
  for await (const name of (d as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }).keys()) names.push(name);
  for (const n of names) if (!keep.has(n)) await d.removeEntry(n).catch(() => undefined);
}
