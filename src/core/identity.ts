/**
 * Who a device is, apart from its code. A code can change (the user makes a new one, or it was found in use on
 * another device); the device id stays, so saved devices can follow the new code.
 *
 * The id alone proves nothing: anyone can claim one. So every pair of saved devices also swaps a secret key once
 * (over their encrypted connection), and a device proves it is the same one by sending an HMAC of
 * "dk1|<its code>|<the other's code>" made with the key it gave the other. Each pair has its own keys, so a saved
 * device cannot use what it holds to pose as someone else to a third device.
 *
 * The Flutter app (apps/flutter/lib/core/identity.dart) makes the same ids, keys and proofs: tests on both sides
 * check one shared example.
 */

const ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const KEY_RE = /^[A-Za-z0-9_-]{43}$/;

export const isDeviceId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);
export const isKey = (v: unknown): v is string => typeof v === 'string' && KEY_RE.test(v);

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** 16 random bytes: 22 characters. */
export const newDeviceId = () => b64url(random(16));
/** 32 random bytes: 43 characters. */
export const newKey = () => b64url(random(32));

const message = (from: string, to: string) => new TextEncoder().encode(`dk1|${from}|${to}`);

/** The proof that the device with code `from` is the one that gave `key` to the device with code `to`. */
export async function makeProof(key: string, from: string, to: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', fromB64url(key) as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', k, message(from, to) as BufferSource)));
}

export async function checkProof(key: string, proof: unknown, from: string, to: string): Promise<boolean> {
  if (!isKey(key) || typeof proof !== 'string' || proof.length !== 43) return false;
  const want = await makeProof(key, from, to);
  // Same length; compare every character so the time taken says nothing about where they differ.
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ proof.charCodeAt(i);
  return diff === 0;
}
