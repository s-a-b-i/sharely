import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'codes.dart';
import 'identity.dart';
import 'models.dart';
import 'ports.dart';
import 'protocol.dart';
import 'safe.dart';

/// Something the screens should tell the user about.
class EngineEvent {
  const EngineEvent(this.type, {this.transfer, this.device, this.code});

  /// request: files or a text wait for a yes; received / sent: a transfer ended well; asks: a device wants to connect;
  /// moved: a saved device proved it has a new code ([code] is the old one); notSame: [code], dialled for [device],
  /// did not prove it is that device; renewed: this device's code was in use elsewhere for good, [code] is the new one.
  final String type;
  final Transfer? transfer;
  final Device? device;
  final String? code;
}

typedef NearbyCall = Future<Map<String, dynamic>?> Function(String url, Map<String, Object?> body);

class _Link {
  _Link(this.code, this.pipe, this.initiator);
  final String code;
  final Pipe pipe;
  final String initiator;
  bool open = false;
  int openedAt = 0;
  void Function() wake = () {};
  String? sending;
  String? receiving;
  String? site;

  /// Its hello carried a device id: it takes part in keys and proofs (identity.dart).
  bool modern = false;

  /// It holds a key from this device already.
  bool knows = false;
}

class _Out {
  _Out(this.items);
  final List<OutItem> items;
  int acked = 0;
  Completer<(int, int)?>? accept;
  Completer<void>? done;
}

class _In {
  int index = 0;
  FileSink? sink;
  Future<void> chain = Future.value();
  int lastAck = 0;
  bool failed = false;
}

/// The DropKiwi engine: the same rules as `src/core/engine.ts`, so the app, the website and the extension talk to
/// each other. Network, storage and files come in through small interfaces, which keeps this testable without a phone.
class Engine {
  Engine({required this.network, required this.store, required this.files, required this.platform, this.nearbyCall, this.now = _clock});

  final Network network;
  final KeyValue store;
  final FileStore files;

  /// For example "DropKiwi app on Android".
  final String platform;
  final NearbyCall? nearbyCall;

  /// Told which files are no longer needed: every device they went to has them, or they left the list.
  void Function(List<OutItem> items)? released;
  final int Function() now;
  static int _clock() => DateTime.now().millisecondsSinceEpoch;

  Me me = const Me();
  Settings settings = Settings();
  Stats stats = Stats();
  final Map<String, Device> devices = {};
  final Map<String, Transfer> transfers = {};
  List<NearbyDevice> nearby = const [];

  /// From the nearby service ([_webNearby]) and heard on this Wi-Fi or hotspot ([_lanNearby], hidden ones included).
  List<NearbyDevice> _webNearby = const [], _lanNearby = const [];

  /// When this device last tried to move an internet link to the local link, per code.
  final _upgraded = <String, int>{};

  final _links = <String, _Link>{};
  final _dialing = <String, (Pipe, int)>{};

  /// Codes being checked before they are saved: true once a connection to that device opens.
  final _probes = <String, Completer<bool>>{};
  final _out = <String, _Out>{};
  final _in = <String, _In>{};
  final _speed = <String, (int, int)>{};
  final _subs = <StreamSubscription<Object?>>[];
  final _changes = StreamController<void>.broadcast();
  final _events = StreamController<EngineEvent>.broadcast();
  Timer? _emitTimer, _saveTimer, _nearbyTimer, _tickTimer, _dialTimer;
  final _redials = <String, Timer>{};

  /// Starting and stopping the network happens one after the other, in the order it was asked for.
  Future<void> _turn = Future.value();
  Future<void> _inTurn(Future<void> Function() work) {
    final mine = _turn.then((_) => work());
    // One that fails must not stop the ones after it.
    _turn = mine.then((_) {}, onError: (Object _) {});
    return mine;
  }

  bool _netUp = false;
  bool _stopped = false;
  bool _nearbyBusy = false;
  int _nearbyRound = 0;
  bool _historyDirty = false;

  /// How many transfers are kept (in memory and on disk).
  static const maxHistory = 200;

  /// How long the server may refuse this device's code before it counts as taken for good: a connection of this same
  /// device that the server has not noticed is gone holds it for at most 60 s. Past that another device runs with the
  /// same stored identity (an app backup restored on a second phone), and one of the two must change.
  static const takenForGood = 120000;

  /// This device's lasting id (identity.dart).
  String id = '';

  /// Proves to the connection server that a restart is the same device, so its code is not refused meanwhile.
  String token = '';
  int _idTakenSince = 0;

  /// New code -> saved device's old code, for codes dialled by [followDevice] until they prove who they are.
  final _follow = <String, String>{};

  /// Saved devices that did not answer: (misses, when to call again). A device that comes online calls every saved
  /// device itself, so calling an absent one less often loses nothing; it spares the connection server and this phone a
  /// call and a WebRTC setup every 20 s per absent device.
  final _misses = <String, (int, int)>{};

  /// The app is not on the screen: nearby check-ins slow down (36 s, still inside the service's expiry).
  bool background = false;

  /// Fires (at most every 50 ms) whenever anything the screens show has changed.
  Stream<void> get changes => _changes.stream;
  Stream<EngineEvent> get events => _events.stream;

  String get site => settings.site.trim().isNotEmpty ? settings.site.trim() : defaultSite;

  Future<void> start() async {
    var code = store.get('code');
    if (code == null || normalizeCode(code) != code) {
      code = newCode();
      await store.set('code', code);
    }
    id = store.get('id') ?? '';
    if (!isDeviceId(id)) await store.set('id', id = newDeviceId());
    token = store.get('token') ?? '';
    if (!RegExp(r'^[a-z0-9]{8,40}$').hasMatch(token)) await store.set('token', token = _newToken());
    final rawDevices = store.get('devices');
    if (rawDevices != null) {
      for (final j in (jsonDecode(rawDevices) as List).cast<Map<String, dynamic>>()) {
        final d = Device.fromJson(j);
        if (normalizeCode(d.code) == d.code && d.paired) devices[d.code] = d;
      }
    }
    final rawStats = store.get('stats');
    if (rawStats != null) {
      try {
        stats = Stats.fromJson(jsonDecode(rawStats) as Map<String, dynamic>);
      } catch (_) {}
    }
    final rawSettings = store.get('settings');
    if (rawSettings != null) settings = Settings.fromJson(jsonDecode(rawSettings) as Map<String, dynamic>);
    if (isOldSite(settings.site)) settings.site = '';
    final rawHistory = store.get('history');
    if (rawHistory != null) {
      try {
        for (final j in (jsonDecode(rawHistory) as List).whereType<Map<String, dynamic>>()) {
          final t = Transfer.fromJson(j);
          transfers[t.id] = t;
        }
      } catch (_) {}
    }
    me = Me(code: code, name: _nameFor(code));

    _subs.add(network.events.listen(_onNet));
    if (network case final LocalPeers l) _subs.add(l.local.listen(_onLocal));
    _subs.add(network.incoming.listen((e) {
      final code = codeFromPeerId(e.$1);
      if (code == null) return e.$2.close();
      _misses.remove(code);
      _attach(e.$2, code, code);
    }));
    _subs.add(network.unavailable.listen((id) {
      final code = codeFromPeerId(id);
      if (code != null) {
        _missed(code);
        _dropDial(code);
      }
    }));
    _tickTimer = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
    _dialTimer = Timer.periodic(const Duration(seconds: 20), (_) => _dialAll());
    _nearbyTimer = Timer.periodic(const Duration(seconds: 12), (_) {
      if (!background || ++_nearbyRound % 3 == 0) unawaited(_checkNearby());
    });
    _netUp = true;
    await network.start(peerId(code), token);
    _emit();
  }

  Future<void> stop() async {
    _stopped = true;
    await _sayLeave();
    await _leaveNearby();
    for (final t in [_emitTimer, _saveTimer, _nearbyTimer, _tickTimer, _dialTimer]) {
      t?.cancel();
    }
    _stopRedials();
    for (final s in _subs) {
      await s.cancel();
    }
    for (final l in _links.values) {
      l.pipe.close();
    }
    _links.clear();
    await network.stop();
    await _save();
  }

  /// The name other devices see.
  String get deviceName => me.name;

  /// The name typed in Settings, empty when none was.
  String get typedName => store.get('name') ?? '';

  String _nameFor(String code) {
    final typed = typedName.trim();
    return typed.isEmpty ? nameOf(code) : (typed.length > 60 ? typed.substring(0, 60) : typed);
  }

  /// Empty goes back to the two-word name made from the code.
  Future<void> setName(String name) async {
    final n = name.trim();
    await store.set('name', n.length > 60 ? n.substring(0, 60) : n);
    me = me.copyWith(name: _nameFor(me.code));
    for (final l in _links.values) {
      if (l.open) _hello(l);
    }
    _emit();
  }

  Future<void> updateSettings(void Function(Settings s) patch) async {
    final old = settings.copy();
    patch(settings);
    await store.set('settings', jsonEncode(settings.toJson()));
    if (old.location && !settings.location) _placeNow(null);
    if (!settings.discoverable) {
      _webNearby = const [];
      _mergeNearby();
      if (old.discoverable) await _leaveNearby();
    } else {
      unawaited(_checkNearby());
    }
    if (old.net != settings.net) unawaited(reconnect());
    _emit();
  }

  /// Connects again from scratch, after the connection-server settings changed.
  Future<void> reconnect() async {
    if (_offline || _stopped) return;
    _dropLinks();
    me = me.copyWith(status: MeStatus.starting);
    _emit();
    await _restart();
  }

  /// Every connection (or those [where] says) is over: what was moving pauses, to continue from what arrived.
  void _dropLinks({bool Function(Pipe pipe)? where}) {
    for (final l in _links.values.toList()) {
      if (where != null && !where(l.pipe)) continue;
      _links.remove(l.code);
      l.open = false;
      l.wake();
      _onLinkLost(l);
      l.pipe.close();
      _setOnline(l.code, false);
    }
    for (final e in _dialing.entries.toList()) {
      if (where != null && !where(e.value.$1)) continue;
      _dialing.remove(e.key);
      e.value.$1.close();
    }
  }

  Future<void> _restart() => _inTurn(() async {
        await network.stop();
        _netUp = false;
        if (_offline || _stopped) return;
        _netUp = true;
        await network.start(peerId(me.code), token);
      });

  /// This device moved to another network (Wi-Fi to mobile data, another Wi-Fi). Connections over the internet do not
  /// survive that, but can look open for minutes: end them now, so they are made again on the new network. Local links
  /// may run over a hotspot that has nothing to do with it, and notice by themselves when they are cut.
  void networkChanged() {
    if (_offline || _stopped) return;
    _dropLinks(where: (p) => !p.direct);
    _misses.clear();
  }

  /// Somebody is looking at the app again: call every device now, not at the next round.
  void refresh() {
    _misses.clear();
    _dialAll();
    unawaited(_checkNearby());
  }

  /// Off the connection server: without "Receive in the background", shortly after the app leaves the screen, or
  /// from the notification's "Go offline". Transfers pause and continue once it is back.
  bool get offline => _offline;
  bool _offline = false;

  Future<void> goOffline() async {
    if (_offline || _stopped) return;
    _offline = true;
    await _inTurn(() async {
      // The app may be back on the screen already.
      if (!_offline || _stopped) return;
      await _sayLeave();
      if (!_offline || _stopped) return;
      // Not waited for: without internet the answer takes seconds, and the app may come back meanwhile.
      unawaited(_leaveNearby());
      _webNearby = const [];
      _lanNearby = const [];
      _mergeNearby();
      _stopRedials();
      _dropLinks();
      me = me.copyWith(status: MeStatus.offline, clearError: true);
      _emit();
      await network.stop();
      _netUp = false;
    });
  }

  /// Tells connected devices this one closes for real, so they need not wait for the connection to time out.
  Future<void> _sayLeave() async {
    var said = false;
    for (final l in _links.values) {
      if (l.open) said = _send(l, {'t': 'leave'}) || said;
    }
    // A moment to go out before the connections close.
    if (said) await Future<void>.delayed(const Duration(milliseconds: 150));
  }

  Future<void> goOnline() async {
    if (!_offline || _stopped) return;
    _offline = false;
    await _inTurn(() async {
      if (_offline || _stopped || _netUp) return;
      me = me.copyWith(status: MeStatus.starting);
      _emit();
      _netUp = true;
      await network.start(peerId(me.code), token);
    });
  }

  static String _newToken() {
    final r = Random.secure();
    return List.generate(16, (_) => r.nextInt(36).toRadixString(36)).join();
  }

  // ---------- network ----------

  void _onNet(NetEvent e) {
    if (_offline) return;
    if (e.idTaken) {
      final t0 = now();
      if (_idTakenSince == 0) {
        _idTakenSince = t0;
      } else if (t0 - _idTakenSince > takenForGood) {
        unawaited(_renew());
        return;
      }
    } else if (e.status == NetStatus.online && !e.local) {
      _idTakenSince = 0;
    }
    switch (e.status) {
      case NetStatus.online:
        me = me.copyWith(status: MeStatus.online, clearError: true, localOnly: e.local);
        _misses.clear();
        _dialAll();
        unawaited(_checkNearby());
      case NetStatus.starting:
        me = me.copyWith(status: MeStatus.starting, clearError: true, localOnly: false);
      case NetStatus.offline:
        me = me.copyWith(status: MeStatus.offline, error: e.error ?? 'Cannot reach the connection server. Retrying…', localOnly: false);
      case NetStatus.error:
        me = me.copyWith(status: MeStatus.error, error: e.error, localOnly: false);
    }
    _emit();
  }

  void _dialAll() {
    if (_stopped || me.status != MeStatus.online) return;
    final t0 = now();
    for (final e in _dialing.entries.toList()) {
      if (t0 - e.value.$2 > 20000) {
        _missed(e.key);
        _dropDial(e.key);
      }
    }
    for (final d in devices.values) {
      if (d.paired && (_misses[d.code]?.$2 ?? 0) <= t0) _dial(d.code);
    }
    for (final t in transfers.values) {
      if (t.direction == Direction.outgoing && (t.status == Status.queued || t.status == Status.paused)) _dial(t.peer);
    }
  }

  /// One round of calling the saved devices that are not connected, as every 20 s (tests call it directly).
  void dialRound() => _dialAll();

  /// Called again after 40 s, 80 s, 160 s, then every 5 minutes.
  void _missed(String code) {
    final n = (_misses[code]?.$1 ?? 0) + 1;
    _misses[code] = (n, now() + min(20000 * (1 << min(n, 5)), 300000));
  }

  void _dial(String code) {
    if (me.status != MeStatus.online || code == me.code || (_links[code]?.open ?? false) || _dialing.containsKey(code)) return;
    final pipe = network.dial(peerId(code));
    _dialing[code] = (pipe, now());
    _attach(pipe, code, me.code);
  }

  void _dropDial(String code) {
    final d = _dialing.remove(code);
    if (d == null) return;
    // The call went nowhere, but the other device may have called in the meantime.
    final open = _linkFor(code) != null;
    if (d.$1.answered && !open) _setBlocked(code, true);
    d.$1.close();
    _setOnline(code, open);
  }

  /// It answered, but the two found no way to each other.
  void _setBlocked(String code, bool blocked) {
    final d = devices[code];
    if (d == null || d.blocked == blocked) return;
    d.blocked = blocked;
    _emit();
  }

  /// Tries again soon after a connection broke, not only at the next round.
  void _redial(String code, [int n = 0]) {
    const waits = [700, 2300, 5000];
    _redials.remove(code)?.cancel();
    if (n >= waits.length || _stopped || _offline) return;
    _redials[code] = Timer(Duration(milliseconds: waits[n]), () {
      _redials.remove(code);
      if (_linkFor(code) != null || devices[code]?.paired != true) return;
      _dial(code);
      _redial(code, n + 1);
    });
  }

  void _stopRedials() {
    for (final t in _redials.values) {
      t.cancel();
    }
    _redials.clear();
  }

  void _attach(Pipe pipe, String code, String initiator) {
    final link = _Link(code, pipe, initiator);
    StreamSubscription<Object>? messages;
    void closed() {
      // Each attempt has its own listener: let it go with the pipe, or every failed call stays in memory.
      unawaited(messages?.cancel());
      messages = null;
      if (_dialing[code]?.$1 == pipe) _dialing.remove(code);
      // A call that never opened, with no other way to that device: there is no device with this code (or it is away).
      final probe = _probes[code];
      if (probe != null && pipe.answered) {
        _probes.remove(code);
        probe.complete(true);
      } else if (probe != null && !link.open && _linkFor(code) == null && !_dialing.containsKey(code)) {
        _probes.remove(code);
        probe.complete(false);
      }
      if (!link.open && link.openedAt == 0 && pipe.answered && _linkFor(code) == null) _setBlocked(code, true);
      if (_links[code] != link) return;
      _links.remove(code);
      link.open = false;
      link.wake();
      _onLinkLost(link);
      _setOnline(code, false);
      _redial(code);
    }

    pipe.opened.then((_) {
      if (_dialing[code]?.$1 == pipe) _dialing.remove(code);
      final existing = _links[code];
      if (existing != null && existing.open && existing.pipe != pipe) {
        // A device only dials when it has no connection, so a new one from the same side, or long after the old one
        // opened, means the old one is dead. Otherwise both dialled at once: keep the one started by the smaller code.
        final stale = existing.initiator == initiator || now() - existing.openedAt > 10000;
        final smaller = code.compareTo(me.code) < 0 ? code : me.code;
        if (!stale && initiator != smaller) {
          pipe.close();
          return;
        }
        _links.remove(code);
        existing.open = false;
        existing.wake();
        _onLinkLost(existing);
        existing.pipe.close();
      }
      _misses.remove(code);
      link.open = true;
      link.openedAt = now();
      _links[code] = link;
      _probes.remove(code)?.complete(true);
      pipe.onBufferedLow = () => link.wake();
      _setBlocked(code, false);
      _hello(link);
      _setOnline(code, true);
      _pump(link);
    }, onError: (_) => closed());
    messages = pipe.messages.listen((data) {
      if (_links[code] != link) return;
      if (data is String) {
        final m = parseMsg(data);
        if (m != null) _onMsg(link, m);
      } else if (data is Uint8List) {
        _onBytes(link, data);
      }
    });
    pipe.closed.then((_) => closed());
  }

  void _setOnline(String code, bool online) {
    final d = devices[code];
    if (d == null || d.online == online) return;
    d.online = online;
    d.lastSeen = now();
    if (!online && !d.paired) devices.remove(code);
    _saveSoon(history: false);
    _emit();
  }

  bool _send(_Link link, Map<String, Object?> m) {
    if (!link.open) return false;
    try {
      link.pipe.sendText(encodeMsg(m));
      return true;
    } catch (_) {
      return false;
    }
  }

  void _hello(_Link link) {
    final d = devices[link.code];
    _send(link, {
      't': 'hello',
      'v': protocolVersion,
      'name': deviceName,
      'platform': platform,
      'paired': d?.paired ?? false,
      'app': appVersion,
      'site': site,
      'id': id,
      'knows': d?.vk != null,
      if (d?.pk != null) 'proof': makeProof(d!.pk!, me.code, link.code),
    });
  }

  /// Gives a saved device that takes part in proofs a key to check this device with, once.
  void _offerKey(_Link link) {
    final d = devices[link.code];
    if (d == null || !d.paired || !link.modern || link.knows) return;
    d.pk ??= newKey();
    if (_send(link, {'t': 'key', 'k': d.pk})) link.knows = true;
    _saveSoon(history: false);
  }

  /// Works out who sent a hello. A saved device under another code with this id, whose key checks the proof, has
  /// changed its code: its entry moves to the new code. An id without a valid proof changes nothing.
  void _recognise(_Link link, String hid, Object? proof) {
    final d = devices[link.code];
    if (proof is String) {
      // The same device under the same code (its id may be new: two installs joined into one).
      if (d != null && checkProof(d.vk, proof, link.code, me.code)) {
        d.id = hid;
        return;
      }
      // A saved device under another code: the one with this id first, then any that holds a key.
      final others = devices.values.where((e) => e.code != link.code && e.vk != null).toList()
        ..sort((x, y) => (y.id == hid ? 1 : 0) - (x.id == hid ? 1 : 0));
      for (final e in others) {
        if (checkProof(e.vk, proof, link.code, me.code)) return _moved(e, link.code, hid);
      }
    }
    if (d?.id == null || d!.id == hid) return;
    // Another install is now behind this code: keys given to the earlier one do not carry over.
    d
      ..vk = null
      ..pk = null
      ..id = hid;
  }

  /// [old] proved it now uses [code]: one entry under the new code, keeping your name for it and what waits for it.
  void _moved(Device old, String code, [String? hid]) {
    final cur = devices[code];
    final merged = Device(
      code: code,
      name: cur?.name ?? old.name,
      alias: old.alias ?? cur?.alias,
      platform: cur?.platform ?? old.platform,
      paired: old.paired || (cur?.paired ?? false),
      pairedBack: cur?.pairedBack ?? false,
      online: cur?.online ?? false,
      lastSeen: max(old.lastSeen, cur?.lastSeen ?? 0),
    )
      ..id = hid ?? old.id
      ..vk = old.vk
      ..pk = old.pk
      ..favourite = old.favourite
      ..awayAt = cur?.awayAt ?? 0
      ..place = cur?.place;
    devices.remove(old.code);
    devices[code] = merged;
    _misses.remove(old.code);
    _dropDial(old.code);
    _follow.remove(code);
    for (final t in transfers.values) {
      if (t.peer == old.code) t.peer = code;
    }
    _events.add(EngineEvent('moved', device: merged, code: old.code));
    // The hello it got from here was written before it was recognised: say it again, and send what waits for it.
    final link = _linkFor(code);
    if (link != null) {
      _hello(link);
      _pump(link);
    }
    _saveSoon();
    _emit();
  }

  /// The nearby list shows a saved device's id under another code ([movedTo]) and the user said to use it.
  /// A device that holds a key from it is only moved once the new code proves it; until then what is sent waits for
  /// the saved device. Without a key the user's word is all there is: the entry moves now. Returns the code to use.
  String followDevice(String code) {
    final d = devices[code];
    final to = d == null ? null : movedTo(d);
    if (d == null || to == null) return code;
    if (d.vk == null) {
      _moved(d, to);
      _dial(to);
      return to;
    }
    _follow[to] = code;
    _misses.remove(to);
    _dial(to);
    return code;
  }

  void _checkFollow(String code) {
    final old = _follow.remove(code);
    final d = old == null ? null : devices[old];
    if (d != null) _events.add(EngineEvent('notSame', device: d, code: code));
  }

  /// Offline here, but the nearby list shows its id under this other code: it has probably changed code.
  String? movedTo(Device d) {
    if (!d.paired || d.online || d.id == null) return null;
    final n = nearby.where((x) => x.id == d.id && x.code != d.code).firstOrNull;
    return n != null && !(devices[n.code]?.paired ?? false) ? n.code : null;
  }

  /// Nearby devices to show as new: not saved, and not a saved device under a new code ([movedTo]).
  List<NearbyDevice> get nearbyNew {
    final moved = {for (final d in devices.values) movedTo(d)};
    return [for (final n in nearby) if (devices[n.code]?.paired != true && !moved.contains(n.code)) n];
  }

  /// The code is in use on another device for good: both run with the same stored identity. This one starts over
  /// with a new code and id, so neither is mistaken for the other; saved devices see it as a new device.
  Future<void> _renew() async {
    _idTakenSince = 0;
    unawaited(_leaveNearby());
    final code = newCode();
    await store.set('id', id = newDeviceId());
    await store.set('code', code);
    for (final d in devices.values) {
      d.pk = null;
    }
    _misses.clear();
    _saveSoon(history: false);
    _dropLinks();
    me = me.copyWith(code: code, name: _nameFor(code), status: MeStatus.starting);
    _events.add(EngineEvent('renewed', code: code));
    _emit();
    await _restart();
  }

  /// Tells a device where this one is. Only to a device that both sides have accepted.
  void _tellPlace(_Link link, {bool always = false}) {
    final d = devices[link.code];
    final at = me.place;
    if (d == null || !d.paired || !d.pairedBack || (at == null && !always)) return;
    _send(link, {'t': 'place', if (at != null) 'lat': at.lat, if (at != null) 'lon': at.lon});
  }

  /// A saved device that runs the website knows its address; this device needs it for QR codes and nearby devices.
  void _learnSite(String? from) {
    // An address the user typed wins; the built-in one gives way if the website has moved.
    final now = settings.site.trim();
    if ((now.isNotEmpty && now != defaultSite) || from == null || isOldSite(from)) return;
    final clean = cleanSite(from);
    if (clean == null || clean == site) return;
    settings.site = clean;
    unawaited(store.set('settings', jsonEncode(settings.toJson())));
    unawaited(_checkNearby());
  }

  _Link? _linkFor(String code) {
    final l = _links[code];
    return l != null && l.open ? l : null;
  }

  // ---------- messages ----------

  void _onMsg(_Link link, Map<String, dynamic> m) {
    final id = '${m['id'] ?? ''}';
    switch (m['t']) {
      case 'key':
        final d = devices[link.code];
        if (d != null && isKey(m['k'])) {
          d.vk = m['k'] as String;
          _saveSoon(history: false);
        }
      case 'hello':
        final hid = m['id'];
        link.modern = isDeviceId(hid);
        // A hello written before the key from here arrived still says no: once sent, it is known.
        link.knows = link.knows || m['knows'] == true;
        // Recognise it first: a saved device under a new code must not show up as a stranger asking to connect.
        if (link.modern) _recognise(link, hid as String, m['proof']);
        _checkFollow(link.code);
        var d = devices[link.code];
        final askedBefore = d?.pairedBack ?? false;
        d ??= devices[link.code] = Device(code: link.code, online: true);
        if (link.modern && d.id == null && !devices.values.any((e) => e.id == hid)) d.id = hid as String;
        final name = '${m['name'] ?? ''}'.trim();
        final plat = '${m['platform'] ?? ''}';
        d.name = name.isEmpty ? 'Device' : (name.length > 60 ? name.substring(0, 60) : name);
        d.platform = plat.length > 60 ? plat.substring(0, 60) : plat;
        d.pairedBack = m['paired'] == true;
        d.online = true;
        d.awayAt = 0;
        d.lastSeen = now();
        link.site = m['site'] is String ? m['site'] as String : null;
        _tellPlace(link);
        if (d.paired) {
          _learnSite(link.site);
          _saveSoon(history: false);
        } else if (!askedBefore && d.pairedBack) {
          // Nobody is connected without a yes on this device, however the other one got the code.
          _events.add(EngineEvent('asks', device: d));
        }
        _offerKey(link);
        _emit();
      case 'place':
        final lat = m['lat'];
        final lon = m['lon'];
        final d = devices[link.code];
        if (d != null && d.paired) {
          d.place = lat is num && lon is num && lat.abs() <= 90 && lon.abs() <= 180 ? Place(lat.toDouble(), lon.toDouble()).rounded() : null;
        }
        _emit();
      case 'away':
        devices[link.code]?.awayAt = m['on'] == true ? now() : 0;
        _saveSoon(history: false);
      case 'leave':
        // Closed for real: not in the background, and no need to wait until the connection times out.
        devices[link.code]?.awayAt = 0;
        _dropLinks(where: (p) => identical(p, link.pipe));
      case 'offer':
        _onOffer(link, m);
      case 'text':
        _onText(link, m);
      case 'accept':
        if (_mine(link, id) == null) return;
        _out[id]?.accept?.complete((asInt(m['index']), asInt(m['offset']).clamp(0, maxSafeInt)));
        _out[id]?.accept = null;
      case 'decline':
        final t = transfers[id];
        if (t == null || t.direction != Direction.outgoing || t.peer != link.code) return;
        _finish(t, Status.declined, 'Declined by the other device');
        _resolveOut(id);
      case 'fs':
        _onFileStart(link, id, asInt(m['index']), asInt(m['offset']));
      case 'fe':
        _onFileEnd(link, id, asInt(m['index']));
      case 'ack':
        final o = _out[id];
        final t = _mine(link, id);
        final bytes = asInt(m['bytes']);
        if (o != null && t != null && bytes > o.acked) {
          o.acked = bytes;
          t.done = bytes.clamp(0, t.total);
          _emit();
        }
        link.wake();
      case 'got' || 'done':
        final t = _mine(link, id);
        if (t == null) return;
        if (!t.finished) {
          t.done = t.total;
          for (final f in t.files) {
            f.done = f.size;
          }
          _finish(t, Status.done);
          _events.add(EngineEvent('sent', transfer: t));
        }
        _resolveOut(id);
        if (t.status == Status.done) _letGo(id);
        if (link.sending == id) link.sending = null;
        _pump(link);
      case 'cancel' || 'fail':
        final t = transfers[id];
        if (t == null || t.peer != link.code) return;
        if (!t.finished) {
          if (m['t'] == 'cancel') {
            _finish(t, Status.cancelled, 'Cancelled by the other device');
          } else {
            final why = '${m['reason'] ?? ''}'.trim();
            _finish(t, Status.failed, why.isEmpty ? 'Failed on the other device' : (why.length > 200 ? why.substring(0, 200) : why));
          }
          if (t.direction == Direction.incoming) _dropIncoming(id, true);
        }
        _resolveOut(id);
        if (link.sending == id) link.sending = null;
        if (link.receiving == id) link.receiving = null;
        link.wake();
        _pump(link);
      case 'bye':
        // It said no to the request, or removed this device: forget it here too, so it is not asked again each time.
        final d = devices[link.code];
        if (d != null) {
          if (d.online) {
            d.declined = d.paired && !d.pairedBack;
            d.paired = false;
            d.pairedBack = false;
            d.alias = null;
            d.place = null;
          } else {
            devices.remove(link.code);
          }
        }
        _saveSoon(history: false);
        _emit();
    }
  }

  /// One of this device's outgoing transfers to the device on [link]: nobody else can answer for it.
  Transfer? _mine(_Link link, String id) {
    final t = transfers[id];
    return t != null && t.direction == Direction.outgoing && t.peer == link.code ? t : null;
  }

  void _resolveOut(String id) {
    final o = _out[id];
    if (o == null) return;
    if (o.accept?.isCompleted == false) o.accept!.complete(null);
    o.accept = null;
    if (o.done?.isCompleted == false) o.done!.complete();
  }

  void _onOffer(_Link link, Map<String, dynamic> m) {
    final id = '${m['id'] ?? ''}';
    if (id.isEmpty || id.length > 64) return;
    final existing = transfers[id];
    if (existing != null && existing.peer != link.code) return;
    if (existing != null && existing.direction == Direction.incoming) {
      if (existing.status == Status.paused || existing.status == Status.active) {
        // Resume after a dropped connection: continue from what is safely on disk.
        final st = _in[id];
        if (st == null) {
          _send(link, {'t': 'fail', 'id': id, 'reason': 'Cannot resume'});
          return;
        }
        st.chain = st.chain.then((_) async {
          final sink = st.sink;
          if (sink != null) await sink.close().catchError((_) => 0);
          final offset = sink?.written ?? 0;
          if (st.index < existing.files.length) existing.files[st.index].done = offset;
          _recount(existing);
          st.lastAck = existing.done;
          st.sink = null;
          st.failed = false;
          existing.status = Status.active;
          existing.error = null;
          _send(link, {'t': 'accept', 'id': id, 'index': st.index, 'offset': offset});
          _emit();
        });
        return;
      }
      if (existing.status == Status.requested) return;
      // Everything is here already: the connection broke before the sender heard so.
      _send(link, {'t': existing.status == Status.done ? 'done' : 'decline', 'id': id});
      return;
    }
    final list = m['files'] is List ? (m['files'] as List) : const [];
    final files = list.take(100000).whereType<Map>().map((f) {
      final mime = '${f['mime'] ?? ''}';
      return TransferFile(
        name: safeSegment('${f['name'] ?? 'file'}'),
        dir: safePath('${f['dir'] ?? ''}').join('/'),
        size: asInt(f['size']).clamp(0, maxSafeInt),
        mime: mime.length > 120 ? mime.substring(0, 120) : mime,
      );
    }).toList();
    if (files.isEmpty) {
      // Nothing to receive: a malformed or hostile offer. Say no instead of showing an empty transfer.
      _send(link, {'t': 'decline', 'id': id});
      return;
    }
    final t = Transfer(id: id, direction: Direction.incoming, kind: Kind.files, peer: link.code, peerName: _nameOf(link.code), files: files, status: Status.requested, createdAt: now());
    transfers[id] = t;
    if ((devices[link.code]?.paired ?? false) && settings.autoAccept) {
      respond(id, true);
    } else {
      _events.add(EngineEvent('request', transfer: t));
    }
    _emit();
  }

  void _onText(_Link link, Map<String, dynamic> m) {
    final id = '${m['id'] ?? ''}';
    if (id.isEmpty || id.length > 64) return;
    if (transfers.containsKey(id)) {
      _send(link, {'t': 'got', 'id': id});
      return;
    }
    var text = '${m['text'] ?? ''}';
    if (text.length > maxText) text = text.substring(0, maxText);
    final t = Transfer(id: id, direction: Direction.incoming, kind: Kind.text, peer: link.code, peerName: _nameOf(link.code), files: [], text: text, status: Status.requested, createdAt: now());
    transfers[id] = t;
    if (devices[link.code]?.paired ?? false) {
      _finish(t, Status.done);
      _send(link, {'t': 'got', 'id': id});
      _events.add(EngineEvent('received', transfer: t));
    } else {
      _events.add(EngineEvent('request', transfer: t));
    }
    _emit();
  }

  void _onFileStart(_Link link, String id, int index, int offset) {
    final t = transfers[id];
    final st = _in[id];
    if (t == null || st == null || t.direction != Direction.incoming || t.peer != link.code || t.finished) {
      _send(link, {'t': 'cancel', 'id': id});
      return;
    }
    if (index < 0 || index >= t.files.length) {
      _send(link, {'t': 'fail', 'id': id, 'reason': 'Bad file index'});
      return;
    }
    final f = t.files[index];
    link.receiving = id;
    st.index = index;
    st.chain = st.chain.then((_) async {
      if (st.failed) return;
      if (st.sink != null) await st.sink!.close().catchError((_) => 0);
      st.sink = await files.open(id, index, f.name, offset);
      f.done = st.sink!.written;
      _recount(t);
    }).catchError((Object e) => _failIncoming(link, t, st, e));
  }

  void _onBytes(_Link link, Uint8List buf) {
    final id = link.receiving;
    final t = id == null ? null : transfers[id];
    final st = id == null ? null : _in[id];
    if (t == null || st == null || st.failed) return;
    st.chain = st.chain.then((_) async {
      final sink = st.sink;
      if (st.failed || sink == null || st.index >= t.files.length) return;
      if (sink.written + buf.length > t.files[st.index].size) throw StateError('received more than expected');
      await sink.write(buf);
      if (st.index < t.files.length) t.files[st.index].done = sink.written;
      t.done += buf.length;
      if (t.done - st.lastAck >= ackEvery) {
        st.lastAck = t.done;
        _send(link, {'t': 'ack', 'id': t.id, 'bytes': t.done});
      }
      _emit();
    }).catchError((Object e) => _failIncoming(link, t, st, e));
  }

  void _onFileEnd(_Link link, String id, int index) {
    final t = transfers[id];
    final st = _in[id];
    if (t == null || st == null || t.peer != link.code) return;
    st.chain = st.chain.then((_) async {
      final sink = st.sink;
      if (st.failed || sink == null || index < 0 || index >= t.files.length) return;
      final f = t.files[index];
      final size = await sink.close();
      st.sink = null;
      if (size != f.size) throw StateError('${f.name}: received $size of ${f.size} bytes');
      f.done = f.size;
      st.index = index + 1;
      f.saved = await files.save(t, index, [...safePath(f.dir), f.name]);
      _recount(t);
      st.lastAck = t.done;
      _send(link, {'t': 'ack', 'id': t.id, 'bytes': t.done});
      if (index == t.files.length - 1) {
        _finish(t, Status.done);
        _in.remove(t.id);
        if (link.receiving == t.id) link.receiving = null;
        _send(link, {'t': 'done', 'id': t.id});
        _events.add(EngineEvent('received', transfer: t));
      }
      _emit();
    }).catchError((Object e) => _failIncoming(link, t, st, e));
  }

  void _failIncoming(_Link link, Transfer t, _In st, Object e) {
    if (st.failed) return;
    st.failed = true;
    final msg = '$e'.contains('No space') ? 'Not enough space on the receiving device' : 'Could not save: ${e is StateError ? e.message : e}';
    _send(link, {'t': 'fail', 'id': t.id, 'reason': msg});
    _finish(t, Status.failed, msg);
    _dropIncoming(t.id, true);
    _events.add(EngineEvent('failed', transfer: t));
  }

  void _dropIncoming(String id, bool removeFiles) {
    final st = _in.remove(id);
    final t = transfers[id];
    if (st == null) return;
    st.failed = true;
    st.chain.whenComplete(() async {
      await st.sink?.abort().catchError((_) {});
      if (removeFiles && t != null) {
        for (var i = 0; i < t.files.length; i++) {
          if (t.files[i].saved == null) await files.remove(id, i).catchError((_) {});
        }
      }
    });
  }

  void _onLinkLost(_Link link) {
    for (final t in transfers.values) {
      if (t.peer != link.code || t.finished) continue;
      if (t.status == Status.active || t.status == Status.offered) {
        t.status = Status.paused;
        t.error = 'Connection lost. It continues when the device is back.';
        t.speed = 0;
        final st = _in[t.id];
        if (st != null) {
          st.chain = st.chain.then((_) async {
            // Commit what arrived so a resume continues from there.
            await st.sink?.close().catchError((_) => 0);
          });
        }
        final o = _out[t.id];
        if (o?.accept?.isCompleted == false) o!.accept!.complete(null);
        if (o != null) o.accept = null;
      }
    }
    link.sending = null;
    link.receiving = null;
    _emit();
  }

  // ---------- sending ----------

  String sendFiles(String code, List<OutItem> items) {
    final c = normalizeCode(code);
    if (c == null) throw ArgumentError('Unknown device');
    if (items.isEmpty) throw ArgumentError('No files');
    final files = items.map((it) => TransferFile(name: it.name.isEmpty ? 'file' : it.name, dir: it.dir, size: it.size, mime: it.mime)).toList();
    final t = Transfer(id: uid(), direction: Direction.outgoing, kind: Kind.files, peer: c, peerName: _nameOf(c), files: files, status: Status.queued, createdAt: now());
    transfers[t.id] = t;
    _out[t.id] = _Out(items);
    _kick(c);
    _emit();
    return t.id;
  }

  String sendText(String code, String text) {
    final c = normalizeCode(code);
    if (c == null) throw ArgumentError('Unknown device');
    final body = text.length > maxText ? text.substring(0, maxText) : text;
    if (body.trim().isEmpty) throw ArgumentError('Nothing to send');
    final t = Transfer(id: uid(), direction: Direction.outgoing, kind: Kind.text, peer: c, peerName: _nameOf(c), files: [], text: body, status: Status.queued, createdAt: now());
    transfers[t.id] = t;
    _out[t.id] = _Out(const []);
    _kick(c);
    _emit();
    return t.id;
  }

  /// The same files to several devices: one transfer each.
  List<String> sendFilesTo(Iterable<String> codes, List<OutItem> items) => [for (final c in codes) sendFiles(c, items)];

  List<String> sendTextTo(Iterable<String> codes, String text) => [for (final c in codes) sendText(c, text)];

  void _kick(String code) {
    final link = _linkFor(code);
    if (link != null) {
      _pump(link);
    } else {
      _dial(code);
    }
  }

  /// Starts the next waiting outgoing transfer on this link (one at a time per device).
  void _pump(_Link link) {
    if (!link.open || link.sending != null) return;
    final waiting = transfers.values
        .where((t) => t.direction == Direction.outgoing && t.peer == link.code && (t.status == Status.queued || t.status == Status.paused) && _out.containsKey(t.id))
        .toList()
      ..sort((a, b) => a.createdAt.compareTo(b.createdAt));
    if (waiting.isEmpty) return;
    final next = waiting.first;
    link.sending = next.id;
    _runOut(link, next).catchError((Object e) {
      if (!next.finished && next.status != Status.paused) {
        _finish(next, Status.failed, e is StateError ? e.message : '$e');
        _send(link, {'t': 'cancel', 'id': next.id, 'reason': 'Sender error'});
        _events.add(EngineEvent('failed', transfer: next));
      }
    }).whenComplete(() {
      if (link.sending == next.id) link.sending = null;
      if (!link.open) return;
      // Still active on an open connection means the channel refused data: start over on a new one.
      if (next.status == Status.active) return link.pipe.close();
      Timer.run(() => _pump(link));
    });
  }

  Future<void> _runOut(_Link link, Transfer t) async {
    final o = _out[t.id]!;
    t.peerName = _nameOf(t.peer);
    if (t.kind == Kind.text) {
      t.status = Status.offered;
      _emit();
      o.done = Completer();
      final said = o.done!;
      _send(link, {'t': 'text', 'id': t.id, 'text': t.text ?? ''});
      while (link.open && !t.finished && !said.isCompleted) {
        await Future.any([said.future, Future<void>.delayed(const Duration(milliseconds: 500))]);
      }
      return;
    }
    o.accept = Completer();
    final accepted = o.accept!.future;
    t.status = Status.offered;
    t.error = null;
    _emit();
    _send(link, {
      't': 'offer',
      'id': t.id,
      'total': t.total,
      'files': [for (final f in t.files) {'name': f.name, 'dir': f.dir, 'size': f.size, 'mime': f.mime}],
    });
    final start = await accepted;
    if (start == null || t.finished || !link.open) return;
    final (startIndex, startOffset) = start;
    t.status = Status.active;
    t.error = null;
    final before = t.files.take(startIndex).fold(0, (a, f) => a + f.size);
    o.acked = before + startOffset;
    t.done = o.acked;
    _speed.remove(t.id);
    _emit();
    o.done = Completer();
    final frame = frameSize(link.pipe.maxMessageSize);
    var sent = o.acked;
    bool alive() => link.open && t.status == Status.active && _links[link.code] == link;
    Future<void> waitRoom() async {
      while (alive()) {
        if (sent - o.acked < window && link.pipe.bufferedAmount < maxBuffered) return;
        final c = Completer<void>();
        final timer = Timer(const Duration(milliseconds: 200), () {
          if (!c.isCompleted) c.complete();
        });
        link.wake = () {
          timer.cancel();
          if (!c.isCompleted) c.complete();
        };
        await c.future;
      }
    }

    for (var i = startIndex; i < t.files.length; i++) {
      if (i >= o.items.length) throw StateError('File no longer available');
      final item = o.items[i];
      final f = t.files[i];
      var off = i == startIndex ? startOffset.clamp(0, item.size) : 0;
      if (!_send(link, {'t': 'fs', 'id': t.id, 'index': i, 'offset': off})) return;
      while (off < item.size) {
        if (!alive()) return;
        List<int> block;
        try {
          block = await item.read(off, (item.size - off).clamp(0, readBlock));
        } catch (_) {
          throw StateError('Cannot read ${f.name} (was it moved or deleted?)');
        }
        if (block.isEmpty) throw StateError('Cannot read ${f.name}');
        final bytes = block is Uint8List ? block : Uint8List.fromList(block);
        for (var p = 0; p < bytes.length; p += frame) {
          await waitRoom();
          if (!alive()) return;
          final chunk = Uint8List.sublistView(bytes, p, (p + frame).clamp(0, bytes.length));
          try {
            link.pipe.sendBytes(chunk);
          } catch (_) {
            return;
          }
          sent += chunk.length;
        }
        off += bytes.length;
        f.done = off;
      }
      if (!_send(link, {'t': 'fe', 'id': t.id, 'index': i})) return;
    }
    // Wait for the receiver to confirm everything is on disk.
    while (alive() && !t.finished && !o.done!.isCompleted) {
      await Future.any([o.done!.future, Future<void>.delayed(const Duration(milliseconds: 500))]);
    }
  }

  // ---------- commands ----------

  void respond(String id, bool accept, {bool pair = false}) {
    final t = transfers[id];
    if (t == null || t.direction != Direction.incoming || t.status != Status.requested) return;
    final link = _linkFor(t.peer);
    if (pair) addDevice(t.peer);
    if (!accept) {
      if (link != null) _send(link, {'t': 'decline', 'id': id});
      _finish(t, Status.declined);
      return;
    }
    if (link == null) {
      _finish(t, Status.failed, 'The sender went offline');
      return;
    }
    if (t.kind == Kind.text) {
      _finish(t, Status.done);
      _send(link, {'t': 'got', 'id': id});
      _events.add(EngineEvent('received', transfer: t));
      return;
    }
    if (t.files.isEmpty) {
      _finish(t, Status.done);
      _send(link, {'t': 'done', 'id': id});
      return;
    }
    t.status = Status.active;
    _in[id] = _In();
    _send(link, {'t': 'accept', 'id': id, 'index': 0, 'offset': 0});
    _emit();
  }

  void cancel(String id) {
    final t = transfers[id];
    if (t == null || t.finished) return;
    final link = _linkFor(t.peer);
    if (link != null) _send(link, {'t': 'cancel', 'id': id});
    _finish(t, Status.cancelled);
    if (t.direction == Direction.incoming) _dropIncoming(id, true);
    _resolveOut(id);
    if (link != null) {
      if (link.sending == id) link.sending = null;
      if (link.receiving == id) link.receiving = null;
      link.wake();
      _pump(link);
    }
  }

  /// Removes it from the list. Received files stay where they were saved.
  void removeTransfer(String id) {
    final t = transfers[id];
    if (t == null) return;
    if (!t.finished) cancel(id);
    transfers.remove(id);
    _letGo(id);
    _saveSoon();
    _emit();
  }

  /// This transfer needs its files no more. They are let go once no other transfer (the same files to another device)
  /// does either.
  void _letGo(String id) {
    final gone = _out.remove(id)?.items ?? const <OutItem>[];
    if (gone.isEmpty || released == null) return;
    final used = Set<OutItem>.identity()..addAll([for (final o in _out.values) ...o.items]);
    final free = [for (final i in gone) if (!used.contains(i)) i];
    if (free.isNotEmpty) released!(free);
  }

  /// Forgets every finished transfer.
  void clearHistory() {
    for (final t in transfers.values.where((t) => t.finished).toList()) {
      transfers.remove(t.id);
      _letGo(t.id);
    }
    _saveSoon();
    _emit();
  }

  /// A failed, declined or cancelled send whose files are still at hand can go again.
  bool canRetry(String id) {
    final t = transfers[id];
    return t != null && t.direction == Direction.outgoing && t.finished && t.status != Status.done && _out.containsKey(id);
  }

  /// Sends it again as a new transfer, in place of the old one.
  String? retry(String id) {
    if (!canRetry(id)) return null;
    final t = transfers.remove(id)!;
    final o = _out.remove(id)!;
    final fresh = t.kind == Kind.text ? sendText(t.peer, t.text ?? '') : sendFiles(t.peer, o.items);
    _saveSoon();
    return fresh;
  }

  /// Asks [code] to connect, or says yes to it when it asked first. Returns what is wrong with the code, or null.
  /// Adds a typed or scanned code only once a device with it answers, so a wrong code is not saved. Returns what is
  /// wrong, or null once the device is added (it then asks the other device, which says yes or no).
  Future<String?> reach(String code, {String? name, Duration wait = const Duration(seconds: 15)}) async {
    final c = normalizeCode(code);
    if (c == null) return 'That is not a DropKiwi code. A code has 8 letters and numbers, like K7QM-2XPA.';
    if (c == me.code) return "That is this device's own code. Use the one on the other device.";
    final had = devices[c];
    if (had != null && had.paired) return '${had.name} is already added.';
    if (_linkFor(c) == null) {
      if (me.status != MeStatus.online) return 'This device is not connected yet. Try again in a moment.';
      final probe = _probes[c] ??= Completer<bool>();
      _dial(c);
      // Answered but not open yet (or blocked by the networks): the device is there all the same.
      final found = await probe.future.timeout(wait, onTimeout: () => _dialing[c]?.$1.answered ?? false);
      if (identical(_probes[c], probe)) _probes.remove(c);
      if (!found) {
        if (!(devices[c]?.paired ?? false)) _dropDial(c);
        return 'No device with the code ${formatCode(c)} answered. Check the code, and that DropKiwi is open on the other device.';
      }
    }
    if (devices[c]?.paired ?? false) return null;
    addDevice(c, name: name);
    return null;
  }

  Device addDevice(String code, {String? name}) {
    final c = normalizeCode(code);
    if (c == null) throw ArgumentError('That is not a DropKiwi code. A code has 8 letters and numbers, like K7QM-2XPA.');
    if (c == me.code) throw ArgumentError('That is this device\'s own code. Use the one on the other device.');
    final seen = nearby.where((n) => n.code == c).firstOrNull;
    final d = devices[c] ??= Device(code: c, name: (name?.trim().isNotEmpty ?? false) ? name!.trim() : (seen?.name ?? 'New device'), platform: seen?.platform ?? '');
    d.paired = true;
    d.declined = false;
    final link = _linkFor(c);
    if (link != null) {
      _hello(link);
      _tellPlace(link);
      _learnSite(link.site);
    } else {
      _dial(c);
    }
    _saveSoon(history: false);
    _emit();
    return d;
  }

  /// "Decline" for a device that wants to connect, and "Remove" for a saved one.
  void removeDevice(String code) {
    final d = devices[code];
    if (d == null) return;
    final link = _linkFor(code);
    if (link != null) _send(link, {'t': 'bye'});
    if (d.online) {
      d.paired = false;
      d.pairedBack = false;
      d.alias = null;
      d.favourite = false;
      d.declined = false;
    } else {
      devices.remove(code);
    }
    _saveSoon(history: false);
    _emit();
  }

  /// The name of a device on this one only. Empty goes back to the name it gives itself.
  void renameDevice(String code, String name) {
    final d = devices[code];
    if (d == null) return;
    final n = name.trim();
    d.alias = n.isEmpty || n == d.name ? null : (n.length > 60 ? n.substring(0, 60) : n);
    _saveSoon(history: false);
    _emit();
  }

  /// Keeps a saved device at hand on the Files screen, or stops.
  void setFavourite(String code, bool on) {
    final d = devices[code];
    if (d == null || !d.paired || d.favourite == on) return;
    d.favourite = on;
    _saveSoon(history: false);
    _emit();
  }

  /// Saved devices kept at hand, in the order they were saved.
  List<Device> get favourites => [for (final d in paired) if (d.favourite) d];

  /// The user saw that [code] declined; it is not told again.
  void seenDecline(String code) {
    devices[code]?.declined = false;
    _emit();
  }

  /// Where this device is now. Connected devices hear it; null takes it back.
  void setPlace(Place? place) => _placeNow(settings.location ? place?.rounded() : null);

  void _placeNow(Place? place) {
    if (place == me.place) return;
    me = place == null ? me.copyWith(clearPlace: true) : me.copyWith(place: place);
    for (final l in _links.values) {
      if (l.open) _tellPlace(l, always: true);
    }
    _emit();
  }

  /// Makes a new code. The device id and keys stay, so saved devices that hold a key from this one follow by
  /// themselves when it calls them (they check its proof); others must add the new code.
  Future<void> newDeviceCode() async {
    unawaited(_leaveNearby());
    _misses.clear();
    final code = newCode();
    await store.set('code', code);
    _dropLinks();
    me = me.copyWith(code: code, name: _nameFor(code), status: MeStatus.starting);
    _emit();
    await _restart();
  }

  // ---------- nearby ----------

  String get _nearbyUrl => '$site/api/nearby';

  Future<void> _checkNearby() async {
    final call = nearbyCall;
    if (call == null || !settings.discoverable || _stopped || me.status != MeStatus.online || _nearbyBusy) return;
    _nearbyBusy = true;
    try {
      final data = await call(_nearbyUrl, {'code': me.code, 'name': deviceName, 'platform': platform, 'id': id});
      final list = data?['devices'] is List ? data!['devices'] as List : const [];
      final next = list
          .whereType<Map>()
          .map((d) => NearbyDevice(
                code: normalizeCode('${d['code'] ?? ''}') ?? '',
                name: '${d['name'] ?? 'Device'}',
                platform: '${d['platform'] ?? ''}',
                id: isDeviceId(d['id']) ? d['id'] as String : null,
              ))
          .where((d) => d.code.isNotEmpty && d.code != me.code)
          .take(20)
          .toList();
      _webNearby = next;
    } catch (_) {
      _webNearby = const [];
    } finally {
      _mergeNearby();
      _nearbyBusy = false;
      _emit();
    }
  }

  /// Devices on this Wi-Fi first (files go there fastest), then the ones the nearby service knows.
  void _mergeNearby() {
    final lan = settings.discoverable ? [for (final n in _lanNearby) if (!n.hidden && n.code != me.code) n] : const <NearbyDevice>[];
    final codes = {for (final n in lan) n.code};
    nearby = [...lan, for (final n in _webNearby) if (!codes.contains(n.code)) n];
  }

  /// Whether [code] is on this Wi-Fi or hotspot right now.
  bool isLocal(String code) => _lanNearby.any((n) => n.code == code);

  /// Whether the open link to [code] goes straight over the local network.
  bool isDirect(String code) => _links[code]?.pipe.direct ?? false;

  /// The keys the local link needs to prove both ends (lib/net/lan.dart).
  ({String? give, String? check}) linkKeys(String code) {
    final d = devices[code];
    return (give: d != null && d.paired ? d.pk : null, check: d?.vk);
  }

  /// The devices on the local network changed. A saved one that just showed up is called at once (over the local
  /// link, as the network picks it); one already linked over the internet moves to the local link when nothing is
  /// moving, which the side with the smaller code does so both do not try at once.
  void _onLocal(List<NearbyDevice> list) {
    if (_stopped || _offline) return;
    _lanNearby = list;
    _mergeNearby();
    _emit();
    if (me.status != MeStatus.online) return;
    final t0 = now();
    for (final n in list) {
      final d = devices[n.code];
      if (d == null || !d.paired || n.code == me.code) continue;
      final link = _links[n.code];
      if (link == null || !link.open) {
        final dialing = _dialing[n.code];
        if (dialing != null && !dialing.$1.direct) {
          _dialing.remove(n.code);
          dialing.$1.close();
        }
        _misses.remove(n.code);
        _dial(n.code);
      } else if (!link.pipe.direct && link.sending == null && link.receiving == null && me.code.compareTo(n.code) < 0 && t0 - (_upgraded[n.code] ?? 0) > 30000) {
        _upgraded[n.code] = t0;
        // Replaces the internet link once it opens (see _attach).
        _attach(network.dial(peerId(n.code)), n.code, me.code);
      }
    }
  }

  Future<void> _leaveNearby() async {
    final call = nearbyCall;
    if (call == null || me.code.isEmpty) return;
    try {
      await call(_nearbyUrl, {'code': me.code, 'leave': true});
    } catch (_) {}
  }

  // ---------- bookkeeping ----------

  String _nameOf(String code) => devices[code]?.label ?? formatCode(code);

  void _recount(Transfer t) => t.done = t.files.fold(0, (a, f) => a + f.done);

  void _finish(Transfer t, Status status, [String? error]) {
    if (status == Status.done && !t.finished && t.kind == Kind.files) {
      if (t.direction == Direction.outgoing) {
        stats.sentFiles += t.files.length;
        stats.sentBytes += t.total;
      } else {
        stats.receivedFiles += t.files.length;
        stats.receivedBytes += t.total;
      }
      unawaited(store.set('stats', jsonEncode(stats.toJson())));
    }
    t.status = status;
    t.error = error;
    t.finishedAt = now();
    t.speed = 0;
    _speed.remove(t.id);
    _prune();
    _saveSoon();
    _emit();
  }

  void _tick() {
    final t0 = now();
    var changed = false;
    for (final t in transfers.values) {
      if (t.status != Status.active) continue;
      final prev = _speed[t.id];
      if (prev != null && t0 > prev.$1) {
        final rate = (t.done - prev.$2) * 1000 / (t0 - prev.$1);
        t.speed = t.speed == 0 ? rate : t.speed * 0.6 + rate * 0.4;
        changed = true;
      }
      _speed[t.id] = (t0, t.done);
    }
    if (changed) _emit();
  }

  void _emit() {
    if (_emitTimer != null || _changes.isClosed) return;
    _emitTimer = Timer(const Duration(milliseconds: 50), () {
      _emitTimer = null;
      if (!_changes.isClosed) _changes.add(null);
    });
  }

  /// [history]: false when only devices changed. The history can be large (every file of every folder sent), and
  /// encoding it runs on the UI thread.
  void _saveSoon({bool history = true}) {
    if (history) _historyDirty = true;
    _saveTimer?.cancel();
    _saveTimer = Timer(const Duration(milliseconds: 300), _save);
  }

  Future<void> _save() async {
    await store.set('devices', jsonEncode([for (final d in devices.values) if (d.paired) d.toJson()]));
    if (!_historyDirty) return;
    _historyDirty = false;
    final history = transfers.values.toList()..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    await store.set('history', jsonEncode([for (final t in history.take(maxHistory)) t.toJson()]));
  }

  /// Only the newest [maxHistory] transfers are kept, as after a restart: older ones would stay in memory and be
  /// sorted on every screen update. Received files stay where they were saved.
  void _prune() {
    if (transfers.length <= maxHistory + 20) return;
    final old = transfers.values.where((t) => t.finished).toList()..sort((a, b) => a.createdAt.compareTo(b.createdAt));
    for (final t in old.take(transfers.length - maxHistory)) {
      transfers.remove(t.id);
      _letGo(t.id);
    }
  }

  // ---------- what the screens read ----------

  /// Saved devices, in the order they were added.
  List<Device> get paired => devices.values.where((d) => d.paired).toList();

  /// Devices that want to connect and wait for a yes.
  List<Device> get asking => devices.values.where((d) => d.asking).toList();

  /// Transfers waiting for a yes here, oldest first.
  List<Transfer> get requests => transfers.values.where((t) => t.incoming && t.status == Status.requested).toList()..sort((a, b) => a.createdAt.compareTo(b.createdAt));

  /// Newest first.
  List<Transfer> get history => transfers.values.toList()..sort((a, b) => b.createdAt.compareTo(a.createdAt));

  bool get moving => transfers.values.any((t) => t.status == Status.active || t.status == Status.offered);

  /// A connected device that shares its place while this one does not.
  Device? get wantsPlace => settings.location ? null : devices.values.where((d) => d.linked && d.place != null).firstOrNull;
}
