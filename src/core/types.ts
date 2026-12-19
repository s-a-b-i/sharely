/** Shared state types. The engine owns this state; every UI (popup, app tab, website) only renders it. */

export type PeerStatus = 'starting' | 'online' | 'offline' | 'error';

export interface Me {
  code: string; // e.g. K7QM2XPA (shown as K7QM-2XPA)
  name: string;
  status: PeerStatus;
  error?: string;
  /** One-time key in this device's QR code; a device that sends it back scanned the code. */
  key?: string;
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
  online: boolean;
  lastSeen?: number;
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
  /** Custom nearby service (self-hosted); empty = the DropKiwi website's /api/nearby. */
  discoveryUrl: string;
}

/** A device on the same network found by the nearby service, not saved yet. */
export interface NearbyDevice {
  code: string;
  name: string;
  platform: string;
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
  discoveryUrl: '',
};

/** Commands every client can call. File sending is separate because File objects cannot go through JSON. */
export interface Commands {
  addDevice(code: string, name?: string, key?: string): Device;
  removeDevice(code: string): void;
  renameDevice(code: string, name: string): void;
  sendText(code: string, text: string): string;
  sendUrl(code: string, url: string, name?: string): string;
  respond(id: string, accept: boolean, pair?: boolean): void;
  cancel(id: string): void;
  retry(id: string): void;
  removeTransfer(id: string): void;
  clearHistory(): void;
  updateSettings(patch: Partial<Settings>): Settings;
  newCode(): string;
  reconnect(): void;
  openFile(id: string, index: number, show: boolean): void;
}

export type CommandName = keyof Commands;
