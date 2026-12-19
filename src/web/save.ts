/**
 * Getting received files out of the browser.
 *
 * Computers and Android download each file as it arrives. Browsers on iPhone and iPad handle one download at a time
 * and ask "Start new download?" for every further file, so there nothing is downloaded by itself: finished files wait
 * here, and one button (SaveTray) hands them to the iOS share sheet together, which can save photos and videos
 * straight to Photos. Where files cannot be shared, photos and videos are downloaded one per tap (nobody wants to unpack
 * a ZIP to see a photo) and other files as a single ZIP.
 */
import { getStored } from '../core/sink';
import type { Transfer } from '../core/types';
import { zip } from '../core/zip';

const ua = navigator.userAgent;
export const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

export interface Waiting {
  /** Where its bytes are stored (src/core/sink.ts). */
  key: string;
  name: string;
  dir: string;
  size: number;
  mime: string;
}

export function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---------- what is waiting to be saved ----------

let waiting: Waiting[] = [];
const listeners = new Set<() => void>();
const set = (list: Waiting[]) => {
  waiting = list;
  listeners.forEach((fn) => fn());
};
export const getWaiting = () => waiting;
export const onWaiting = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function offer(t: Transfer, only?: number) {
  const known = new Set(waiting.map((w) => w.key));
  const more = t.files
    .filter((f, i) => f.saved?.key && !known.has(f.saved.key) && (only === undefined || only === i))
    .map((f) => ({ key: f.saved?.key as string, name: f.name, dir: f.dir, size: f.size, mime: mediaType(f.name, f.mime) }));
  if (more.length) set([...waiting, ...more]);
}
export const settle = (done: Waiting[]) => set(waiting.filter((w) => !done.includes(w)));
export function withdraw(t: Transfer) {
  const gone = new Set(t.files.map((f) => f.saved?.key));
  if (waiting.some((w) => gone.has(w.key))) set(waiting.filter((w) => !gone.has(w.key)));
}

// ---------- one tap at a time ----------

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
  mp4: 'video/mp4', m4v: 'video/x-m4v', mov: 'video/quicktime',
};
/** iOS offers "Save to Photos" only for files it knows are photos or videos. */
function mediaType(name: string, mime: string) {
  return mime && mime !== 'application/octet-stream' ? mime : (TYPES[name.split('.').pop()?.toLowerCase() ?? ''] ?? mime);
}
export const isMedia = (w: Waiting) => /^(image|video)\//.test(w.mime);

/** The share sheet copies what it gets into memory: keep one hand-over small enough for any iPhone. */
const MAX_BYTES = 200 * 1024 * 1024;
const MAX_FILES = 50;
/** The share sheet of some iPhones goes blank with many videos: what to offer after it was closed without saving. */
export const FEW = 5;

/**
 * The files for the next tap: photos and videos first and on their own, because one other file among them takes
 * "Save to Photos" away.
 */
export function nextBatch(list: Waiting[], most = MAX_FILES): Waiting[] {
  const media = list.filter(isMedia);
  const pool = media.length ? media : list;
  const out: Waiting[] = [];
  let bytes = 0;
  for (const w of pool) {
    if (out.length && (out.length >= most || bytes + w.size > MAX_BYTES)) break;
    out.push(w);
    bytes += w.size;
  }
  return out;
}

/** What iOS calls the button in its share sheet. */
export function sheetButton(batch: Waiting[]): string {
  const n = batch.length;
  if (!batch.every(isMedia)) return 'Save to Files';
  const videos = batch.filter((w) => w.mime.startsWith('video/')).length;
  const kind = videos === 0 ? 'Image' : videos === n ? 'Video' : 'Item';
  return n === 1 ? `Save ${kind}` : `Save ${n} ${kind}s`;
}

/** Opened before the tap: iOS only shows the share sheet if it is asked for right when the button is pressed. */
export async function load(batch: Waiting[]): Promise<{ item: Waiting; file: File }[]> {
  const out: { item: Waiting; file: File }[] = [];
  for (const item of batch) {
    const file = await getStored(item.key, item.name, item.mime);
    if (file) out.push({ item, file });
  }
  return out;
}

const one = (list: { file: File }[]) => list.reduce((a, l) => a + l.file.size, 0);

/** Hands the files over. Returns what was taken: nothing if the share sheet was closed without saving. */
export async function save(loaded: { item: Waiting; file: File }[]): Promise<Waiting[]> {
  const all = loaded.map((l) => l.item);
  const files = loaded.map((l) => l.file);
  const data = { files };
  if (one(loaded) <= MAX_BYTES && navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return all;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return [];
      // Sharing is blocked here (an in-app browser, a policy): download instead.
    }
  }
  const single = loaded[0];
  if (!single) return [];
  if (loaded.length === 1 || isMedia(single.item)) {
    download(single.file, single.item.name);
    return [single.item];
  }
  download(await zip(loaded.map((l) => ({ name: l.item.dir ? `${l.item.dir}/${l.item.name}` : l.item.name, file: l.file }))), `DropKiwi ${loaded.length} files.zip`);
  return all;
}
