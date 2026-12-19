/** Device codes: 8 characters from an alphabet without look-alikes (no 0/O, 1/I/L, U). ~1.1e12 combinations. */
export const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_LENGTH = 8;
const PREFIX = 'hopdrop-v1-';

export function newCode(rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const out: string[] = [];
  // Rejection sampling keeps every character equally likely.
  const limit = 256 - (256 % ALPHABET.length);
  while (out.length < CODE_LENGTH) {
    for (const b of rand(CODE_LENGTH * 2)) {
      if (b < limit && out.length < CODE_LENGTH) out.push(ALPHABET[b % ALPHABET.length] as string);
    }
  }
  return out.join('');
}

/** Accepts what people type or paste: lower case, spaces, dashes, a whole invite link, O for 0 and so on. */
export function normalizeCode(input: string): string | null {
  const fromLink = /[#?&]c=([A-Za-z0-9-]+)/.exec(input);
  const raw = (fromLink ? fromLink[1] ?? '' : input)
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (raw.length !== CODE_LENGTH) return null;
  for (const ch of raw) if (!ALPHABET.includes(ch)) return null;
  return raw;
}

export const formatCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
export const peerId = (code: string) => PREFIX + code.toLowerCase();
export const codeFromPeerId = (id: string) => (id.startsWith(PREFIX) ? id.slice(PREFIX.length).toUpperCase() : null);

export function inviteLink(webUrl: string, code: string): string | null {
  const base = webUrl.trim();
  if (!/^https?:\/\//i.test(base)) return null;
  return `${base.replace(/#.*$/, '')}#c=${code}`;
}

/**
 * What a QR code holds: the invite link plus a one-time key. Whoever scanned it was in front of the screen, so the
 * device that showed it connects without asking. Without a website address only DropKiwi's own scanners can read it.
 */
export const qrText = (webUrl: string, code: string, key: string) => `${inviteLink(webUrl, code) ?? `hopdrop:#c=${code}`}&k=${key}`;

/** The one-time key in a scanned QR code. */
export const keyOf = (text: string) => /[#?&]k=([a-z0-9]{8,40})/i.exec(text)?.[1];
