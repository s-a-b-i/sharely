import 'dart:async';
import 'dart:typed_data' show BytesBuilder;
import 'dart:collection';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:pointycastle/export.dart' as pc;

import '../core/codes.dart';
import '../core/identity.dart';
import '../core/models.dart';
import '../core/ports.dart';
import 'peerjs.dart' show trace;

/// The local link (docs/PROTOCOL.md, "Local link"): devices on the same Wi-Fi or hotspot find each other with UDP
/// beacons and talk over TCP straight to each other, with no internet and no server. Much faster than WebRTC.
///
/// A beacon says nothing about the device: only a random id that changes with every start, and a port. Who it is (code,
/// name, platform, device id) is told over an encrypted connection ([_introduce]).
///
/// Each link agrees fresh AES-256-GCM keys with ECDH (P-256) and seals every frame after that, the rest of the set-up included. Anyone can
/// connect, so who is on the other end is proved with the keys saved devices swap: each side sends an HMAC of the
/// set-up (both ECDH keys and a nonce), so nobody in between can swap the keys. A saved device that cannot prove
/// itself is refused; a new device is let in, and the engine asks the user, as for any new device.
class LanNetwork implements LocalNetwork {
  LanNetwork({
    required this.store,
    required this.me,
    required this.keys,
    required this.sealer,
    this.discoveryPort = defaultDiscoveryPort,
    this.beaconTargets,
    this.beaconEvery = const Duration(seconds: 2),
    this.forgetAfter = const Duration(seconds: 8),
  });

  static const defaultDiscoveryPort = 47811;

  final KeyValue store;
  final LanMe Function() me;
  final LinkKeys Function(String code) keys;
  final Sealer sealer;
  final int discoveryPort;

  /// Where beacons go. Null: every local broadcast address (tests give their own).
  final List<(InternetAddress, int)>? beaconTargets;
  final Duration beaconEvery;
  final Duration forgetAfter;

  final _events = StreamController<NetEvent>.broadcast();
  final _incoming = StreamController<(String, Pipe)>.broadcast();
  final _unavailable = StreamController<String>.broadcast();
  final _local = StreamController<List<NearbyDevice>>.broadcast();

  String _id = '';
  ServerSocket? _server;
  RawDatagramSocket? _udp;
  Timer? _timer;
  bool _up = false;
  bool _stopped = true;
  final _peers = <String, _Peer>{};

  /// What this device's beacons carry instead of who it is: random, new with every start and whenever its name or
  /// another part of its card changes (so the others ask again).
  String _token = '';
  LanMe? _told;

  /// Beacon ids being asked who they are, or asked lately: when to ask again, and how often it failed.
  final _asked = <String, ({DateTime next, int fails})>{};
  final _pipes = <LanPipe>{};

  /// Addresses learnt outside discovery (a hotspot QR code): beacons also go straight there.
  final _extra = <(InternetAddress, int)>{};
  List<InternetAddress> _broadcasts = const [];
  List<NearbyDevice> _last = const [];

  @override
  Stream<NetEvent> get events => _events.stream;
  @override
  Stream<(String, Pipe)> get incoming => _incoming.stream;
  @override
  Stream<String> get unavailable => _unavailable.stream;
  @override
  Stream<List<NearbyDevice>> get local => _local.stream;

  /// The TCP port this device takes local links on (0 before start).
  int get port => _server?.port ?? 0;

  /// The UDP port beacons reach this device on (0 before start): what a hotspot QR code carries.
  int get discovery => _udp?.port ?? 0;

  /// Whether this device has a local network to talk on.
  bool get up => _up;

  @override
  bool has(String peerId) {
    final p = _peers[peerId];
    return p != null && DateTime.now().difference(p.seen) < forgetAfter;
  }

  /// The devices heard lately.
  List<NearbyDevice> get around => _last;

  String get myCode => codeFromPeerId(_id) ?? '';

  @override
  Future<void> start(String id, [String token = '']) async {
    _id = id;
    _stopped = false;
    _token = newDeviceId();
    _told = me();
    try {
      _server ??= await ServerSocket.bind(InternetAddress.anyIPv4, 0);
      _server!.listen((s) => unawaited(_accept(s)), onError: (Object e) => trace('lan server: $e'));
    } catch (e) {
      trace('lan: no server ($e)');
      _events.add(NetEvent(NetStatus.error, 'Cannot open the local link: $e'));
      return;
    }
    try {
      _udp ??= await _bindUdp();
      _udp!.broadcastEnabled = true;
      _udp!.listen((e) {
        if (e != RawSocketEvent.read) return;
        for (var d = _udp?.receive(); d != null; d = _udp?.receive()) {
          _heard(d);
        }
      });
    } catch (e) {
      trace('lan: no discovery ($e)');
    }
    trace('lan: up on ${_server!.port}, discovery on ${_udp?.port}');
    await _tick();
    _timer?.cancel();
    _timer = Timer.periodic(beaconEvery, (_) => unawaited(_tick()));
  }

  /// The well-known port, so broadcasts reach this device. When another app holds it, any port: this device can
  /// still be found, because everyone answers a beacon straight to where it came from.
  Future<RawDatagramSocket> _bindUdp() async {
    try {
      return await RawDatagramSocket.bind(InternetAddress.anyIPv4, discoveryPort, reuseAddress: true);
    } catch (_) {
      return RawDatagramSocket.bind(InternetAddress.anyIPv4, 0);
    }
  }

  @override
  Future<void> stop() async {
    _stopped = true;
    _timer?.cancel();
    _timer = null;
    for (final p in _pipes.toList()) {
      p.close();
    }
    await _server?.close();
    _server = null;
    _udp?.close();
    _udp = null;
    _peers.clear();
    _asked.clear();
    _publish();
  }

  /// Opens the discovery socket again. Android routes a socket over the network that was the default when it was
  /// made, so after joining (or leaving) a hotspot the old one would send beacons the wrong way.
  Future<void> refresh() async {
    if (_stopped) return;
    _udp?.close();
    _udp = null;
    try {
      final udp = _udp = await _bindUdp();
      udp.broadcastEnabled = true;
      udp.listen((e) {
        if (e != RawSocketEvent.read) return;
        for (var d = udp.receive(); d != null; d = udp.receive()) {
          _heard(d);
        }
      });
    } catch (e) {
      trace('lan: no discovery ($e)');
    }
    await _tick();
  }

  /// A device reached outside discovery (a hotspot QR code): beacons go straight to it.
  void reach(List<String> addresses, int port) {
    for (final a in addresses) {
      final ip = InternetAddress.tryParse(a);
      if (ip != null && ip.type == InternetAddressType.IPv4) _extra.add((ip, port));
    }
    unawaited(_tick());
  }

  /// This device's own IPv4 addresses on local networks.
  static Future<List<String>> addresses() async {
    try {
      final list = await NetworkInterface.list(type: InternetAddressType.IPv4, includeLoopback: false);
      return [for (final i in list) for (final a in i.addresses) if (_isLocal(a)) a.address];
    } catch (_) {
      return const [];
    }
  }

  static bool _isLocal(InternetAddress a) {
    final b = a.rawAddress;
    if (b.length != 4) return false;
    // Private ranges and link-local: Wi-Fi, hotspots, Ethernet. Mobile data addresses are left out.
    return b[0] == 10 || (b[0] == 172 && b[1] >= 16 && b[1] < 32) || (b[0] == 192 && b[1] == 168) || (b[0] == 169 && b[1] == 254);
  }

  Future<void> _tick() async {
    if (_stopped) return;
    final mine = await addresses();
    // Directed broadcast for each network (a /24 is what home routers and phone hotspots use), and the general one.
    _broadcasts = {
      for (final a in mine) '${a.substring(0, a.lastIndexOf('.'))}.255',
      '255.255.255.255',
    }.map(InternetAddress.new).toList();
    final up = mine.isNotEmpty || beaconTargets != null;
    if (up != _up) {
      _up = up;
      _events.add(NetEvent(up ? NetStatus.online : NetStatus.offline, up ? null : 'No Wi-Fi or hotspot', false, true));
    }
    final now = DateTime.now();
    if (_peers.values.any((p) => now.difference(p.seen) >= forgetAfter)) {
      _peers.removeWhere((_, p) => now.difference(p.seen) >= forgetAfter);
    }
    _asked.removeWhere((_, a) => now.difference(a.next) > const Duration(minutes: 1));
    _publish();
    final card = me();
    if (card != _told) {
      _told = card;
      _token = newDeviceId();
    }
    if (_up) _beacon();
  }

  Uint8List _beaconBytes() => utf8.encode(jsonEncode({'dk': 2, 's': _token, 'port': port}));

  /// Who this device is. Only ever sent sealed.
  Map<String, Object?> _card() {
    final m = me();
    return {'p': _id, 's': _token, 'port': port, 'n': m.name, 'pl': m.platform, 'id': m.id, if (m.hidden) 'h': true};
  }

  void _beacon([(InternetAddress, int)? only]) {
    final udp = _udp;
    if (udp == null || port == 0) return;
    final bytes = _beaconBytes();
    final targets = only != null
        ? [only]
        : [
            ...?beaconTargets,
            if (beaconTargets == null) for (final b in _broadcasts) (b, discoveryPort),
            ..._extra,
          ];
    for (final (addr, p) in targets) {
      try {
        udp.send(bytes, addr, p);
      } catch (_) {}
    }
  }

  void _heard(Datagram d) {
    if (_stopped) return;
    final Object? s, port;
    try {
      final j = jsonDecode(utf8.decode(d.data));
      if (j is! Map<String, dynamic> || j['dk'] != 2) return;
      s = j['s'];
      port = j['port'];
    } catch (_) {
      return;
    }
    if (!isDeviceId(s) || s == _token || !_isPort(port)) return;
    final now = DateTime.now();
    for (final MapEntry(key: peer, value: was) in _peers.entries) {
      if (was.token != s) continue;
      final next = was.at(d.address, port as int, now);
      _peers[peer] = next;
      // Answer straight back now and then: the other device may not have got the discovery port, and then hears only this.
      if (was.address != next.address || now.difference(was.answered) > const Duration(seconds: 3)) {
        next.answered = now;
        _beacon((d.address, d.port));
      }
      return;
    }
    // Someone new: answer at once and straight back, so they need not wait for the next beacon, and ask who it is.
    // A network full of made-up beacons must not grow these lists (or the answers) without end.
    final asked = _asked[s];
    if (asked != null ? now.isBefore(asked.next) : _asked.length >= 64) return;
    if (_peers.length >= 64) return;
    final fails = asked?.fails ?? 0;
    // Longer than the whole exchange may take, so one is never asked twice at once.
    _asked[s as String] = (next: now.add(const Duration(seconds: 30)), fails: fails);
    _beacon((d.address, d.port));
    unawaited(_introduce(d.address, port as int, s, fails));
  }

  static bool _isPort(Object? v) => v is int && v > 0 && v <= 65535;

  /// Asks the device behind a beacon who it is, and tells it who this one is, both sealed.
  Future<void> _introduce(InternetAddress address, int port, String token, int fails) async {
    final pipe = LanPipe._(sealer);
    var ok = false;
    try {
      await _call(pipe, address, port);
      pipe._sendControl({'who': _card()});
      final answer = await pipe._control().timeout(const Duration(seconds: 8));
      ok = _learn(answer['who'], address);
    } catch (e) {
      trace('lan: no introduction from ${address.address}: $e');
    } finally {
      pipe._fail('Introduced');
    }
    if (_stopped) return;
    final wait = ok ? 3 : min(30, 2 << min(fails, 4));
    _asked[token] = (next: DateTime.now().add(Duration(seconds: wait)), fails: ok ? 0 : fails + 1);
  }

  /// Keeps who a device said it is. False when that makes no sense.
  bool _learn(Object? card, InternetAddress address) {
    if (_stopped || card is! Map<String, dynamic>) return false;
    final peer = card['p'], token = card['s'], port = card['port'];
    if (peer is! String || peer == _id || codeFromPeerId(peer) == null || !isDeviceId(token) || !_isPort(port)) return false;
    if (!_peers.containsKey(peer) && _peers.length >= 64) return false;
    _peers[peer] = _Peer(address, port as int, DateTime.now(), token as String, _text(card['n'], 60), _text(card['pl'], 60), isDeviceId(card['id']) ? card['id'] as String : null, card['h'] == true);
    _publish();
    return true;
  }

  static String _text(Object? v, int max) {
    final s = v is String ? v.trim() : '';
    return s.length > max ? s.substring(0, max) : s;
  }

  void _publish() {
    final list = [
      for (final e in _peers.entries)
        NearbyDevice(code: codeFromPeerId(e.key)!, name: e.value.name, platform: e.value.platform, id: e.value.id, local: true, hidden: e.value.hidden),
    ]..sort((a, b) => a.code.compareTo(b.code));
    if (listEquals(list, _last)) return;
    _last = list;
    _local.add(list);
  }

  // ---------- links ----------

  @override
  Pipe dial(String target) {
    final pipe = LanPipe._(sealer);
    final peer = _peers[target];
    final code = codeFromPeerId(target);
    if (peer == null || code == null || _stopped) {
      scheduleMicrotask(() => pipe._fail('Not on this network'));
      return pipe;
    }
    unawaited(_connect(pipe, peer, target, code));
    return pipe;
  }

  /// Connects and agrees the keys, the client side: the server's ECDH key and nonce, then this device's key. Everything
  /// after that is sealed. Returns what the proofs are tied to.
  Future<({String setup, String nonce})> _call(LanPipe pipe, InternetAddress address, int port) async {
    final socket = await Socket.connect(address, port, timeout: const Duration(seconds: 6));
    if (pipe._isClosed || _stopped) {
      socket.destroy();
      throw StateError('Closed');
    }
    pipe._attach(socket);
    _pipes.add(pipe);
    unawaited(pipe.closed.then((_) => _pipes.remove(pipe)));
    final hello = await pipe._control().timeout(const Duration(seconds: 8));
    final nonce = hello['n'], theirs = hello['e'];
    if (hello['v'] != 3 || nonce is! String || nonce.length < 16 || theirs is! String) throw StateError('Not a DropKiwi device');
    final mine = _Ecdh();
    final shared = mine.agree(theirs);
    final setup = _setupHash(theirs, mine.public, nonce);
    pipe._sendControl({'e': mine.public});
    pipe._secure(send: _derive(shared, 'c2s', setup), receive: _derive(shared, 's2c', setup));
    return (setup: setup, nonce: nonce);
  }

  /// The client side of a link: the keys ([_call]), then who calls whom with this device's proof, then the server's
  /// proof. See [_accept] for the other side.
  Future<void> _connect(LanPipe pipe, _Peer peer, String target, String code) async {
    try {
      final (:setup, :nonce) = await _call(pipe, peer.address, peer.port);
      final k = keys(code);
      pipe._sendControl({'from': _id, 'to': target, if (k.give != null) 'proof': makeLinkProof(k.give!, myCode, code, setup, nonce)});
      final ok = await pipe._control().timeout(const Duration(seconds: 8));
      if (ok['ok'] != true) throw StateError('${ok['why'] ?? 'Refused'}');
      // A saved device must prove it is the one this device saved, not something that took its code here.
      if (k.check != null && !checkLinkProof(k.check, ok['proof'], code, myCode, setup, nonce)) throw StateError('Could not prove it is $code');
      pipe._ready();
      trace('lan: linked to $code at ${peer.address.address}');
    } catch (e) {
      trace('lan: dial $code failed: $e');
      pipe._fail('$e');
    }
  }

  Future<void> _accept(Socket socket) async {
    final InternetAddress address;
    try {
      address = socket.remoteAddress;
    } catch (_) {
      return socket.destroy(); // It hung up already.
    }
    final pipe = LanPipe._(sealer).._attach(socket);
    _pipes.add(pipe);
    unawaited(pipe.closed.then((_) => _pipes.remove(pipe)));
    try {
      final nonce = base64Url.encode(List<int>.generate(18, (_) => _rand.nextInt(256)));
      final mine = _Ecdh();
      pipe._sendControl({'v': 3, 'n': nonce, 'e': mine.public});
      final theirs = (await pipe._control().timeout(const Duration(seconds: 8)))['e'];
      if (theirs is! String) throw StateError('No key');
      final shared = mine.agree(theirs);
      final setup = _setupHash(mine.public, theirs, nonce);
      pipe._secure(send: _derive(shared, 's2c', setup), receive: _derive(shared, 'c2s', setup));

      final hi = await pipe._control().timeout(const Duration(seconds: 8));
      if (hi.containsKey('who')) {
        // Only an introduction: the other side closes once it has the answer.
        _learn(hi['who'], address);
        pipe._sendControl({'who': _card()});
        await pipe.closed.timeout(const Duration(seconds: 3), onTimeout: () {});
        return pipe._fail('Introduced');
      }
      final from = hi['from'];
      final code = from is String ? codeFromPeerId(from) : null;
      if (code == null || hi['to'] != _id || from == _id) {
        pipe._sendControl({'ok': false, 'why': 'Wrong device'});
        throw StateError('Wrong device');
      }
      final k = keys(code);
      if (k.check != null && !checkLinkProof(k.check, hi['proof'], code, myCode, setup, nonce)) {
        pipe._sendControl({'ok': false, 'why': 'Could not prove it is $code'});
        throw StateError('Bad proof from $code');
      }
      pipe._sendControl({'ok': true, if (k.give != null) 'proof': makeLinkProof(k.give!, myCode, code, setup, nonce)});
      pipe._ready();
      trace('lan: $code linked in');
      _incoming.add((from as String, pipe));
    } catch (e) {
      trace('lan: refused a link: $e');
      // Let the answer go out before closing.
      await Future<void>.delayed(const Duration(milliseconds: 200));
      pipe._fail('$e');
    }
  }

  /// What both proofs cover: the server's ECDH key, the client's, and the server's nonce.
  static String _setupHash(String server, String client, String nonce) =>
      base64Url.encode(sha256.convert(utf8.encode('$server|$client|$nonce')).bytes).replaceAll('=', '');

  static Uint8List _derive(Uint8List shared, String label, String setup) =>
      Uint8List.fromList(Hmac(sha256, shared).convert(utf8.encode('dklan key|$label|$setup')).bytes);
}

final _rand = Random.secure();

/// A one-off P-256 key pair for one link.
class _Ecdh {
  _Ecdh() {
    final random = pc.FortunaRandom()..seed(pc.KeyParameter(Uint8List.fromList(List<int>.generate(32, (_) => _rand.nextInt(256)))));
    final gen = pc.ECKeyGenerator()..init(pc.ParametersWithRandom(pc.ECKeyGeneratorParameters(_curve), random));
    final pair = gen.generateKeyPair();
    _private = pair.privateKey;
    public = base64Url.encode(pair.publicKey.Q!.getEncoded(false));
  }

  static final _curve = pc.ECDomainParameters('prime256v1');
  late final pc.ECPrivateKey _private;
  late final String public;

  /// The shared secret with the other side's public key (32 bytes). Throws for anything that is not a point on the curve.
  Uint8List agree(String theirs) {
    final point = _curve.curve.decodePoint(base64Url.decode(theirs));
    if (point == null || point.isInfinity) throw StateError('Bad key');
    final s = (pc.ECDHBasicAgreement()..init(_private)).calculateAgreement(pc.ECPublicKey(point, _curve));
    final hex = s.toRadixString(16).padLeft(64, '0');
    return Uint8List.fromList([for (var i = 0; i < 64; i += 2) int.parse(hex.substring(i, i + 2), radix: 16)]);
  }
}

class _Peer {
  _Peer(this.address, this.port, this.seen, this.token, this.name, this.platform, this.id, this.hidden);
  final InternetAddress address;
  final int port;
  final DateTime seen;

  /// The random id its beacons carry now.
  final String token;
  final String name;
  final String platform;
  final String? id;
  final bool hidden;
  DateTime answered = DateTime.fromMillisecondsSinceEpoch(0);

  /// The same device, heard again.
  _Peer at(InternetAddress address, int port, DateTime seen) => _Peer(address, port, seen, token, name, platform, id, hidden)..answered = answered;
}

/// One local link: TCP, cut into frames of `[type:1][length:4][payload]`.
/// Types: 0 text (a control message of the data protocol), 1 file bytes, 2 keep-alive, 3 the two ECDH keys, 4 the rest
/// of the link set-up. Everything but type 3 is sealed (AES-256-GCM, one key and counter per direction).
class LanPipe implements Pipe {
  LanPipe._(this._sealer);
  final Sealer _sealer;

  static const _text = 0, _bytes = 1, _ping = 2, _keys = 3, _setup = 4;
  static const _maxFrame = 16 * 1024 * 1024;

  /// A peer that sends nothing for this long is gone (it sends a keep-alive every 4 s).
  static const _silence = Duration(seconds: 20);

  Socket? _socket;
  final _opened = Completer<void>();
  final _closed = Completer<void>();
  final _messages = StreamController<Object>();
  final _setups = <Completer<Map<String, dynamic>>>[];
  final _early = <Map<String, dynamic>>[];
  bool _isClosed = false;
  bool _isOpen = false;
  void Function()? _low;
  Timer? _keepAlive;
  DateTime _heard = DateTime.now();
  DateTime _said = DateTime.now();

  Uint8List? _sendKey, _receiveKey;

  /// Sealed frames that came in the same read as the other side's key, before the keys were in place.
  final _earlySealed = <(int, Uint8List)>[];

  /// Messages that came right behind the set-up's last answer: kept until that answer is checked.
  final _held = <Object>[];
  int _sendCount = 0, _receiveCount = 0;

  // Sealing runs on the platform, several frames at once; they go out (and come in) strictly in order.
  final _sealing = Queue<Future<Uint8List>>();
  final _opening = Queue<(int, Future<Uint8List>)>();
  bool _sealPump = false, _openPump = false;

  // Writing: frames wait here while the socket flushes (a socket must not be written to during a flush).
  final _queue = <Uint8List>[];
  int _buffered = 0;
  bool _writing = false;

  // Reading: one frame at a time.
  final _head = Uint8List(5);
  int _headLen = 0;
  Uint8List? _body;
  int _bodyLen = 0;
  int _type = 0;

  @override
  Future<void> get opened => _opened.future;
  @override
  Stream<Object> get messages => _messages.stream;
  @override
  Future<void> get closed => _closed.future;

  /// Bytes waiting to be sealed or sent.
  @override
  int get bufferedAmount => _buffered;
  @override
  int? get maxMessageSize => 256 * 1024;
  @override
  bool get answered => _isOpen;
  @override
  bool get direct => true;
  @override
  set onBufferedLow(void Function()? fn) => _low = fn;

  void _attach(Socket s) {
    _socket = s;
    try {
      s.setOption(SocketOption.tcpNoDelay, true);
    } catch (_) {}
    s.listen(_onData, onError: (_) => close(), onDone: close, cancelOnError: true);
    _keepAlive = Timer.periodic(const Duration(seconds: 4), (_) {
      final now = DateTime.now();
      if (now.difference(_heard) > _silence) {
        trace('lan: silent for ${_silence.inSeconds} s, closing');
        return close();
      }
      if (_isOpen && now.difference(_said) >= const Duration(seconds: 4)) _send(_ping, Uint8List(0));
    });
  }

  /// The keys are agreed: everything from here on is sealed. The link opens with [_ready].
  void _secure({required Uint8List send, required Uint8List receive}) {
    _sendKey = send;
    _receiveKey = receive;
    final early = List.of(_earlySealed);
    _earlySealed.clear();
    for (final (type, payload) in early) {
      _frameIn(type, payload);
    }
  }

  /// The set-up is done and the other side is who it should be.
  void _ready() {
    if (_isClosed) throw StateError('Closed');
    _isOpen = true;
    _held.forEach(_messages.add);
    _held.clear();
    if (!_opened.isCompleted) _opened.complete();
  }

  void _fail(String why) {
    if (!_opened.isCompleted) {
      _opened.completeError(StateError(why));
      // Nobody may listen to [opened] for a failed dial: do not let it surface as an uncaught error.
      _opened.future.ignore();
    }
    close();
  }

  Future<Map<String, dynamic>> _control() {
    if (_early.isNotEmpty) return Future.value(_early.removeAt(0));
    if (_isClosed) return Future.error(StateError('Closed'));
    final c = Completer<Map<String, dynamic>>();
    _setups.add(c);
    return c.future;
  }

  void _sendControl(Map<String, Object?> m) {
    final body = utf8.encode(jsonEncode(m));
    if (_sendKey != null) return _send(_setup, body);
    _buffered += 5 + body.length;
    _out(_frame(_keys, body));
  }

  @override
  void sendText(String text) {
    if (!_isOpen || _isClosed) throw StateError('closed');
    _send(_text, utf8.encode(text));
  }

  @override
  void sendBytes(Uint8List bytes) {
    if (!_isOpen || _isClosed) throw StateError('closed');
    _send(_bytes, bytes);
  }

  /// A sealed frame. Sealing starts at once; the frame goes out after every frame sent before it.
  void _send(int type, Uint8List payload) {
    final key = _sendKey;
    if (key == null || _isClosed) return;
    _said = DateTime.now();
    // Counted with the header and the tag, as it will be on the wire.
    _buffered += payload.length + 21;
    _sealing.add(_sealer.seal(key, _sendCount++, type, payload).then((c) => _frame(type, c)));
    if (!_sealPump) unawaited(_pumpSeals());
  }

  static Uint8List _frame(int type, List<int> body) {
    // One buffer per frame keeps the socket writes simple; copying 256 KB is cheap next to sealing it.
    final out = Uint8List(5 + body.length);
    out[0] = type;
    ByteData.sublistView(out).setUint32(1, body.length);
    out.setRange(5, out.length, body);
    return out;
  }

  Future<void> _pumpSeals() async {
    _sealPump = true;
    try {
      while (_sealing.isNotEmpty && !_isClosed) {
        final frame = await _sealing.first;
        if (_isClosed) break;
        _sealing.removeFirst();
        _out(frame);
      }
    } catch (e) {
      trace('lan: sealing failed: $e');
      close();
    } finally {
      _sealPump = false;
    }
  }

  void _out(Uint8List frame) {
    if (_isClosed) return;
    _queue.add(frame);
    if (!_writing) unawaited(_drain());
  }

  /// Tests only: holds each write a moment, so frames queued close together go out in one piece.
  @visibleForTesting
  static Duration debugBatch = Duration.zero;

  Future<void> _drain() async {
    final s = _socket;
    if (s == null) return;
    _writing = true;
    try {
      if (debugBatch > Duration.zero) await Future<void>.delayed(debugBatch);
      while (_queue.isNotEmpty && !_isClosed) {
        final batch = List.of(_queue);
        _queue.clear();
        var n = 0;
        if (debugBatch > Duration.zero) {
          final joined = BytesBuilder(copy: false);
          batch.forEach(joined.add);
          n = joined.length;
          s.add(joined.takeBytes());
        } else {
          for (final b in batch) {
            s.add(b);
            n += b.length;
          }
        }
        await s.flush();
        _buffered = max(0, _buffered - n);
        if (_buffered < 1024 * 1024) _low?.call();
      }
    } catch (_) {
      close();
    } finally {
      _writing = false;
    }
  }

  void _onData(Uint8List data) {
    _heard = DateTime.now();
    var i = 0;
    while (i < data.length && !_isClosed) {
      final body = _body;
      if (body == null) {
        final take = min(5 - _headLen, data.length - i);
        _head.setRange(_headLen, _headLen + take, data, i);
        _headLen += take;
        i += take;
        if (_headLen < 5) return;
        _headLen = 0;
        _type = _head[0];
        final len = ByteData.sublistView(_head).getUint32(1);
        // Before the keys are agreed only small set-up frames come; nobody unknown gets to make this allocate much.
        if (len > (_isOpen ? _maxFrame : 64 * 1024)) {
          trace('lan: frame of $len bytes, closing');
          return close();
        }
        if (data.length - i >= len) {
          // The whole frame is in this chunk: no copy.
          _frameIn(_type, Uint8List.sublistView(data, i, i + len));
          i += len;
        } else {
          _body = Uint8List(len);
          _bodyLen = 0;
        }
      } else {
        final take = min(body.length - _bodyLen, data.length - i);
        body.setRange(_bodyLen, _bodyLen + take, data, i);
        _bodyLen += take;
        i += take;
        if (_bodyLen == body.length) {
          _body = null;
          _frameIn(_type, body);
        }
      }
    }
  }

  void _controlIn(Uint8List payload) {
    Map<String, dynamic>? m;
    try {
      final j = jsonDecode(utf8.decode(payload));
      if (j is Map<String, dynamic>) m = j;
    } catch (_) {}
    if (m == null || _early.length >= 4) return close();
    if (_setups.isNotEmpty) {
      _setups.removeAt(0).complete(m);
    } else {
      _early.add(m);
    }
  }

  void _frameIn(int type, Uint8List payload) {
    if (type == _keys) {
      // Keys come only once, before anything sealed.
      if (_receiveKey != null) return close();
      return _controlIn(payload);
    }
    final key = _receiveKey;
    if (key == null) {
      // The other side sends sealed frames right behind its key: keep a few until the keys are agreed here too. Copied, as the read buffer they sit in is not kept.
      if (_earlySealed.length >= 16) return close();
      _earlySealed.add((type, Uint8List.fromList(payload)));
      return;
    }
    _opening.add((type, _sealer.open(key, _receiveCount++, type, payload)));
    if (!_openPump) unawaited(_pumpOpens());
  }

  Future<void> _pumpOpens() async {
    _openPump = true;
    try {
      while (_opening.isNotEmpty && !_isClosed) {
        final (type, future) = _opening.first;
        final plain = await future;
        if (_isClosed) break;
        _opening.removeFirst();
        if (type == _setup) {
          // Only before the link is open.
          if (_isOpen) return close();
          _controlIn(plain);
        } else if (type == _text || type == _bytes) {
          final Object m = type == _text ? utf8.decode(plain, allowMalformed: true) : plain;
          if (_isOpen) {
            _messages.add(m);
          } else {
            if (_held.length >= 16) return close();
            _held.add(m);
          }
        }
        // Keep-alives, or something newer: nothing to deliver.
      }
    } catch (e) {
      trace('lan: a frame failed its check: $e');
      close();
    } finally {
      _openPump = false;
    }
  }

  bool get isClosed => _isClosed;

  /// Tests only: puts raw bytes on the wire, as someone in between could.
  @visibleForTesting
  void debugRaw(Uint8List frame) => _out(frame);

  @override
  void close() {
    if (_isClosed) return;
    _isClosed = true;
    _isOpen = false;
    _keepAlive?.cancel();
    _queue.clear();
    for (final f in _sealing) {
      f.ignore();
    }
    _sealing.clear();
    for (final (_, f) in _opening) {
      f.ignore();
    }
    _opening.clear();
    _buffered = 0;
    for (final c in _setups) {
      c.completeError(StateError('Closed'));
    }
    _setups.clear();
    if (!_opened.isCompleted) {
      _opened.completeError(StateError('Closed'));
      _opened.future.ignore();
    }
    final s = _socket;
    if (s != null) {
      // A socket cannot be closed while it flushes: then it is simply cut.
      if (_writing) {
        s.destroy();
      } else {
        try {
          unawaited(s.close().timeout(const Duration(seconds: 2), onTimeout: () => s.destroy()).catchError((_) => s.destroy()));
        } catch (_) {
          s.destroy();
        }
      }
    }
    unawaited(_messages.close());
    if (!_closed.isCompleted) _closed.complete();
  }
}
