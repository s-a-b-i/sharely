import type { OutItem } from '../core/engine';

/** Files from an <input type=file> (with webkitdirectory, files keep their folder path). */
export function itemsFromInput(list: FileList | null): OutItem[] {
  return Array.from(list ?? []).map((file) => {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
    return { file, dir };
  });
}

type Entry = FileSystemEntry;

function readAll(reader: FileSystemDirectoryReader): Promise<Entry[]> {
  return new Promise((resolve, reject) => {
    const out: Entry[] = [];
    const next = () =>
      reader.readEntries((batch) => {
        if (!batch.length) return resolve(out);
        out.push(...batch);
        next();
      }, reject);
    next();
  });
}

async function walk(entry: Entry, dir: string, out: OutItem[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
    out.push({ file, dir });
  } else if (entry.isDirectory) {
    const sub = dir ? `${dir}/${entry.name}` : entry.name;
    for (const e of await readAll((entry as FileSystemDirectoryEntry).createReader())) await walk(e, sub, out);
  }
}

/** Dropped files and whole folders (folders keep their structure). */
export async function itemsFromDrop(dt: DataTransfer): Promise<OutItem[]> {
  const entries = Array.from(dt.items ?? [])
    .filter((i) => i.kind === 'file')
    .map((i) => i.webkitGetAsEntry?.())
    .filter((e): e is Entry => !!e);
  if (!entries.length) return Array.from(dt.files).map((file) => ({ file, dir: '' }));
  const out: OutItem[] = [];
  for (const e of entries) await walk(e, '', out);
  return out;
}

/** Text or a link dropped instead of files. */
export function textFromDrop(dt: DataTransfer): string {
  return dt.getData('text/uri-list').split('\n').find((l) => l && !l.startsWith('#')) || dt.getData('text/plain') || '';
}
