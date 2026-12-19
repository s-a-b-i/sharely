import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'codes.dart';
import 'models.dart';
import 'ports.dart';
import 'protocol.dart';
import 'safe.dart';

/// Something the screens should tell the user about.
class EngineEvent {
  const EngineEvent(this.type, {this.transfer, this.device});

  /// request: an unsaved device wants to send; received / sent / failed: a transfer ended; pair: a device asks to connect.
  final String type;
  final Transfer? transfer;
  final Device? device;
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
  final int Function() now;
  static int _clock() => DateTime.now().millisecondsSinceEpoch;

  Me me = const Me();
  Settings settings = Settings();
  Stats stats = Stats();
  final Map<String, Device> devices = {};
  final Map<String, Transfer> transfers = {};
  List<NearbyDevice> nearby = const [];

  final _links = <String, _Link>{};
  final _dialing = <String, (Pipe, int)>{};
  final _out = <String, _Out>{};
  final _in = <String, _In>{};
  final _scanned = <String, String>{};
  final _speed = <String, (int, int)>{};
  final _subs = <StreamSubscription<Object?>>[];
  final _changes = StreamController<void>.broadcast();
  final _events = StreamController<EngineEvent>.broadcast();
  Timer? _emitTimer, _saveTimer, _nearbyTimer, _tickTimer, _dialTimer;
  bool _stopped = false;
  bool _nearbyBusy = false;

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
    me = Me(code: code, name: store.get('name') ?? '', key: uid(16));

    _subs.add(network.events.listen(_onNet));
    _subs.add(network.incoming.listen((e) {
      final code = codeFromPeerId(e.$1);
      if (code == null) return e.$2.close();
      _attach(e.$2, code, code);
    }));
    _subs.add(network.unavailable.listen((id) {
      final code = codeFromPeerId(id);
      if (code != null) _dropDial(code);
    }));
    _tickTimer = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
    _dialTimer = Timer.periodic(const Duration(seconds: 20), (_) => _dialAll());
    _nearbyTimer = Timer.periodic(const Duration(seconds: 12), (_) => _checkNearby());
    await network.start(peerId(code));
    _emit();
  }

  Future<void> stop() async {
    _stopped = true;
    await _leaveNearby();
    for (final t in [_emitTimer, _saveTimer, _nearbyTimer, _tickTimer, _dialTimer]) {
      t?.cancel();
    }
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
  String get deviceName => me.name.trim().isNotEmpty ? me.name.trim() : 'DropKiwi device';

  Future<void> setName(String name) async {
    final n = name.trim();
    me = me.copyWith(name: n.length > 60 ? n.substring(0, 60) : n);
    await store.set('name', me.name);
    for (final l in _links.values) {
      if (l.open) _hello(l);
    }
    _emit();
  }

  Future<void> updateSettings(void Function(Settings s) patch) async {
    patch(settings);
    await store.set('settings', jsonEncode(settings.toJson()));
    if (!settings.discoverable) {
      nearby = const [];
      await _leaveNearby();
    } else {
      unawaited(_checkNearby());
    }
    _emit();
  }

  /// Connects again from scratch, after the connection-server settings changed.
  Future<void> reconnect() async {
    for (final l in _links.values) {
      l.pipe.close();
    }
    _links.clear();
    me = me.copyWith(status: MeStatus.starting);
    _emit();
    await network.stop();
    await network.start(peerId(me.code));
  }

  // ---------- network ----------

  void _onNet(NetEvent e) {
    switch (e.status) {
      case NetStatus.online:
        me = me.copyWith(status: MeStatus.online, clearError: true);
        _dialAll();
        unawaited(_checkNearby());
      case NetStatus.starting:
        me = me.copyWith(status: MeStatus.starting, clearError: true);
      case NetStatus.offline:
        me = me.copyWith(status: MeStatus.offline, error: e.error ?? 'Cannot reach the connection server. Retrying…');
      case NetStatus.error:
        me = me.copyWith(status: MeStatus.error, error: e.error);
    }
    _emit();
  }

  void _dialAll() {
    if (_stopped || me.status != MeStatus.online) return;
    final t0 = now();
    for (final e in _dialing.entries.toList()) {
      if (t0 - e.value.$2 > 20000) _dropDial(e.key);
    }
    for (final d in devices.values) {
      if (d.paired) _dial(d.code);
    }
    for (final t in transfers.values) {
      if (t.direction == Direction.outgoing && (t.status == Status.queued || t.status == Status.paused)) _dial(t.peer);
    }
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
    d.$1.close();
    _setOnline(code, false);
  }

  void _attach(Pipe pipe, String code, String initiator) {
    final link = _Link(code, pipe, initiator);
    void closed() {
      if (_dialing[code]?.$1 == pipe) _dialing.remove(code);
      if (_links[code] != link) return;
      _links.remove(code);
      link.open = false;
      link.wake();
      _onLinkLost(link);
      _setOnline(code, false);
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
      link.open = true;
      link.openedAt = now();
      _links[code] = link;
      pipe.onBufferedLow = () => link.wake();
      _hello(link);
      _setOnline(code, true);
      _pump(link);
    }, onError: (_) => closed());
    _subs.add(pipe.messages.listen((data) {
      if (_links[code] != link) return;
      if (data is String) {
        final m = parseMsg(data);
        if (m != null) _onMsg(link, m);
      } else if (data is Uint8List) {
        _onBytes(link, data);
      }
    }));
    pipe.closed.then((_) => closed());
  }

  void _setOnline(String code, bool online) {
    final d = devices[code];
    if (d == null || d.online == online) return;
    d.online = online;
    d.lastSeen = now();
    if (!online && !d.paired) devices.remove(code);
    _saveSoon();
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
    _send(link, {
      't': 'hello',
      'v': protocolVersion,
      'name': deviceName,
      'platform': platform,
      'paired': devices[link.code]?.paired ?? false,
      'app': appVersion,
      'site': site,
      'key': _scanned[link.code],
    });
  }

  _Link? _linkFor(String code) {
    final l = _links[code];
    return l != null && l.open ? l : null;
  }

  // ---------- messages ----------

  void _onMsg(_Link link, Map<String, dynamic> m) {
    final id = '${m['id'] ?? ''}';
    switch (m['t']) {
      case 'hello':
        var d = devices[link.code];
        final fresh = d == null;
        d ??= devices[link.code] = Device(code: link.code, online: true);
        final name = '${m['name'] ?? 'Device'}';
        final plat = '${m['platform'] ?? ''}';
        d.name = name.length > 60 ? name.substring(0, 60) : name;
        d.platform = plat.length > 60 ? plat.substring(0, 60) : plat;
        d.pairedBack = m['paired'] == true;
        if (m['paired'] == true) _scanned.remove(link.code);
        final scannedHere = !d.paired && m['paired'] == true && m['key'] is String && m['key'] == me.key;
        if (scannedHere) {
          d.paired = true;
          me = me.copyWith(key: uid(16));
          _hello(link);
        }
        d.online = true;
        d.lastSeen = now();
        if (fresh && m['paired'] == true && !scannedHere) _events.add(EngineEvent('pair', device: d));
        link.site = m['site'] is String ? m['site'] as String : null;
        if (d.paired) _saveSoon();
        _emit();
      case 'offer':
        _onOffer(link, m);
      case 'text':
        _onText(link, m);
      case 'accept':
        _out[id]?.accept?.complete((asInt(m['index']), asInt(m['offset']).clamp(0, maxSafeInt)));
        _out[id]?.accept = null;
      case 'decline':
        final t = transfers[id];
        if (t != null && t.direction == Direction.outgoing) _finish(t, Status.declined, 'Declined by the other device');
        _resolveOut(id);
      case 'fs':
        _onFileStart(link, id, asInt(m['index']), asInt(m['offset']));
      case 'fe':
        _onFileEnd(link, id, asInt(m['index']));
      case 'ack':
        final o = _out[id];
        final t = transfers[id];
        final bytes = asInt(m['bytes']);
        if (o != null && t != null && bytes > o.acked) {
          o.acked = bytes;
          t.done = bytes.clamp(0, t.total);
          _emit();
        }
        link.wake();
      case 'got' || 'done':
        final t = transfers[id];
        if (t != null && t.direction == Direction.outgoing && !t.finished) {
          t.done = t.total;
          for (final f in t.files) {
            f.done = f.size;
          }
          _finish(t, Status.done);
          _events.add(EngineEvent('sent', transfer: t));
        }
        final o = _out[id];
        if (o?.done?.isCompleted == false) o!.done!.complete();
        if (link.sending == id) link.sending = null;
        _pump(link);
      case 'cancel' || 'fail':
        final t = transfers[id];
        if (t != null && !t.finished) {
          if (m['t'] == 'cancel') {
            _finish(t, Status.cancelled, 'Cancelled by the other device');
          } else {
            _finish(t, Status.failed, '${m['reason'] ?? 'Failed on the other device'}');
          }
          if (t.direction == Direction.incoming) _dropIncoming(id, true);
        }
        _resolveOut(id);
        if (link.sending == id) link.sending = null;
        if (link.receiving == id) link.receiving = null;
        link.wake();
        _pump(link);
      case 'bye':
        devices[link.code]?.pairedBack = false;
        _emit();
    }
  }

  void _resolveOut(String id) {
    final o = _out[id];
    if (o == null) return;
    if (o.accept?.isCompleted == false) o.accept!.complete(null);
    o.accept = null;
    if (o.done?.isCompleted == false) o.done!.complete();
  }

  void _onOffer(_Link link, Map<String, dynamic> m) {
    final id = '${m['id']}';
    final existing = transfers[id];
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
      _send(link, {'t': 'decline', 'id': id});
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
    final id = '${m['id']}';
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
    if (t == null || st == null || t.direction != Direction.incoming || t.finished) {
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
      if (st.failed || sink == null) return;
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
    if (t == null || st == null) return;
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
      if (link.open) Timer.run(() => _pump(link));
    });
  }

  Future<void> _runOut(_Link link, Transfer t) async {
    final o = _out[t.id]!;
    t.peerName = _nameOf(t.peer);
    if (t.kind == Kind.text) {
      t.status = Status.offered;
      _emit();
      o.done = Completer();
      _send(link, {'t': 'text', 'id': t.id, 'text': t.text ?? ''});
      await o.done!.future;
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
      _send(link, {'t': 'fe', 'id': t.id, 'index': i});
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

  void removeTransfer(String id) {
    final t = transfers[id];
    if (t == null) return;
    if (!t.finished) cancel(id);
    transfers.remove(id);
    _out.remove(id);
    _emit();
  }

  /// Saves a device and connects to it. [key] is the one-time key from a scanned QR code.
  Device addDevice(String code, {String? name, String? key}) {
    final c = normalizeCode(code);
    if (c == null) throw ArgumentError('That code is not valid. It has 8 letters and numbers, like K7QM-2XPA.');
    if (c == me.code) throw ArgumentError('That is this device\'s own code.');
    final d = devices[c] ??= Device(code: c, name: (name?.trim().isNotEmpty ?? false) ? name!.trim() : 'New device');
    d.paired = true;
    if (key != null) _scanned[c] = key;
    final link = _linkFor(c);
    if (link != null) {
      _hello(link);
    } else {
      _dial(c);
    }
    _saveSoon();
    _emit();
    return d;
  }

  void removeDevice(String code) {
    final d = devices[code];
    if (d == null) return;
    final link = _linkFor(code);
    if (link != null) _send(link, {'t': 'bye'});
    d.paired = false;
    if (!d.online) devices.remove(code);
    _saveSoon();
    _emit();
  }

  /// Makes a new code: devices that saved the old one can no longer reach this one.
  Future<void> newDeviceCode() async {
    final code = newCode();
    await store.set('code', code);
    for (final l in _links.values) {
      l.pipe.close();
    }
    _links.clear();
    me = me.copyWith(code: code, key: uid(16), status: MeStatus.starting);
    await network.stop();
    await network.start(peerId(code));
    _emit();
  }

  // ---------- nearby ----------

  String get _nearbyUrl => '$site/api/nearby';

  Future<void> _checkNearby() async {
    final call = nearbyCall;
    if (call == null || !settings.discoverable || _stopped || me.status != MeStatus.online || _nearbyBusy) return;
    _nearbyBusy = true;
    try {
      final data = await call(_nearbyUrl, {'code': me.code, 'name': deviceName, 'platform': platform});
      final list = data?['devices'] is List ? data!['devices'] as List : const [];
      final next = list
          .whereType<Map>()
          .map((d) => NearbyDevice(code: normalizeCode('${d['code'] ?? ''}') ?? '', name: '${d['name'] ?? 'Device'}', platform: '${d['platform'] ?? ''}'))
          .where((d) => d.code.isNotEmpty && d.code != me.code)
          .take(20)
          .toList();
      nearby = next;
    } catch (_) {
      nearby = const [];
    } finally {
      _nearbyBusy = false;
      _emit();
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

  String _nameOf(String code) => devices[code]?.name ?? formatCode(code);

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

  void _saveSoon() {
    _saveTimer?.cancel();
    _saveTimer = Timer(const Duration(milliseconds: 300), _save);
  }

  Future<void> _save() async {
    await store.set('devices', jsonEncode([for (final d in devices.values) if (d.paired) d.toJson()]));
  }
}
