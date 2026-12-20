import type { EngineEvent, OutItem } from '../core/engine';
import type { BgToExt, ExtToWeb, Reply, WebToExt } from '../core/twin';
import type { CommandName, EngineState } from '../core/types';

/** BroadcastChannel between extension pages (popup, app tab) and the offscreen engine. Carries File objects. */
export const CHANNEL = 'hopdrop-engine';

export type PageToEngine =
  | { kind: 'hello' }
  | { kind: 'cmd'; id: string; cmd: CommandName; args: unknown[] }
  | { kind: 'files'; id: string; code: string; items: OutItem[] };

export type EngineToPage =
  | { kind: 'state'; state: EngineState }
  | { kind: 'res'; id: string; ok: boolean; result?: unknown; error?: string };

/** chrome.runtime messages between the service worker and the offscreen engine. */
export type ToBackground =
  | { target: 'bg'; type: 'ensure' }
  | { target: 'bg'; type: 'event'; event: EngineEvent; notifications: boolean }
  | { target: 'bg'; type: 'download'; url: string; filename: string }
  | { target: 'bg'; type: 'devices'; devices: { code: string; name: string }[] }
  | { target: 'bg'; type: 'openApp'; to?: string }
  /** To the website of this browser, if one is connected (src/core/twin.ts). Answers its Reply, or null. */
  | { target: 'bg'; type: 'toWeb'; msg: ExtToWeb; wait: boolean };

export type ToEngine =
  | { target: 'engine'; type: 'cmd'; cmd: CommandName; args: unknown[] }
  | { target: 'engine'; type: 'downloaded'; downloadId: number; ok: boolean }
  | { target: 'engine'; type: 'menuDevices' }
  /** From the website of this browser (or the service worker); the engine answers a Reply. */
  | { target: 'engine'; type: 'twin'; msg: WebToExt | BgToExt };

export type { Reply };
