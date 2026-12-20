/**
 * The website and the DropKiwi extension in one browser are one device: one code, one list of devices, one history.
 * Only one of the two is connected at a time (the connection server gives a code to one connection), and the other
 * offers "Use it here". They talk over Chrome's site-to-extension messaging (externally_connectable): the website
 * opens a port to the extension's service worker, which passes messages on to the offscreen document that runs the
 * extension's engine.
 *
 *   website                         extension
 *   hello {id, running}   ->        <- { running, busy, same }     same: already one device
 *   join {snap}           ->        <- { snap }                     first meeting: both lists joined (Engine.merge)
 *   take {mode}           ->        <- { busy } | { waiting } | { snap }   run on the website
 *   sync {snap}           ->                                         while the website runs, after it saves
 *   release {snap}        ->                                         the website stops: the extension carries on
 *                         <-  status                 { running }
 *                         <-  ask {mode}             { busy } | { waiting } | { snap }   run in the extension
 *                         <-  handover {snap}                       after 'idle': the transfers have finished
 *
 * mode: 'check' only counts the running transfers, 'idle' moves once they have finished, 'now' moves at once.
 */
import type { Snapshot } from './types';

export type Mode = 'check' | 'idle' | 'now';

export type WebToExt =
  /** running: the website runs DropKiwi now (it reconnected after the extension's service worker restarted). */
  | { t: 'hello'; id: string; running: boolean }
  | { t: 'join'; snap: Snapshot }
  | { t: 'take'; mode: Mode }
  | { t: 'sync'; snap: Snapshot }
  | { t: 'release'; snap: Snapshot }
  | { t: 'ping' };

export type ExtToWeb = { t: 'status' } | { t: 'ask'; mode: Mode } | { t: 'handover'; snap: Snapshot };

/** The service worker tells the offscreen document that the website's port closed (its tab closed or crashed). */
export type BgToExt = { t: 'gone' };

export interface Reply {
  running?: boolean;
  busy?: number;
  same?: boolean;
  waiting?: boolean;
  snap?: Snapshot;
  error?: string;
}

/** A request or a push on the port; `rid` pairs a request with its reply. */
export interface Envelope<T> {
  rid?: string;
  msg?: T;
  reply?: Reply;
}

/** Settings that only make sense in one of the two places, so a hand-over keeps them as they are there. */
export const LOCAL_SETTINGS = ['webUrl', 'folder', 'discoveryUrl'] as const;

/** The port's name, so the extension knows what is calling. */
export const PORT = 'dropkiwi-twin';

/** How long the extension waits after the website lets go before it connects, in case another tab takes over. */
export const RESUME_DELAY = 3000;
