/**
 * The transfer engine. One instance per device: in the extension it lives in the offscreen document (so the
 * browser can receive while no DropKiwi page is open); on the website it lives in the page.
 *
 * Devices find each other through a PeerJS signalling server (only connection set-up goes through it), then talk
 * over an end-to-end encrypted WebRTC data channel (DTLS). File bytes go straight from one device to the other.
 * There is no size limit: the sender reads the file in blocks, the receiver writes each block to disk as it
 * arrives, and a window of acknowledged bytes keeps memory flat on both sides however big the file is.
 */
import { Peer, type DataConnection, type PeerError } from 'peerjs';
import { codeFromPeerId, formatCode, newCode, normalizeCode, peerId } from './codes';
import { checkProof, isDeviceId, isKey, makeProof, newDeviceId, newKey } from './identity';
import { friendlyName } from './names';
import { placeOf, type Place } from './place';
import { isUrl, platformName, safePath, safeSegment, uid } from './format';
import { ACK_EVERY, frameSize, MAX_BUFFERED, MAX_TEXT, parseIce, parseMsg, PROTOCOL, READ_BLOCK, WINDOW, type Msg, type WireFile } from './protocol';
import { isOldSite } from './site';
import { openSink, removeStored, type Sink } from './sink';
import { DEFAULT_SETTINGS, type Device, type EngineState, type Me, type NearbyDevice, type Settings, type Snapshot, type Transfer, type TransferFile } from './types';

export type EngineEvent =
  | { type: 'request'; transfer: Transfer }
  | { type: 'received'; transfer: Transfer }
  | { type: 'sent'; transfer: Transfer }
  | { type: 'failed'; transfer: Transfer }
  | { type: 'pair'; device: Device }
  /** A saved device proved it is the same one under a new code; the list now uses the new code. */
  | { type: 'moved'; device: Device; from: string }
  /** A code that `followDevice` dialled turned out not to be the device it was taken for. */
  | { type: 'notSame'; device: Device; code: string }
  /** This device's code was in use on another device for good (a copied browser profile or app backup): it has a new one. */
  | { type: 'renewed'; code: string }
  | { type: 'badge'; text: string };

export interface Host {
  kind: 'extension' | 'web';
  load<T>(key: string): Promise<T | undefined>;
  save(key: string, value: unknown): Promise<void>;
  /** Hands a finished file to the platform (Downloads folder, or keep for "Save"). */
  saveFile(t: Transfer, index: number, file: File, path: string[], key: string): Promise<TransferFile['saved']>;
  openFile(t: Transfer, index: number, show: boolean): void;
  /** A finished transfer was removed from history: free what is stored for it. */
  forget(t: Transfer): void;
  event(e: EngineEvent): void;
  /** Where the nearby service is (null: no nearby discovery on this platform). */
  discoveryUrl?(settings: Settings): string | null;
  /** The website's address, when this device knows it (shared with saved devices). */
  site?(settings: Settings): string | null;
}

export interface OutItem {
  file: File;
  dir: string;
}

interface Link {
  code: string;
  conn: DataConnection;
  initiator: string;
  open: boolean;
  openedAt: number;
  /** Address of the website, if the other device runs it. */
  site?: string;
  /** Outgoing transfer currently offered or streaming on this link. */
  sending?: string;
  /** Incoming transfer whose bytes are arriving now. */
  receiving?: string;
  /** Its hello carried a device id: it takes part in keys and proofs (src/core/identity.ts). */
  modern?: boolean;
  /** It holds a key from this device already. */
  knows?: boolean;
  wake: () => void;
}

interface Incoming {
  index: number;
  sink: Sink | null;
  /** Every disk operation runs in order on this chain. */
  chain: Promise<unknown>;
  lastAck: number;
  failed: boolean;
}

interface Outgoing {
  items: OutItem[];
  acked: number;
  accepted?: { index: number; offset: number };
  resolveAccept?: (v: { index: number; offset: number } | null) => void;
  resolveDone?: () => void;
}

const HISTORY = 'history';
const DEVICES = 'devices';
const SETTINGS = 'settings';
const CODE = 'code';
const TOKEN = 'token';
const ID = 'id';
/**
 * How long the server may refuse this device's code before it counts as taken for good. A connection of this same
 * device that the server has not noticed is gone holds it for at most 60 s; past that, another device runs with the
 * same code and keys (a copied browser profile), and one of the two must change.
 */
const TAKEN_FOR_GOOD = 120_000;
const MAX_HISTORY = 300;
const STATE_FILES = 60;

/** How long a connection may stay 'disconnected' before it is given up. */
const ICE_GRACE = 30_000;

const DEFAULT_ICE: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

const isFinished = (t: Transfer) => t.status === 'done' || t.status === 'declined' || t.status === 'cancelled' || t.status === 'failed';

export class Engine {
  private me: Me = { code: '', name: '', status: 'starting' };
  private settings: Settings = { ...DEFAULT_SETTINGS };
  private devices = new Map<string, Device>();
  private transfers = new Map<string, Transfer>();
  private peer: Peer | null = null;
  private links = new Map<string, Link>();
  private dialing = new Map<string, { conn: DataConnection; at: number }>();
  /** reach() waiting to hear whether a typed code belongs to a device that answers. */
  private probes = new Map<string, (found: boolean) => void>();
  private out = new Map<string, Outgoing>();
  private incoming = new Map<string, Incoming>();
  private listeners = new Set<(s: EngineState) => void>();
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 1000;
  private lastBadge = '';
  private speedSamples = new Map<string, { at: number; done: number }>();
  private started = false;
  /** Set by stop(): no connection and no automatic reconnect until resume(). */
  private stopped = false;
  /** Consecutive "code already in use" answers from the server. */
  private idTaken = 0;
  /** When the server started refusing the code (0: it is not refusing). */
  private idTakenSince = 0;
  /** This device's lasting id. */
  private id = '';
  /** New code -> saved device's old code, for codes dialled by followDevice until they prove who they are. */
  private follow = new Map<string, string>();
  /** Proves to the connection server that a reload is the same device, so its code is never refused. */
  private token = '';
  /** This page is in the background. */
  private away = false;
  private lastTick = Date.now();
  private nearby: NearbyDevice[] = [];
  private nearbyBusy = false;
  private nearbyRound = 0;
  /**
   * Saved devices that did not answer, and when to call them again. A device that comes online calls every saved
   * device itself, so calling an absent one less often loses nothing; it only spares the connection server and this
   * device a call (and a WebRTC setup) every 15 seconds per absent device.
   */
  private misses = new Map<string, { n: number; next: number }>();
  private historyDirty = false;

  constructor(private host: Host) {}

  // ---------- lifecycle ----------

  /** `connect`: false loads everything but stays offline until resume() (the extension may be running it). */
  async start(connect = true): Promise<void> {
    if (this.started) return connect ? this.resume() : undefined;
    this.started = true;
    if (!connect) this.stopped = true;
    this.settings = { ...DEFAULT_SETTINGS, ...((await this.host.load<Partial<Settings>>(SETTINGS)) ?? {}) };
    if (isOldSite(this.settings.webUrl)) this.settings.webUrl = '';
    let code = await this.host.load<string>(CODE);
    if (!code || !normalizeCode(code)) {
      code = newCode();
      await this.host.save(CODE, code);
    }
    this.token = (await this.host.load<string>(TOKEN)) ?? '';
    if (!this.token) await this.host.save(TOKEN, (this.token = uid()));
    this.id = (await this.host.load<string>(ID)) ?? '';
    if (!isDeviceId(this.id)) await this.host.save(ID, (this.id = newDeviceId()));
    this.me = { code, name: '', status: 'starting' };
    this.me.name = this.deviceName(); // needs the code first (the default name comes from it)
    for (const d of (await this.host.load<Device[]>(DEVICES)) ?? []) this.devices.set(d.code, { ...d, paired: true, online: false, pairedBack: false, place: undefined, blocked: undefined, declined: undefined, met: d.met ?? !!d.lastSeen, name: d.name === 'New device' ? friendlyName(d.code) : d.name });
    for (const t of (await this.host.load<Transfer[]>(HISTORY)) ?? []) {
      // Anything unfinished from a previous run cannot continue: the sender's files are gone.
      if (!isFinished(t)) Object.assign(t, { status: 'failed', error: 'Interrupted (the browser was closed)', speed: 0 });
      this.transfers.set(t.id, t);
    }
    setInterval(() => this.tick(), 1000);
    setInterval(() => this.dialAll(), 15000);
    setInterval(() => {
      // In the background every third round (36 s) is enough to stay listed: entries expire after 45 s.
      if (!this.away || ++this.nearbyRound % 3 === 0) void this.checkNearby();
    }, 12000);
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.reconnect());
    }
    this.connectPeer();
    this.emit();
  }

  /** The name others see: yours if you set one, else a unique two-word name from the code ("Amber Falcon"). */
  private deviceName() {
    return this.settings.deviceName.trim() || friendlyName(this.me.code);
  }

  /**
   * Disconnects cleanly and stays offline: used when the page closes or another tab takes over, so the device code
   * is released on the server at once instead of after a timeout.
   */
  stop() {
    this.leaveNearby();
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const peer = this.peer;
    this.peer = null;
    for (const l of this.links.values()) {
      this.send(l, { t: 'leave' });
      this.onLinkLost(l);
    }
    this.links.clear();
    this.dialing.clear();
    peer?.destroy();
    this.me = { ...this.me, status: 'offline', error: undefined };
    this.emit();
  }

  resume() {
    if (!this.stopped) return;
    this.stopped = false;
    this.retryDelay = 1000;
    this.idTaken = 0;
    this.connectPeer();
  }

  private connectPeer() {
    if (this.stopped) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.peer?.destroy();
    for (const l of [...this.links.values()]) {
      this.links.delete(l.code);
      this.onLinkLost(l);
      this.setOnline(l.code, false);
    }
    this.dialing.clear();
    const s = this.settings;
    const iceServers = [...DEFAULT_ICE, ...parseIce(s.iceServers)];
    const custom = s.signalHost.trim();
    const peer = new Peer(peerId(this.me.code), {
      ...(custom ? { host: custom, port: s.signalPort || (s.signalSecure ? 443 : 80), path: s.signalPath || '/', secure: s.signalSecure, key: s.signalKey || 'peerjs' } : {}),
      config: { iceServers },
      token: this.token,
      debug: 0,
      // The server drops a device after 60 s without a sign of life; every 15 s keeps it well inside that with a
      // third of the traffic of the default 5 s, which matters on a server with many devices.
      pingInterval: 15000,
    });
    this.peer = peer;
    this.me = { ...this.me, status: 'starting', error: undefined };
    this.emit();

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.retryDelay = 1000;
      this.idTaken = 0;
      this.idTakenSince = 0;
      this.me = { ...this.me, status: 'online', error: undefined };
      this.emit();
      this.misses.clear();
      this.dialAll();
      void this.checkNearby();
    });
    peer.on('connection', (conn) => {
      if (this.peer !== peer) return;
      const code = codeFromPeerId(conn.peer);
      if (!code) return conn.close();
      this.misses.delete(code);
      this.attach(conn, code, code);
    });
    peer.on('disconnected', () => {
      if (this.peer !== peer || peer.destroyed) return;
      // Lost the signalling server. Open data channels keep working; new connections need it back.
      this.me = { ...this.me, status: 'offline' };
      this.emit();
      this.scheduleRetry(() => this.resignal());
    });
    peer.on('error', (err: PeerError<string>) => {
      if (this.peer !== peer) return;
      const type = err.type;
      if (type === 'peer-unavailable') {
        const m = /hopdrop-v1-[a-z0-9]+/i.exec(err.message);
        const code = m ? codeFromPeerId(m[0].toLowerCase()) : null;
        if (code) {
          this.missed(code);
          this.dropDial(code);
          this.probed(code, false);
        }
        return;
      }
      if (type === 'unavailable-id') {
        // Usually the previous connection of this same device (a reload or a crash) that the server has not let go
        // of yet; it does within about a minute. Only explain it if it lasts.
        this.idTaken++;
        const now = Date.now();
        if (!this.idTakenSince) this.idTakenSince = now;
        else if (now - this.idTakenSince > TAKEN_FOR_GOOD) {
          void this.renew();
          return;
        }
        const lasting = this.idTaken > 6;
        this.me = lasting
          ? { ...this.me, status: 'error', error: 'This device code is in use somewhere else, maybe a copy of this browser profile on another computer. If it stays that way, this device gets a new code by itself in a minute.' }
          : { ...this.me, status: 'starting', error: undefined };
        this.emit();
        this.scheduleRetry(() => this.resignal(), lasting ? 10000 : 3000);
        return;
      }
      if (type === 'invalid-id' || type === 'invalid-key' || type === 'ssl-unavailable' || type === 'browser-incompatible') {
        this.me = { ...this.me, status: 'error', error: err.message };
        this.emit();
        return;
      }
      // network, server-error, socket-error, socket-closed, webrtc …
      this.me = { ...this.me, status: 'offline', error: navigator.onLine === false ? 'No internet connection' : 'Cannot reach the connection server. Retrying…' };
      this.emit();
      this.scheduleRetry(() => this.resignal());
    });
  }

  /** Reaches the connection server again. The devices that are connected stay connected: they do not need it. */
  private resignal() {
    const peer = this.peer;
    if (!peer || peer.destroyed) return this.connectPeer();
    if (peer.disconnected) peer.reconnect();
  }

  /** Somebody is looking again: do not wait for the next attempt. */
  refresh() {
    if (this.stopped || !this.started) return;
    this.retryDelay = 1000;
    this.misses.clear();
    if (this.me.status === 'online') return this.dialAll();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.resignal();
  }

  /** The page went to the background, or came back. Connected devices then know why this one may fall silent. */
  setAway(on: boolean) {
    if (this.away === on) return;
    this.away = on;
    for (const l of this.links.values()) this.send(l, { t: 'away', on });
  }

  private scheduleRetry(fn: () => void, delay?: number) {
    if (this.retryTimer || this.stopped) return;
    const d = delay ?? this.retryDelay;
    this.retryDelay = Math.min(this.retryDelay * 2, 30000);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      fn();
    }, d);
  }

  reconnect() {
    if (this.stopped) return;
    this.retryDelay = 1000;
    this.idTaken = 0;
    this.connectPeer();
  }

  // ---------- nearby discovery ----------

  /**
   * Checks in with the nearby service and learns which devices share this network. Only the code, name and
   * platform are shared; a device found this way still has to accept before anything can be sent.
   */
  private async checkNearby() {
    const url = this.host.discoveryUrl?.(this.settings);
    if (!url || !this.settings.discoverable || this.stopped || this.me.status !== 'online' || this.nearbyBusy) {
      if (this.nearby.length && (!this.settings.discoverable || this.stopped)) {
        this.nearby = [];
        this.emit();
      }
      return;
    }
    this.nearbyBusy = true;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: this.me.code, name: this.deviceName(), platform: platformName(), id: this.id }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { devices?: NearbyDevice[] };
      const next = (Array.isArray(data.devices) ? data.devices : [])
        .map((d) => ({ code: normalizeCode(String(d.code ?? '')) ?? '', name: String(d.name ?? 'Device').slice(0, 60), platform: String(d.platform ?? '').slice(0, 60), id: isDeviceId(d.id) ? d.id : undefined }))
        .filter((d) => d.code && d.code !== this.me.code)
        .slice(0, 20);
      if (JSON.stringify(next) !== JSON.stringify(this.nearby)) {
        this.nearby = next;
        this.emit();
      }
    } catch {
      // No nearby service here (local preview, offline, blocked): codes and QR codes still work.
      if (this.nearby.length) {
        this.nearby = [];
        this.emit();
      }
    } finally {
      this.nearbyBusy = false;
    }
  }

  private leaveNearby() {
    const url = this.host.discoveryUrl?.(this.settings);
    if (!url || !this.me.code) return;
    try {
      void fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: this.me.code, leave: true }), keepalive: true }).catch(() => undefined);
    } catch {
      /* page closing */
    }
  }

  // ---------- connections ----------

  private dialAll() {
    if (this.stopped || !this.peer || this.me.status !== 'online') return;
    const now = Date.now();
    for (const [code, d] of this.dialing)
      if (now - d.at > 20000) {
        this.missed(code);
        this.dropDial(code, !!d.conn.peerConnection?.remoteDescription);
      }
    for (const d of this.devices.values()) if (d.paired && (this.misses.get(d.code)?.next ?? 0) <= now) this.dial(d.code);
    // Devices with queued transfers that are not paired (sent to once) are dialled too.
    for (const t of this.transfers.values()) if (t.direction === 'out' && (t.status === 'queued' || t.status === 'paused')) this.dial(t.peer);
  }

  /** Called again after 30 s, 1, 2 and 4 minutes, then every 5 minutes. */
  private missed(code: string) {
    const n = (this.misses.get(code)?.n ?? 0) + 1;
    this.misses.set(code, { n, next: Date.now() + Math.min(15000 * 2 ** n, 300000) });
  }

  private dial(code: string) {
    if (!this.peer || this.peer.destroyed || this.me.status !== 'online') return;
    if (code === this.me.code || this.links.get(code)?.open || this.dialing.has(code)) return;
    const conn = this.peer.connect(peerId(code), { reliable: true, serialization: 'raw', metadata: { v: PROTOCOL } });
    if (!conn) return;
    this.dialing.set(code, { conn, at: Date.now() });
    this.attach(conn, code, this.me.code);
  }

  /** Tries again soon after a connection broke, not only at the next round. */
  private redial(code: string) {
    for (const ms of [700, 3000, 8000])
      setTimeout(() => {
        if (!this.stopped && this.devices.get(code)?.paired) this.dial(code);
      }, ms);
  }

  /** `blocked`: it answered, but the two found no way to each other. */
  private dropDial(code: string, blocked = false) {
    const d = this.dialing.get(code);
    if (!d) return;
    this.dialing.delete(code);
    try {
      d.conn.close();
    } catch {
      /* already gone */
    }
    // The call went nowhere, but the other device may have called in the meantime.
    const open = !!this.links.get(code)?.open;
    this.setBlocked(code, blocked && !open);
    this.setOnline(code, open);
  }

  private setBlocked(code: string, blocked: boolean) {
    const d = this.devices.get(code);
    if (!d || !!d.blocked === blocked) return;
    d.blocked = blocked || undefined;
    this.emit();
  }

  private attach(conn: DataConnection, code: string, initiator: string) {
    const link: Link = { code, conn, initiator, open: false, openedAt: 0, wake: () => undefined };
    conn.on('open', () => {
      this.misses.delete(code);
      if (this.dialing.get(code)?.conn === conn) this.dialing.delete(code);
      const existing = this.links.get(code);
      if (existing?.open && existing.conn !== conn) {
        // A device only dials when it has no connection, so a new one from the same side, or long after the old one
        // opened, means the old one is dead (an iPhone that slept or lost Wi-Fi): take the new one. Otherwise both
        // sides dialled at once, and both keep the connection started by the smaller code.
        const stale = existing.initiator === initiator || Date.now() - existing.openedAt > 10000;
        const keepNew = stale || initiator === (code < this.me.code ? code : this.me.code);
        if (!keepNew) {
          conn.close();
          return;
        }
        this.links.delete(code);
        existing.open = false;
        existing.wake();
        this.onLinkLost(existing);
        existing.conn.close();
      }
      link.open = true;
      link.openedAt = Date.now();
      this.links.set(code, link);
      const dc = conn.dataChannel;
      if (dc) {
        dc.bufferedAmountLowThreshold = 1024 * 1024;
        dc.addEventListener('bufferedamountlow', () => link.wake());
      }
      this.setBlocked(code, false);
      this.setOnline(code, true);
      this.probed(code, true);
      // The hello goes first: its proof takes a moment to make (Web Crypto is asynchronous).
      void this.hello(link).finally(() => {
        if (this.links.get(code) !== link) return;
        if (this.away) this.send(link, { t: 'away', on: true });
        this.pump(link);
      });
    });
    conn.on('data', (data) => {
      if (this.links.get(code) !== link) return;
      if (typeof data === 'string') {
        const m = parseMsg(data);
        if (m) this.onMsg(link, m);
      } else if (data instanceof ArrayBuffer) {
        this.onBytes(link, data);
      } else if (ArrayBuffer.isView(data)) {
        const v = data as ArrayBufferView;
        this.onBytes(link, v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) as ArrayBuffer);
      }
    });
    const closed = () => {
      if (this.dialing.get(code)?.conn === conn) this.dialing.delete(code);
      if (!link.openedAt && conn.peerConnection?.remoteDescription && conn.peerConnection.iceConnectionState === 'failed' && !this.links.get(code)?.open) this.setBlocked(code, true);
      // A call that never opened but was answered (the other side sent its part) still proves the device exists. A call
      // closed for other reasons decides nothing: when both sides dial at once, one call is dropped while the other
      // opens. Only the server's "no such device" or reach()'s time limit mean not found.
      if (!link.openedAt && conn.peerConnection?.remoteDescription) this.probed(code, true);
      if (this.links.get(code) !== link) return;
      this.links.delete(code);
      link.open = false;
      link.wake();
      this.onLinkLost(link);
      this.setOnline(code, false);
      this.redial(code);
    };
    conn.on('close', closed);
    conn.on('error', closed);
    // ICE can fail silently on some networks; PeerJS reports it through the peer connection.
    conn.on('iceStateChanged', (s: RTCIceConnectionState) => {
      if (s === 'failed' || s === 'closed') closed();
      // A pause of a few seconds (Wi-Fi power saving, a busy network) recovers by itself; closing after 8 s turned each
      // one into a disconnect and reconnect. A connection that is really gone reaches 'failed' on its own.
      if (s === 'disconnected') setTimeout(() => conn.peerConnection?.iceConnectionState === 'disconnected' && conn.close(), ICE_GRACE);
    });
  }

  private setOnline(code: string, online: boolean) {
    const d = this.devices.get(code);
    if (!d) return;
    if (d.online !== online) {
      d.online = online;
      d.lastSeen = Date.now();
      if (!online && !d.paired) this.devices.delete(code);
      this.saveSoon(false);
      this.emit();
    }
  }

  private send(link: Link, m: Msg) {
    if (!link.open) return false;
    try {
      link.conn.send(JSON.stringify(m));
      return true;
    } catch {
      return false;
    }
  }

  private async hello(link: Link) {
    const site = this.host.site?.(this.settings) ?? undefined;
    const d = this.devices.get(link.code);
    const proof = d?.pk ? await makeProof(d.pk, this.me.code, link.code).catch(() => undefined) : undefined;
    this.send(link, { t: 'hello', v: PROTOCOL, name: this.deviceName(), platform: platformName(), paired: !!d?.paired, app: __VERSION__, site, id: this.id, knows: !!d?.vk, proof });
  }

  /** Gives a saved device that takes part in proofs a key to check this device with, once. */
  private offerKey(link: Link) {
    const d = this.devices.get(link.code);
    if (!d?.paired || !link.modern || link.knows) return;
    if (!d.pk) d.pk = newKey();
    if (this.send(link, { t: 'key', k: d.pk })) link.knows = true;
    this.saveSoon(false);
  }

  /**
   * Works out who sent a hello. A saved device under another code with this id, whose key checks the proof, has
   * changed its code: its entry moves to the new code. An id without a valid proof proves nothing and changes nothing.
   */
  private async recognise(link: Link, id: string, proof: unknown): Promise<void> {
    const d = this.devices.get(link.code);
    if (typeof proof === 'string') {
      // The same device under the same code (its id may be new: two installs joined into one, as the website and the
      // extension of one browser do).
      if (d?.vk && (await checkProof(d.vk, proof, link.code, this.me.code))) {
        d.id = id;
        return;
      }
      // A saved device under another code: the one with this id first, then any that holds a key.
      const others = [...this.devices.values()].filter((e) => e.code !== link.code && e.vk).sort((a, b) => Number(b.id === id) - Number(a.id === id));
      for (const e of others)
        if (await checkProof(e.vk as string, proof, link.code, this.me.code)) {
          this.moved(e, link.code, id);
          return;
        }
    }
    if (!d?.id || d.id === id) return;
    // Another install is now behind this code: keys given to the earlier one do not carry over.
    d.vk = undefined;
    d.pk = undefined;
    d.id = id;
  }

  /** `old` proved it now uses `code`: one entry under the new code, keeping your name for it and what waits for it. */
  private moved(old: Device, code: string, id = old.id) {
    const cur = this.devices.get(code);
    const merged: Device = { ...old, ...(cur ?? {}), code, alias: old.alias ?? cur?.alias, paired: old.paired || !!cur?.paired, met: old.met || cur?.met, id, vk: old.vk, pk: old.pk, askedAt: undefined, declined: undefined, movedTo: undefined };
    this.devices.delete(old.code);
    this.devices.set(code, merged);
    this.misses.delete(old.code);
    this.dropDial(old.code);
    this.follow.delete(code);
    for (const t of this.transfers.values()) if (t.peer === old.code) t.peer = code;
    this.host.event({ type: 'moved', device: { ...merged }, from: old.code });
    // The hello it got from here was written before it was recognised (not saved, no proof): say it again, and send
    // what was waiting for it.
    const link = this.linkFor(code);
    if (link) void this.hello(link).finally(() => this.pump(link));
    this.saveSoon(true);
    this.emit();
  }


  /** The extension does not know where the website is hosted; a saved device that runs the website tells it. */
  private learnSite(site: string | undefined) {
    if (this.host.kind !== 'extension' || !site || isOldSite(site) || this.settings.webUrl.trim() || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(site)) return;
    void this.updateSettings({ webUrl: site });
  }

  private linkFor(code: string): Link | undefined {
    const l = this.links.get(code);
    return l?.open ? l : undefined;
  }

  // ---------- messages ----------

  private onMsg(link: Link, m: Msg) {
    switch (m.t) {
      case 'hello': {
        void this.onHello(link, m);
        return;
      }
      case 'key': {
        const d = this.devices.get(link.code);
        if (!d || !isKey(m.k)) return;
        d.vk = m.k;
        this.saveSoon(false);
        return;
      }
      case 'offer':
        return this.onOffer(link, m);
      case 'text':
        return this.onText(link, m);
      case 'accept': {
        const o = this.out.get(m.id);
        o?.resolveAccept?.({ index: m.index | 0, offset: Math.max(0, Number(m.offset) || 0) });
        return;
      }
      case 'decline': {
        const t = this.transfers.get(m.id);
        if (t?.direction === 'out') this.finish(t, 'declined', 'Declined by the other device');
        this.out.get(m.id)?.resolveAccept?.(null);
        this.out.get(m.id)?.resolveDone?.();
        return;
      }
      case 'fs':
        return this.onFileStart(link, m.id, m.index, m.offset);
      case 'fe':
        return this.onFileEnd(link, m.id, m.index);
      case 'ack': {
        const o = this.out.get(m.id);
        const t = this.transfers.get(m.id);
        if (o && t && m.bytes > o.acked) {
          o.acked = m.bytes;
          t.done = Math.min(t.total, m.bytes);
          this.emit();
        }
        link.wake();
        return;
      }
      case 'got':
      case 'done': {
        const t = this.transfers.get(m.id);
        if (t?.direction === 'out' && !isFinished(t)) {
          t.done = t.total;
          for (const f of t.files) f.done = f.size;
          this.finish(t, 'done');
          this.host.event({ type: 'sent', transfer: { ...t } });
        }
        this.out.get(m.id)?.resolveDone?.();
        if (link.sending === m.id) link.sending = undefined;
        this.pump(link);
        return;
      }
      case 'cancel':
      case 'fail': {
        const t = this.transfers.get(m.id);
        if (t && !isFinished(t)) {
          if (m.t === 'cancel') this.finish(t, 'cancelled', 'Cancelled by the other device');
          else this.finish(t, 'failed', String(m.reason || 'Failed on the other device'));
          if (t.direction === 'in') this.dropIncoming(t.id, true);
        }
        this.out.get(m.id)?.resolveAccept?.(null);
        this.out.get(m.id)?.resolveDone?.();
        if (link.sending === m.id) link.sending = undefined;
        if (link.receiving === m.id) link.receiving = undefined;
        link.wake();
        this.pump(link);
        return;
      }
      case 'place': {
        const d = this.devices.get(link.code);
        if (!d?.paired) return;
        d.place = placeOf(m);
        this.emit();
        return;
      }
      case 'away': {
        const d = this.devices.get(link.code);
        if (d) d.awayAt = m.on ? Date.now() : undefined;
        this.saveSoon(false);
        return;
      }
      case 'leave': {
        // Closed for real: not in the background, and no need to wait until the connection times out.
        const d = this.devices.get(link.code);
        if (d) d.awayAt = undefined;
        link.conn.close();
        return;
      }
      case 'bye': {
        const d = this.devices.get(link.code);
        if (!d) return;
        // It said no to the request, or removed this device: forget it here too, so it is not asked again each time.
        d.declined = d.paired && !d.pairedBack;
        d.place = undefined;
        d.paired = false;
        d.pairedBack = false;
        d.alias = undefined;
        if (!d.online) this.devices.delete(link.code);
        this.saveSoon(false);
        this.emit();
        return;
      }
    }
  }

  private async onHello(link: Link, m: Extract<Msg, { t: 'hello' }>) {
    link.modern = isDeviceId(m.id);
    // A hello written before the key from here arrived still says no: once sent, it is known.
    link.knows = link.knows || !!m.knows;
    // Recognise it first: a saved device under a new code must not show up as a stranger asking to connect.
    if (link.modern) await this.recognise(link, m.id as string, m.proof);
    if (this.links.get(link.code) !== link) return;
    this.checkFollow(link.code);
    let d = this.devices.get(link.code);
    const asked = !!d?.pairedBack;
    if (!d) {
      d = { code: link.code, name: '', platform: '', paired: false, pairedBack: false, online: true };
      this.devices.set(link.code, d);
    }
    // First time this device shows its id (and no other entry claims it): remember it.
    if (link.modern && !d.id && ![...this.devices.values()].some((e) => e.id === m.id)) d.id = m.id;
    d.name = String(m.name || 'Device').slice(0, 60);
    d.platform = String(m.platform || '').slice(0, 60);
    d.pairedBack = !!m.paired;
    d.awayAt = undefined;
    if (d.paired && d.pairedBack) {
      d.met = true;
      d.askedAt = undefined;
    }
    d.online = true;
    d.lastSeen = Date.now();
    // Nobody is connected without a yes on this device, however the other one got the code.
    if (!d.paired && d.pairedBack && !asked) this.host.event({ type: 'pair', device: { ...d } });
    link.site = m.site;
    this.tellPlace(link);
    if (d.paired) {
      this.learnSite(m.site);
      this.saveSoon(false);
    }
    this.offerKey(link);
    this.emit();
  }

  private onOffer(link: Link, m: Extract<Msg, { t: 'offer' }>) {
    const existing = this.transfers.get(m.id);
    if (existing && existing.direction === 'in') {
      if (existing.status === 'paused' || existing.status === 'active') {
        // Resume after a dropped connection: continue from what is safely on disk.
        const st = this.incoming.get(m.id);
        if (!st) return void this.send(link, { t: 'fail', id: m.id, reason: 'Cannot resume' });
        void (st.chain = st.chain.then(async () => {
          if (st.sink) {
            await st.sink.close().catch(() => undefined);
          }
          // st.index is the file in progress (or the next one once a file is saved); st.sink holds its bytes.
          const offset = st.sink ? st.sink.written : 0;
          const f = existing.files[st.index];
          if (f) f.done = offset;
          this.recount(existing);
          st.lastAck = existing.done;
          st.sink = null;
          st.failed = false;
          existing.status = 'active';
          existing.error = undefined;
          this.send(link, { t: 'accept', id: m.id, index: st.index, offset });
          this.emit();
        }));
        return;
      }
      if (existing.status === 'requested') return; // still waiting for the user
      return void this.send(link, { t: 'decline', id: m.id });
    }
    const files: TransferFile[] = (Array.isArray(m.files) ? m.files : []).slice(0, 100000).map((f: WireFile) => ({
      name: safeSegment(String(f.name ?? 'file')),
      dir: safePath(String(f.dir ?? '')).join('/'),
      size: Math.max(0, Number(f.size) || 0),
      mime: String(f.mime ?? '').slice(0, 120),
      done: 0,
    }));
    const t: Transfer = {
      id: m.id,
      direction: 'in',
      kind: 'files',
      peer: link.code,
      peerName: this.nameOf(link.code),
      files,
      total: files.reduce((a, f) => a + f.size, 0),
      done: 0,
      status: 'requested',
      createdAt: Date.now(),
      speed: 0,
    };
    this.transfers.set(t.id, t);
    const d = this.devices.get(link.code);
    if (d?.paired && this.settings.autoAccept) this.respond(t.id, true);
    else this.host.event({ type: 'request', transfer: { ...t } });
    this.emit();
  }

  private onText(link: Link, m: Extract<Msg, { t: 'text' }>) {
    if (this.transfers.has(m.id)) return void this.send(link, { t: 'got', id: m.id });
    const t: Transfer = {
      id: m.id,
      direction: 'in',
      kind: 'text',
      peer: link.code,
      peerName: this.nameOf(link.code),
      files: [],
      text: String(m.text ?? '').slice(0, MAX_TEXT),
      total: 0,
      done: 0,
      status: 'requested',
      createdAt: Date.now(),
      speed: 0,
    };
    this.transfers.set(t.id, t);
    if (this.devices.get(link.code)?.paired) {
      this.finish(t, 'done');
      this.send(link, { t: 'got', id: t.id });
      this.host.event({ type: 'received', transfer: { ...t } });
    } else {
      this.host.event({ type: 'request', transfer: { ...t } });
    }
    this.emit();
  }

  private onFileStart(link: Link, id: string, index: number, offset: number) {
    const t = this.transfers.get(id);
    const st = this.incoming.get(id);
    if (!t || !st || t.direction !== 'in' || isFinished(t)) return void this.send(link, { t: 'cancel', id });
    const f = t.files[index];
    if (!f) return void this.send(link, { t: 'fail', id, reason: 'Bad file index' });
    link.receiving = id;
    st.index = index;
    st.chain = st.chain.then(async () => {
      if (st.failed) return;
      if (st.sink) await st.sink.close().catch(() => undefined);
      st.sink = await openSink(this.key(t, index), f.name, f.mime, offset);
      f.done = st.sink.written;
      this.recount(t);
    }).catch((e) => this.failIncoming(link, t, st, e));
  }

  private onBytes(link: Link, buf: ArrayBuffer) {
    const id = link.receiving;
    const t = id ? this.transfers.get(id) : undefined;
    const st = id ? this.incoming.get(id) : undefined;
    if (!t || !st || st.failed) return;
    st.chain = st.chain.then(async () => {
      if (st.failed || !st.sink) return;
      await st.sink.write(buf);
      const f = t.files[st.index];
      if (f) f.done = st.sink.written;
      t.done += buf.byteLength;
      if (t.done - st.lastAck >= ACK_EVERY) {
        st.lastAck = t.done;
        this.send(link, { t: 'ack', id: t.id, bytes: t.done });
      }
      this.emit();
    }).catch((e) => this.failIncoming(link, t, st, e));
  }

  private onFileEnd(link: Link, id: string, index: number) {
    const t = this.transfers.get(id);
    const st = this.incoming.get(id);
    if (!t || !st) return;
    st.chain = st.chain.then(async () => {
      if (st.failed || !st.sink) return;
      const f = t.files[index] as TransferFile;
      const file = await st.sink.close();
      st.sink = null;
      if (file.size !== f.size) throw new Error(`${f.name}: received ${file.size} of ${f.size} bytes`);
      f.done = f.size;
      st.index = index + 1;
      const path = [...safePath(this.settings.folder || ''), ...safePath(f.dir), f.name];
      f.saved = await this.host.saveFile(t, index, file, path, this.key(t, index));
      this.recount(t);
      st.lastAck = t.done;
      this.send(link, { t: 'ack', id: t.id, bytes: t.done });
      if (index === t.files.length - 1) {
        this.finish(t, 'done');
        this.incoming.delete(t.id);
        if (link.receiving === t.id) link.receiving = undefined;
        this.send(link, { t: 'done', id: t.id });
        this.host.event({ type: 'received', transfer: { ...t } });
      }
      this.emit();
    }).catch((e) => this.failIncoming(link, t, st, e));
  }

  private failIncoming(link: Link, t: Transfer, st: Incoming, e: unknown) {
    if (st.failed) return;
    st.failed = true;
    const quota = e instanceof DOMException && e.name === 'QuotaExceededError';
    const reason = quota ? 'Not enough disk space on the receiving device' : `Could not save: ${e instanceof Error ? e.message : String(e)}`;
    this.send(link, { t: 'fail', id: t.id, reason });
    this.finish(t, 'failed', reason);
    this.dropIncoming(t.id, true);
    this.host.event({ type: 'failed', transfer: { ...t } });
  }

  private dropIncoming(id: string, removeFiles: boolean) {
    const st = this.incoming.get(id);
    const t = this.transfers.get(id);
    if (!st) return;
    this.incoming.delete(id);
    st.failed = true;
    void st.chain.finally(async () => {
      await st.sink?.abort().catch(() => undefined);
      if (removeFiles && t) for (let i = 0; i < t.files.length; i++) if (!t.files[i]?.saved) await removeStored(this.key(t, i));
    });
  }

  private onLinkLost(link: Link) {
    for (const t of this.transfers.values()) {
      if (t.peer !== link.code || isFinished(t)) continue;
      if (t.status === 'active' || t.status === 'offered') {
        t.status = 'paused';
        t.error = 'Connection lost. It continues when the device is back.';
        t.speed = 0;
        const st = this.incoming.get(t.id);
        if (st) st.chain = st.chain.then(async () => {
          // Commit what arrived so a resume continues from there.
          if (st.sink) {
            const s = st.sink;
            await s.close().catch(() => undefined);
          }
        });
        const o = this.out.get(t.id);
        o?.resolveAccept?.(null);
      }
    }
    link.sending = undefined;
    link.receiving = undefined;
    this.emit();
  }

  // ---------- sending ----------

  sendFiles(code: string, items: OutItem[]): string {
    const c = normalizeCode(code);
    if (!c) throw new Error('Unknown device');
    if (!items.length) throw new Error('No files');
    const files: TransferFile[] = items.map((it) => ({ name: it.file.name || 'file', dir: it.dir, size: it.file.size, mime: it.file.type, done: 0 }));
    const t: Transfer = {
      id: uid(),
      direction: 'out',
      kind: 'files',
      peer: c,
      peerName: this.nameOf(c),
      files,
      total: files.reduce((a, f) => a + f.size, 0),
      done: 0,
      status: 'queued',
      createdAt: Date.now(),
      speed: 0,
    };
    this.transfers.set(t.id, t);
    this.out.set(t.id, { items, acked: 0 });
    this.kick(c);
    this.emit();
    return t.id;
  }

  sendText(code: string, text: string): string {
    const c = normalizeCode(code);
    if (!c) throw new Error('Unknown device');
    const body = text.slice(0, MAX_TEXT);
    if (!body.trim()) throw new Error('Nothing to send');
    const t: Transfer = { id: uid(), direction: 'out', kind: 'text', peer: c, peerName: this.nameOf(c), files: [], text: body, total: 0, done: 0, status: 'queued', createdAt: Date.now(), speed: 0 };
    this.transfers.set(t.id, t);
    this.out.set(t.id, { items: [], acked: 0 });
    this.kick(c);
    this.emit();
    return t.id;
  }

  /** Context menu: an image, video or file URL. Sent as a file when it can be fetched, otherwise as a link. */
  async sendUrl(code: string, url: string, name?: string): Promise<string> {
    try {
      if (!/^(https?|data|blob):/i.test(url)) throw new Error('not fetchable');
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      let fname = name || decodeURIComponent(new URL(url, 'https://x').pathname.split('/').pop() || '') || 'file';
      if (!/\.[a-z0-9]{2,5}$/i.test(fname)) {
        const ext = (blob.type.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '').slice(0, 5);
        fname = `${fname}.${ext}`;
      }
      return this.sendFiles(code, [{ file: new File([blob], safeSegment(fname), { type: blob.type }), dir: '' }]);
    } catch {
      return this.sendText(code, url);
    }
  }

  private kick(code: string) {
    const link = this.linkFor(code);
    if (link) this.pump(link);
    else this.dial(code);
  }

  /** Starts the next waiting outgoing transfer on this link (one at a time per device). */
  private pump(link: Link) {
    if (!link.open || link.sending) return;
    const next = [...this.transfers.values()]
      .filter((t) => t.direction === 'out' && t.peer === link.code && (t.status === 'queued' || t.status === 'paused') && this.out.has(t.id))
      .sort((a, b) => a.createdAt - b.createdAt)[0];
    if (!next) return;
    link.sending = next.id;
    void this.runOut(link, next).catch((e) => {
      if (!isFinished(next) && next.status !== 'paused') {
        this.finish(next, 'failed', e instanceof Error ? e.message : String(e));
        this.send(link, { t: 'cancel', id: next.id, reason: 'Sender error' });
        this.host.event({ type: 'failed', transfer: { ...next } });
      }
    }).finally(() => {
      if (link.sending === next.id) link.sending = undefined;
      if (link.open) setTimeout(() => this.pump(link), 0);
    });
  }

  private async runOut(link: Link, t: Transfer) {
    const o = this.out.get(t.id) as Outgoing;
    t.peerName = this.nameOf(t.peer);
    if (t.kind === 'text') {
      t.status = 'offered';
      this.emit();
      const done = new Promise<void>((r) => (o.resolveDone = r));
      this.send(link, { t: 'text', id: t.id, text: t.text ?? '' });
      await done;
      return;
    }
    let mine: Outgoing['resolveAccept'];
    const accepted = new Promise<{ index: number; offset: number } | null>((r) => (o.resolveAccept = mine = r));
    t.status = 'offered';
    t.error = undefined;
    this.emit();
    this.send(link, {
      t: 'offer',
      id: t.id,
      total: t.total,
      files: t.files.map((f) => ({ name: f.name, dir: f.dir, size: f.size, mime: f.mime })),
    });
    const start = await accepted;
    // The connection may have been replaced meanwhile, and the same files offered again on the new one.
    if (o.resolveAccept === mine) o.resolveAccept = undefined;
    if (!start || isFinished(t) || !link.open) return;
    t.status = 'active';
    t.error = undefined;
    const before = t.files.slice(0, start.index).reduce((a, f) => a + f.size, 0);
    o.acked = before + start.offset;
    t.done = o.acked;
    this.speedSamples.delete(t.id);
    this.emit();
    const done = new Promise<void>((r) => (o.resolveDone = r));
    const frame = frameSize(link.conn.peerConnection?.sctp?.maxMessageSize);
    let sent = o.acked;
    const alive = () => link.open && t.status === 'active' && this.links.get(link.code) === link;
    const waitRoom = async () => {
      while (alive()) {
        const dc = link.conn.dataChannel;
        if (sent - o.acked < WINDOW && (!dc || dc.bufferedAmount < MAX_BUFFERED)) return;
        await new Promise<void>((r) => {
          const timer = setTimeout(r, 200);
          link.wake = () => {
            clearTimeout(timer);
            r();
          };
        });
      }
    };

    for (let i = start.index; i < t.files.length; i++) {
      const file = o.items[i]?.file;
      const f = t.files[i] as TransferFile;
      if (!file) throw new Error('File no longer available');
      let off = i === start.index ? Math.min(start.offset, file.size) : 0;
      if (!this.send(link, { t: 'fs', id: t.id, index: i, offset: off })) return;
      while (off < file.size) {
        if (!alive()) return;
        let block: ArrayBuffer;
        try {
          block = await file.slice(off, Math.min(off + READ_BLOCK, file.size)).arrayBuffer();
        } catch {
          throw new Error(`Cannot read ${f.name} (was it moved or deleted?)`);
        }
        for (let p = 0; p < block.byteLength; p += frame) {
          await waitRoom();
          if (!alive()) return;
          const chunk = block.slice(p, Math.min(p + frame, block.byteLength));
          try {
            link.conn.send(chunk);
          } catch {
            return;
          }
          sent += chunk.byteLength;
        }
        off += block.byteLength;
        f.done = off;
      }
      this.send(link, { t: 'fe', id: t.id, index: i });
    }
    // Wait for the receiver to confirm everything is on disk.
    await Promise.race([done, new Promise<void>((r) => {
      const check = setInterval(() => {
        if (!alive() || isFinished(t)) {
          clearInterval(check);
          r();
        }
      }, 500);
    })]);
  }

  // ---------- commands ----------

  respond(id: string, accept: boolean, pair = false) {
    const t = this.transfers.get(id);
    if (!t || t.direction !== 'in' || t.status !== 'requested') return;
    const link = this.linkFor(t.peer);
    if (pair) this.addDevice(t.peer);
    if (!accept) {
      if (link) this.send(link, { t: 'decline', id });
      this.finish(t, 'declined');
      return;
    }
    if (!link) {
      this.finish(t, 'failed', 'The sender went offline');
      return;
    }
    if (t.kind === 'text') {
      this.finish(t, 'done');
      this.send(link, { t: 'got', id });
      this.host.event({ type: 'received', transfer: { ...t } });
      return;
    }
    if (t.files.length === 0) {
      this.finish(t, 'done');
      this.send(link, { t: 'done', id });
      return;
    }
    t.status = 'active';
    this.incoming.set(id, { index: 0, sink: null, chain: Promise.resolve(), lastAck: 0, failed: false });
    this.send(link, { t: 'accept', id, index: 0, offset: 0 });
    this.emit();
  }

  cancel(id: string) {
    const t = this.transfers.get(id);
    if (!t || isFinished(t)) return;
    const link = this.linkFor(t.peer);
    if (link) this.send(link, { t: 'cancel', id });
    this.finish(t, 'cancelled');
    if (t.direction === 'in') this.dropIncoming(id, true);
    const o = this.out.get(id);
    o?.resolveAccept?.(null);
    o?.resolveDone?.();
    if (link) {
      if (link.sending === id) link.sending = undefined;
      if (link.receiving === id) link.receiving = undefined;
      link.wake();
      this.pump(link);
    }
  }

  retry(id: string) {
    const t = this.transfers.get(id);
    const o = this.out.get(id);
    if (!t || t.direction !== 'out' || !o || !isFinished(t) || t.status === 'done') return;
    const copy: Transfer = { ...t, id: uid(), files: t.files.map((f) => ({ ...f, done: 0 })), done: 0, status: 'queued', error: undefined, createdAt: Date.now(), finishedAt: undefined, speed: 0 };
    this.transfers.delete(id);
    this.out.delete(id);
    this.transfers.set(copy.id, copy);
    this.out.set(copy.id, { items: o.items, acked: 0 });
    this.kick(copy.peer);
    this.emit();
  }

  canRetry(id: string) {
    return this.out.has(id);
  }

  removeTransfer(id: string) {
    const t = this.transfers.get(id);
    if (!t) return;
    if (!isFinished(t)) this.cancel(id);
    this.transfers.delete(id);
    this.out.delete(id);
    this.host.forget(t);
    this.saveSoon();
    this.emit();
  }

  clearHistory() {
    for (const t of [...this.transfers.values()]) if (isFinished(t)) this.removeTransfer(t.id);
  }

  private probed(code: string, found: boolean) {
    const done = this.probes.get(code);
    if (!done) return;
    this.probes.delete(code);
    done(found);
  }

  /**
   * Adds a device by a code someone typed or scanned, but only once a device with that code answers: a mistyped or
   * made-up code is refused instead of being saved and dialled forever. Throws a message to show when it fails.
   */
  async reach(code: string, name?: string, wait = 15000): Promise<Device> {
    const c = normalizeCode(code);
    if (!c) throw new Error('That is not a DropKiwi code. A code has 8 letters and numbers, like K7QM-2XPA.');
    if (c === this.me.code) throw new Error('That is this device’s own code. Use the one on the other device.');
    const had = this.devices.get(c);
    if (had?.paired) throw new Error(`${had.alias || had.name} is already added.`);
    if (!this.links.get(c)?.open) {
      if (this.me.status !== 'online') throw new Error('DropKiwi is not connected yet. Try again in a moment.');
      const found = await new Promise<boolean>((resolve) => {
        const before = this.probes.get(c);
        const timer = setTimeout(() => {
          if (this.probes.get(c) === finish) this.probes.delete(c);
          resolve(false);
        }, wait);
        const finish = (ok: boolean) => {
          clearTimeout(timer);
          before?.(ok);
          resolve(ok);
        };
        this.probes.set(c, finish);
        this.misses.delete(c);
        this.dial(c);
      });
      if (!found) {
        if (!this.devices.get(c)?.paired) this.dropDial(c);
        throw new Error(`No device with the code ${formatCode(c)} answered. Check the code, and that DropKiwi is open on the other device.`);
      }
    }
    const now = this.devices.get(c);
    if (now?.paired) return { ...now };
    return this.addDevice(c, name);
  }

  addDevice(code: string, name?: string): Device {
    const c = normalizeCode(code);
    if (!c) throw new Error('That code is not valid. It has 8 letters and numbers, like K7QM-2XPA.');
    if (c === this.me.code) throw new Error('That is this device’s own code.');
    let d = this.devices.get(c);
    if (!d) {
      d = { code: c, name: name?.trim() || friendlyName(c), platform: '', paired: true, pairedBack: false, online: false };
      this.devices.set(c, d);
    }
    d.paired = true;
    d.declined = undefined;
    if (d.pairedBack) d.met = true;
    else if (!d.met) d.askedAt = Date.now();
    const link = this.linkFor(c);
    if (link) {
      this.hello(link);
      this.tellPlace(link);
      this.learnSite(link.site);
    }
    else this.dial(c);
    this.saveSoon(false);
    this.emit();
    return { ...d };
  }

  removeDevice(code: string) {
    const d = this.devices.get(code);
    if (!d) return;
    const link = this.linkFor(code);
    if (link) this.send(link, { t: 'bye' });
    d.paired = false;
    d.pairedBack = false;
    d.declined = undefined;
    d.alias = undefined;
    if (!d.online) this.devices.delete(code);
    this.saveSoon(false);
    this.emit();
  }

  renameDevice(code: string, name: string) {
    const d = this.devices.get(code);
    if (!d) return;
    d.alias = name.trim().slice(0, 60) || undefined;
    this.saveSoon(false);
    this.emit();
  }

  /**
   * The nearby service shows a saved device's id under another code (Device.movedTo), and you said to use it.
   * A device that holds a key from it is only moved once the new code proves it (its hello); until then what you
   * send waits for the saved device. Without a key, your word is all there is: the entry moves now.
   */
  followDevice(code: string): string {
    const d = this.devices.get(code);
    const to = d && this.movedTo(d);
    if (!d || !to) return code;
    if (!d.vk) {
      this.moved(d, to);
      this.dial(to);
      return to;
    }
    this.follow.set(to, code);
    this.misses.delete(to);
    this.dial(to);
    return code;
  }

  /** A code dialled by followDevice said hello: tell if it did not prove to be the device it was taken for. */
  private checkFollow(code: string) {
    const old = this.follow.get(code);
    if (!old) return;
    this.follow.delete(code);
    const d = this.devices.get(old);
    if (d) this.host.event({ type: 'notSame', device: { ...d }, code });
  }

  /** The code of a saved, offline device's id in the nearby list, when that is a different code. */
  private movedTo(d: Device): string | undefined {
    if (!d.paired || d.online || !d.id) return undefined;
    const n = this.nearby.find((x) => x.id === d.id && x.code !== d.code);
    return n && !this.devices.get(n.code)?.paired ? n.code : undefined;
  }

  /**
   * The code is in use on another device for good: both run with the same stored identity (a copied browser
   * profile). This one starts over with a new code and id, so neither is mistaken for the other; saved devices see
   * it as a new device that asks to connect.
   */
  private async renew() {
    this.leaveNearby();
    const code = newCode();
    this.id = newDeviceId();
    await this.host.save(ID, this.id);
    await this.host.save(CODE, code);
    for (const d of this.devices.values()) d.pk = undefined;
    this.me = { ...this.me, code, name: '' };
    this.me = { ...this.me, name: this.deviceName() };
    this.idTaken = 0;
    this.idTakenSince = 0;
    this.misses.clear();
    this.saveSoon(false);
    this.host.event({ type: 'renewed', code });
    this.connectPeer();
  }

  /** Where this device is now. Connected devices hear it; null takes it back. */
  setPlace(place: Place | null) {
    const next = this.settings.location ? placeOf(place) : undefined;
    if (next?.lat === this.me.place?.lat && next?.lon === this.me.place?.lon) return;
    this.me = { ...this.me, place: next };
    for (const l of this.links.values()) this.tellPlace(l, true);
    this.emit();
  }

  /** Only to a device that both sides have accepted. */
  private tellPlace(link: Link, always = false) {
    const d = this.devices.get(link.code);
    if (d?.paired && d.pairedBack && (this.me.place || always)) this.send(link, { t: 'place', ...this.me.place });
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    const prev = this.settings;
    this.settings = { ...prev, ...patch };
    if (prev.location && !this.settings.location) this.setPlace(null);
    await this.host.save(SETTINGS, this.settings);
    this.me = { ...this.me, name: this.deviceName() };
    if (prev.discoverable && !this.settings.discoverable) this.leaveNearby();
    if (prev.discoverable !== this.settings.discoverable || prev.discoveryUrl !== this.settings.discoveryUrl || prev.webUrl !== this.settings.webUrl) void this.checkNearby();
    const net = (['signalHost', 'signalPort', 'signalPath', 'signalSecure', 'signalKey', 'iceServers'] as const).some((k) => prev[k] !== this.settings[k]);
    if (net) this.connectPeer();
    else if (prev.deviceName !== this.settings.deviceName) {
      for (const l of this.links.values()) this.hello(l);
    }
    this.emit();
    return this.settings;
  }

  /**
   * A new code. The device id and keys stay, so saved devices that hold a key from this one follow by themselves
   * when it calls them (they check its proof); others must add the new code.
   */
  async newCode(): Promise<string> {
    this.leaveNearby();
    const code = newCode();
    await this.host.save(CODE, code);
    this.me = { ...this.me, code, name: '' };
    this.me = { ...this.me, name: this.deviceName() };
    this.misses.clear();
    this.connectPeer();
    return code;
  }

  /** Every file of a received transfer (the UI state only lists the first ones of a big folder). */
  saveAll(id: string) {
    const t = this.transfers.get(id);
    t?.files.forEach((_, i) => this.host.openFile(t, i, false));
  }

  openFile(id: string, index: number, show: boolean) {
    const t = this.transfers.get(id);
    if (t) this.host.openFile(t, index, show);
  }

  // ---------- state ----------

  private nameOf(code: string) {
    const d = this.devices.get(code);
    return d?.alias || d?.name || code;
  }

  private key(t: Transfer, index: number) {
    return `${t.id}-${index}`;
  }

  private recount(t: Transfer) {
    t.done = t.files.reduce((a, f) => a + f.done, 0);
  }

  private finish(t: Transfer, status: Transfer['status'], error?: string) {
    t.status = status;
    t.error = error;
    t.speed = 0;
    t.finishedAt = Date.now();
    this.speedSamples.delete(t.id);
    // Keep outgoing file handles only while a retry could still use them.
    if (status === 'done' || status === 'declined') this.out.delete(t.id);
    this.prune();
    this.saveSoon();
    this.emit();
  }

  /**
   * Only the newest MAX_HISTORY transfers are kept: older ones would never come back after a reload anyway, but
   * would stay in memory, be copied into every state update, and keep their received files in storage for good.
   */
  private prune() {
    if (this.transfers.size <= MAX_HISTORY + 20) return;
    const old = [...this.transfers.values()].filter(isFinished).sort((a, b) => a.createdAt - b.createdAt);
    for (const x of old.slice(0, this.transfers.size - MAX_HISTORY)) {
      this.transfers.delete(x.id);
      this.out.delete(x.id);
      this.host.forget(x);
    }
  }

  private tick() {
    const now = Date.now();
    // The computer was asleep: the server has given up on this device, without the browser noticing.
    if (now - this.lastTick > 90_000 && this.peer?.open) this.peer.disconnect();
    this.lastTick = now;
    let changed = false;
    for (const t of this.transfers.values()) {
      if (t.status !== 'active') continue;
      const prev = this.speedSamples.get(t.id);
      this.speedSamples.set(t.id, { at: now, done: t.done });
      if (prev) {
        const inst = ((t.done - prev.done) * 1000) / Math.max(1, now - prev.at);
        t.speed = t.speed ? t.speed * 0.6 + inst * 0.4 : inst;
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  getState(): EngineState {
    // A folder can hold thousands of files: the UI gets the first ones and a count.
    const transfers = [...this.transfers.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((t) => ({ ...t, files: t.files.slice(0, STATE_FILES).map((f) => ({ ...f })), fileCount: t.files.length }));
    const devices = [...this.devices.values()].map((d) => ({ ...d, vk: undefined, pk: undefined, movedTo: this.movedTo(d) })).sort((a, b) => Number(b.paired) - Number(a.paired) || Number(b.online) - Number(a.online) || (a.alias || a.name).localeCompare(b.alias || b.name));
    // Nearby devices already in the list are shown there, not twice.
    // So is a saved device that shows up under a new code (Device.movedTo).
    const moved = new Set(devices.map((d) => d.movedTo).filter(Boolean));
    const nearby = this.nearby.filter((n) => !this.devices.get(n.code)?.paired && !moved.has(n.code));
    return { me: { ...this.me }, devices, nearby, transfers, settings: { ...this.settings }, version: __VERSION__, host: this.host.kind };
  }

  onState(fn: (s: EngineState) => void): () => void {
    this.listeners.add(fn);
    // Before start() the code is not loaded yet; the first emit after start delivers the state.
    if (this.me.code) fn(this.getState());
    return () => this.listeners.delete(fn);
  }

  private emit() {
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      const s = this.getState();
      for (const fn of this.listeners) fn(s);
      const pending = s.transfers.filter((t) => t.status === 'requested').length;
      const active = s.transfers.filter((t) => t.status === 'active' || t.status === 'offered').length;
      const badge = pending ? String(pending) : active ? '↕' : '';
      if (badge !== this.lastBadge) {
        this.lastBadge = badge;
        this.host.event({ type: 'badge', text: badge });
      }
    }, 120);
  }

  /** `history`: false when only devices changed. The history can be large (every file of every folder sent). */
  private saveSoon(history = true) {
    if (history) this.historyDirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.persist();
    }, 400);
  }

  private async persist() {
    const devices = [...this.devices.values()].filter((d) => d.paired).map(({ code, name, alias, platform, lastSeen, met, id, vk, pk }) => ({ code, name, alias, platform, lastSeen, met, id, vk, pk }));
    if (this.historyDirty) {
      this.historyDirty = false;
      await this.saveHistory(false);
    }
    try {
      await this.host.save(DEVICES, devices);
    } catch {
      // The storage is full (localStorage holds about 5 MB): the history makes room for the saved devices.
      await this.saveHistory(true);
      await this.host.save(DEVICES, devices).catch(() => undefined);
    }
  }

  /** Saves the newest history that fits: a full storage loses the oldest entries, not every later save. */
  private async saveHistory(shrink: boolean) {
    let list = [...this.transfers.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_HISTORY).map((t) => ({ ...t, speed: 0 }));
    if (shrink) list = list.slice(0, Math.floor(list.length / 2));
    for (;;) {
      try {
        await this.host.save(HISTORY, list);
        return;
      } catch {
        if (!list.length) return;
        list = list.slice(0, Math.floor(list.length / 2));
      }
    }
  }

  // ---------- one device in two places (src/core/twin.ts) ----------

  /** Transfers moving now (they stop if this engine stops). */
  busy(): number {
    let n = 0;
    for (const t of this.transfers.values()) if (t.status === 'active' || t.status === 'offered') n++;
    return n;
  }

  /** Resolves once no transfer is moving. */
  whenIdle(): Promise<void> {
    return new Promise((resolve) => {
      const check = () => (this.busy() ? setTimeout(check, 500) : resolve());
      check();
    });
  }

  get running() {
    return this.started && !this.stopped;
  }

  snapshot(): Snapshot {
    return {
      code: this.me.code,
      id: this.id,
      devices: [...this.devices.values()].filter((d) => d.paired).map(({ code, name, alias, platform, lastSeen, met, id, vk, pk }) => ({ code, name, alias, platform, lastSeen, met, id, vk, pk, paired: true, pairedBack: false, online: false })),
      history: [...this.transfers.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_HISTORY).map((t) => ({ ...t, speed: 0 })),
      settings: { ...this.settings },
    };
  }

  /**
   * Takes over what the other place had (only while stopped; resume() connects with it). Settings named in `local`
   * keep their value here: they only make sense in this place.
   */
  async adopt(s: Snapshot, local: (keyof Settings)[] = []) {
    if (this.running) throw new Error('Stop first');
    const settings = { ...DEFAULT_SETTINGS, ...s.settings };
    for (const k of local) (settings as unknown as Record<string, unknown>)[k] = this.settings[k];
    this.settings = settings;
    this.id = s.id;
    this.me = { ...this.me, code: s.code, name: '' };
    this.me = { ...this.me, name: this.deviceName() };
    this.devices.clear();
    for (const d of s.devices) this.devices.set(d.code, { ...d, paired: true, online: false, pairedBack: false });
    // Files stored here stay while the shared history still lists them.
    const kept = new Set(s.history.map((t) => t.id));
    for (const t of this.transfers.values()) if (!kept.has(t.id)) this.host.forget(t);
    this.transfers.clear();
    this.out.clear();
    this.incoming.clear();
    for (const t of s.history) this.transfers.set(t.id, isFinished(t) ? t : { ...t, status: 'failed', error: 'Stopped when DropKiwi moved to the other place', speed: 0 });
    this.misses.clear();
    this.nearby = [];
    await this.host.save(CODE, s.code);
    await this.host.save(ID, s.id);
    await this.host.save(SETTINGS, this.settings);
    this.historyDirty = true;
    await this.persist();
    this.emit();
  }

  /**
   * Two places that were separate devices become one (the first time the website meets the extension). The one
   * with more saved devices keeps its code and id; both lists and histories are joined. Saved devices of the other
   * follow the kept code by themselves if they hold a key from it (Engine.recognise matches on keys, not only ids).
   */
  static merge(a: Snapshot, b: Snapshot): Snapshot {
    const [win, lose] = b.devices.length > a.devices.length ? [b, a] : [a, b];
    const devices = new Map<string, Device>();
    for (const d of [...lose.devices, ...win.devices]) {
      if (d.code === win.code || d.code === lose.code) continue;
      const had = devices.get(d.code);
      devices.set(d.code, had ? { ...had, ...d, alias: d.alias ?? had.alias, id: d.id ?? had.id, vk: d.vk ?? had.vk, pk: d.pk ?? had.pk } : d);
    }
    const history = new Map<string, Transfer>();
    for (const t of [...lose.history, ...win.history]) history.set(t.id, t);
    return {
      code: win.code,
      id: win.id,
      devices: [...devices.values()],
      history: [...history.values()].sort((x, y) => y.createdAt - x.createdAt).slice(0, MAX_HISTORY),
      settings: { ...lose.settings, ...win.settings, deviceName: win.settings.deviceName || lose.settings.deviceName },
    };
  }

  /** Text pasted into the send box: a link stays a link. */
  static describe(text: string) {
    return isUrl(text) ? 'link' : 'text';
  }
}
