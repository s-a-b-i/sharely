/** Shared state types. The engine owns this state; every UI (popup, app tab, website) only renders it. */

import type { Place } from './place';

export type PeerStatus = 'starting' | 'online' | 'offline' | 'error';

export interface Me {
  code: string; // e.g. K7QM2XPA (shown as K7QM-2XPA)
  name: string;
  status: PeerStatus;
  error?: string;
  /** Where this device is, while that is turned on. */
  place?: Place;
}

export interface Device {
  code: string;
  /** The name the device gives itself. */
  name: string;
  /** Your own name for it, if you renamed it. */
  alias?: string;
  platform: string;
  /** Saved by you. Unpaired devices appear while connected (someone added you) and can be accepted. */
  paired: boolean;
  /** They also have you saved (from their hello). */
  pairedBack: boolean;
  /** It has accepted at least once. */
  met?: boolean;
  /** When you asked it to connect, until it answers. */
  askedAt?: number;
  /** When its page went to the background. Phones stop such a page after a while; it is not gone, and comes back. */
  awayAt?: number;
  /** It answers, but no direct connection can be made: the two networks block it. */
  blocked?: boolean;
  /** It said no to your request; shown until you close it or it goes away. */
  declined?: boolean;
  online: boolean;
  lastSeen?: number;
  /** Where it is, if it shares that. */
  place?: Place;
  /** Its lasting device id (stays when its code changes). */
  id?: string;
  /** The key it gave this device: checks that a hello under a new code really comes from it. */
  vk?: string;
  /** The key this device gave it, to prove itself the same way. */
  pk?: string;
  /** It is offline here, but the nearby service shows its id under this other code: it has probably changed code. */
  movedTo?: string;
}

export type TransferStatus =
  | 'queued' // waiting for the device to come online
  | 'offered' // waiting for the receiver to accept
  | 'requested' // (incoming) waiting for you to accept
  | 'active'
  | 'paused' // connection dropped; resumes when the device is back
  | 'done'
  | 'declined'
  | 'cancelled'
  | 'failed';

export interface TransferFile {
  name: string;
  /** Relative path inside a sent folder, '' for a loose file. */
  dir: string;
  size: number;
  mime: string;
  done: number;
  /** Receiver side: where it was saved. */
  saved?: { downloadId?: number; key?: string };
}

export interface Transfer {
  id: string;
  direction: 'in' | 'out';
  kind: 'files' | 'text';
  peer: string;
  peerName: string;
  /** In UI state only the first files of a big folder are listed; fileCount has them all. */
  files: TransferFile[];
  fileCount?: number;
  text?: string;
  total: number;
  done: number;
  status: TransferStatus;
  error?: string;
  createdAt: number;
  finishedAt?: number;
  /** Bytes per second, smoothed. */
  speed: number;
}

export interface Settings {
  deviceName: string;
  /** Files from paired devices start without asking. Unpaired devices always ask. */
  autoAccept: boolean;
  /** Folder inside Downloads (extension) for received files. */
  folder: string;
  notifications: boolean;
  /** Short sounds when something arrives, is sent, asks to connect or fails. */
  sounds: boolean;
  /** Custom PeerJS signalling server; empty host = the free public PeerJS cloud. */
  signalHost: string;
  signalPort: number;
  signalPath: string;
  signalSecure: boolean;
  signalKey: string;
  /** Extra ICE servers, one per line: "stun:host:port" or "turn:host:port|username|credential". */
  iceServers: string;
  /** Address of your hosted DropKiwi website, used for QR codes and invite links. */
  webUrl: string;
  /** Show this device to others on the same network (nearby discovery) and see theirs. */
  discoverable: boolean;
  /** Show on the map how far away connected devices are, and tell them where this one is. */
  location: boolean;
  /** Custom nearby service (self-hosted); empty = the DropKiwi website's /api/nearby. */
  discoveryUrl: string;
}

/** A device on the same network found by the nearby service, not saved yet. */
export interface NearbyDevice {
  code: string;
  name: string;
  platform: string;
  /** Its lasting device id, if it sends one (only a hint: the nearby service cannot check it). */
  id?: string;
}

export interface EngineState {
  me: Me;
  devices: Device[];
  /** Devices on the same network that are not in your list yet. */
  nearby: NearbyDevice[];
  transfers: Transfer[];
  settings: Settings;
  version: string;
  /** Who runs the engine: the extension or the website. */
  host: 'extension' | 'web';
  /**
   * The website and the extension of one browser are one device: one code, one list, one history. Only one of the
   * two runs at a time; this says the other one runs now (see src/core/twin.ts).
   */
  elsewhere?: 'web' | 'extension';
}

/** Everything that makes a device itself, handed between the website and the extension of one browser. */
export interface Snapshot {
  code: string;
  id: string;
  /** Saved devices, with their keys. */
  devices: Device[];
  history: Transfer[];
  settings: Settings;
}

export const DEFAULT_SETTINGS: Settings = {
  deviceName: '',
  autoAccept: true,
  folder: 'DropKiwi',
  notifications: true,
  sounds: true,
  signalHost: '',
  signalPort: 443,
  signalPath: '/',
  signalSecure: true,
  signalKey: 'peerjs',
  iceServers: '',
  webUrl: '',
  discoverable: true,
  location: false,
  discoveryUrl: '',
};

/** Commands every client can call. File sending is separate because File objects cannot go through JSON. */
export interface Commands {
  addDevice(code: string, name?: string): Device;
  /** Adds a device by a typed or scanned code once that device answers; rejects with the reason otherwise. */
  reach(code: string, name?: string): Promise<Device>;
  removeDevice(code: string): void;
  renameDevice(code: string, name: string): void;
  sendText(code: string, text: string): string;
  sendUrl(code: string, url: string, name?: string): string;
  respond(id: string, accept: boolean, pair?: boolean): void;
  cancel(id: string): void;
  retry(id: string): void;
  removeTransfer(id: string): void;
  clearHistory(): void;
  setPlace(place: Place | null): void;
  updateSettings(patch: Partial<Settings>): Settings;
  newCode(): string;
  /**
   * Extension only, while the website of this browser runs DropKiwi: run it here instead. 'check' only counts the
   * transfers running there; 'idle' moves once they have finished; 'now' moves at once (they stop).
   */
  useHere(mode: 'check' | 'idle' | 'now'): { busy: number; moved: boolean };
  /** A saved device seems to have a new code (Device.movedTo): use it. Returns the code to send to now. */
  followDevice(code: string): string;
  reconnect(): void;
  openFile(id: string, index: number, show: boolean): void;
}

export type CommandName = keyof Commands;
