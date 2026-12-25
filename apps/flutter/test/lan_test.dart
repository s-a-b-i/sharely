import 'dart:async';
import 'dart:io';
import 'dart:math';
import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:cryptography/cryptography.dart' as cg;
import 'package:dropkiwi/core/codes.dart';
import 'package:dropkiwi/core/engine.dart';
import 'package:dropkiwi/core/identity.dart';
import 'package:dropkiwi/core/models.dart';
import 'package:dropkiwi/core/ports.dart';
import 'package:dropkiwi/net/hybrid.dart';
import 'package:dropkiwi/net/lan.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

/// AES-256-GCM of "DropKiwi" with key bytes 0..31, nonce 00000000 0000000000000007, AAD 01: from javax.crypto.
const javaVector = 'pB98b1x+KZMxRsJuZg/ldvtiBPb/AZHc';

Future<void> until(bool Function() ok, {Duration timeout = const Duration(seconds: 15), String Function()? state}) async {
  final end = DateTime.now().add(timeout);
  while (!ok()) {
    if (DateTime.now().isAfter(end)) throw TimeoutException('condition not met${state == null ? '' : ': ${state()}'}');
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
}

final _ports = Random();
int freePort() => 41000 + _ports.nextInt(8000);

/// One device on the local network, with keys the test can set.
class Lan {
  Lan(this.code, {int? port, this.targets, Sealer? sealer})
      : port = port ?? freePort(),
        sealer = sealer ?? FakeSealer();
  final String code;
  final int port;
  final Sealer sealer;
  final List<(InternetAddress, int)>? targets;
  final store = MemStore();
  LinkKeys keysFor = (give: null, check: null);
  bool hidden = false;
  String? name;
  late final net = LanNetwork(
    store: store,
    me: () => (name: name ?? 'Device $code', platform: 'test', id: 'id-$code-0123456789', hidden: hidden),
    keys: (_) => keysFor,
    sealer: sealer,
    discoveryPort: port,
    beaconTargets: targets ?? const [],
    beaconEvery: const Duration(milliseconds: 300),
  );
  Future<void> start() => net.start(peerId(code));
}

/// Two devices that hear each other's beacons on this computer.
Future<(Lan, Lan)> pair({bool start = true, Sealer Function()? sealer}) async {
  final pa = freePort(), pb = pa + 1;
  final a = Lan('AAAA2222', port: pa, targets: [(InternetAddress.loopbackIPv4, pb)], sealer: sealer?.call());
  final b = Lan('BBBB3333', port: pb, targets: [(InternetAddress.loopbackIPv4, pa)], sealer: sealer?.call());
  if (start) {
    await a.start();
    await b.start();
    await until(() => a.net.has(peerId(b.code)) && b.net.has(peerId(a.code)));
  }
  return (a, b);
}

/// The internet is down: the signalling server never answers.
class DeadNet implements Network {
  final _events = StreamController<NetEvent>.broadcast();
  @override
  Stream<NetEvent> get events => _events.stream;
  @override
  Stream<(String, Pipe)> get incoming => const Stream.empty();
  @override
  Stream<String> get unavailable => const Stream.empty();
  @override
  Future<void> start(String id, [String token = '']) async => scheduleMicrotask(() => _events.add(const NetEvent(NetStatus.offline, 'No internet')));
  @override
  Pipe dial(String id) {
    final (mine, _) = MemPipe.pair();
    scheduleMicrotask(mine.close);
    return mine;
  }

  @override
  Future<void> stop() async {}
}

/// Not encryption: copies the bytes and adds a 16-byte tag made of the counter and type, and checks it on open. Fast,
/// so big tests run in seconds, and strict about the counter and type, as AES-GCM is.
class FakeSealer implements Sealer {
  int tampered = 0;
  Uint8List _tag(int counter, int type) {
    final t = Uint8List(16);
    ByteData.sublistView(t).setInt64(0, counter);
    t[8] = type;
    t[15] = 0xdc;
    return t;
  }

  @override
  Future<Uint8List> seal(Uint8List key, int counter, int type, Uint8List data) async {
    final out = Uint8List(data.length + 16)..setRange(0, data.length, data);
    out.setRange(data.length, out.length, _tag(counter, type));
    return out;
  }

  @override
  Future<Uint8List> open(Uint8List key, int counter, int type, Uint8List data) async {
    if (data.length < 16) throw StateError('short');
    final tag = Uint8List.sublistView(data, data.length - 16);
    if (!listEquals(tag, _tag(counter, type))) {
      tampered++;
      throw StateError('tampered');
    }
    return Uint8List.fromList(Uint8List.sublistView(data, 0, data.length - 16));
  }
}

/// Real AES-256-GCM in Dart, with the layout Android's sealer uses (Local.kt): too slow for big tests.
class GcmSealer implements Sealer {
  final _gcm = cg.AesGcm.with256bits();
  static List<int> nonce(int counter) {
    final n = Uint8List(12);
    ByteData.sublistView(n).setInt64(4, counter);
    return n;
  }

  @override
  Future<Uint8List> seal(Uint8List key, int counter, int type, Uint8List data) async {
    final box = await _gcm.encrypt(data, secretKey: cg.SecretKey(key), nonce: nonce(counter), aad: [type]);
    return Uint8List.fromList([...box.cipherText, ...box.mac.bytes]);
  }

  @override
  Future<Uint8List> open(Uint8List key, int counter, int type, Uint8List data) async {
    final box = cg.SecretBox(data.sublist(0, data.length - 16), nonce: nonce(counter), mac: cg.Mac(data.sublist(data.length - 16)));
    return Uint8List.fromList(await _gcm.decrypt(box, secretKey: cg.SecretKey(key), aad: [type]));
  }
}

Uint8List noise(int n, int seed) {
  final r = Random(seed);
  final out = Uint8List(n);
  for (var i = 0; i < n; i += 4096) {
    final s = r.nextInt(256);
    for (var j = i; j < i + 4096 && j < n; j++) {
      out[j] = (s + j * 13) & 255;
    }
  }
  return out;
}

void main() {
  group('local link', () {
    test('devices find each other with name, platform, id and the hidden flag', () async {
      final (a, b) = await pair(start: false);
      b.hidden = true;
      final seen = <List<NearbyDevice>>[];
      a.net.local.listen(seen.add);
      await a.start();
      await b.start();
      await until(() => seen.isNotEmpty && seen.last.isNotEmpty);
      final d = seen.last.single;
      expect(d.code, 'BBBB3333');
      expect(d.name, 'Device BBBB3333');
      expect(d.platform, 'test');
      expect(d.id, 'id-BBBB3333-0123456789');
      expect(d.local, isTrue);
      expect(d.hidden, isTrue);
      // Gone: forgotten after a few silent seconds.
      await b.net.stop();
      await until(() => seen.last.isEmpty, timeout: const Duration(seconds: 12));
      expect(a.net.has(peerId('BBBB3333')), isFalse);
      await a.net.stop();
    });

    test('nothing on the wire says who a device is: not in beacons, introductions or link set-ups', () async {
      // B's beacons come to this socket; they are passed on to A with the port of a relay that records every byte.
      final ear = await RawDatagramSocket.bind(InternetAddress.loopbackIPv4, 0);
      final a = Lan('AAAA2222', sealer: GcmSealer());
      final b = Lan('BBBB3333', targets: [(InternetAddress.loopbackIPv4, ear.port)], sealer: GcmSealer());
      final kA = newKey(), kB = newKey();
      a.keysFor = (give: kA, check: kB);
      b.keysFor = (give: kB, check: kA);
      final wire = BytesBuilder(), beacons = <Map<String, dynamic>>[];
      var relayed = 0;
      final relay = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
      relay.listen((near) async {
        relayed++;
        final far = await Socket.connect(InternetAddress.loopbackIPv4, b.net.port);
        void pass(Socket from, Socket to) => from.listen((d) {
              wire.add(d);
              to.add(d);
            }, onDone: to.destroy, onError: (_) => to.destroy());
        pass(near, far);
        pass(far, near);
      });
      await a.start();
      await b.start();
      ear.listen((e) {
        final d = e == RawSocketEvent.read ? ear.receive() : null;
        if (d == null) return;
        wire.add(d.data);
        final m = jsonDecode(utf8.decode(d.data)) as Map<String, dynamic>;
        beacons.add(m);
        ear.send(utf8.encode(jsonEncode({...m, 'port': relay.port})), InternetAddress.loopbackIPv4, a.net.discovery);
      });
      await until(() => a.net.has(peerId('BBBB3333')) && b.net.has(peerId('AAAA2222')));
      expect(a.net.around.single.name, 'Device BBBB3333');
      expect(relayed, 1);
      // The next beacon points A at the relay for links too.
      final n = beacons.length;
      await until(() => beacons.length >= n + 2);
      final inbound = Completer<(String, Pipe)>();
      b.net.incoming.listen(inbound.complete);
      final p = a.net.dial(peerId('BBBB3333'));
      await p.opened;
      final (_, q) = await inbound.future;
      final got = <Object>[];
      q.messages.listen(got.add);
      p.sendText('a private message');
      await until(() => got.isNotEmpty);
      expect(got, ['a private message']);
      expect(relayed, 2, reason: 'the link went through the relay as well');

      for (final m in beacons) {
        expect(m.keys.toSet(), {'dk', 's', 'port'});
      }
      final seen = latin1.decode(wire.toBytes()).toLowerCase();
      expect(seen, contains('"dk":2')); // the recording works
      expect(seen, contains('"v":3'));
      for (final secret in ['aaaa2222', 'bbbb3333', 'hopdrop', 'device ', '"test"', 'id-', 'proof', 'private']) {
        expect(seen, isNot(contains(secret)), reason: '"$secret" was readable on the network');
      }
      p.close();
      await a.net.stop();
      await b.net.stop();
      await relay.close();
      ear.close();
    });

    test('a new name reaches the others, and each start uses another beacon id', () async {
      final (a, b) = await pair();
      b.name = 'Renamed';
      b.hidden = true;
      await until(() => a.net.around.length == 1 && a.net.around.single.name == 'Renamed' && a.net.around.single.hidden);

      final ear = await RawDatagramSocket.bind(InternetAddress.loopbackIPv4, 0);
      final ids = <String>{};
      ear.listen((e) {
        final d = e == RawSocketEvent.read ? ear.receive() : null;
        if (d != null) ids.add((jsonDecode(utf8.decode(d.data)) as Map)['s'] as String);
      });
      final c = Lan('CCCC4444', targets: [(InternetAddress.loopbackIPv4, ear.port)]);
      await c.start();
      await until(() => ids.length == 1);
      await c.net.stop();
      await c.start();
      await until(() => ids.length == 2);
      await c.net.stop();
      await a.net.stop();
      await b.net.stop();
      ear.close();
    });

    test('made-up beacons: garbage is ignored, and a dead port does not stop real devices being found', () async {
      final (a, b) = await pair(start: false);
      await a.start();
      final out = await RawDatagramSocket.bind(InternetAddress.loopbackIPv4, 0);
      for (final m in ['x', '[]', '{"dk":2}', '{"dk":2,"s":"short","port":5}', '{"dk":2,"s":"${newDeviceId()}","port":99999}', '{"dk":1,"p":"hopdrop-v1-cccc4444","port":5,"n":"Old"}']) {
        out.send(utf8.encode(m), InternetAddress.loopbackIPv4, a.port);
      }
      for (var i = 0; i < 20; i++) {
        out.send(utf8.encode('{"dk":2,"s":"${newDeviceId()}","port":1}'), InternetAddress.loopbackIPv4, a.port);
      }
      await b.start();
      await until(() => a.net.has(peerId('BBBB3333')) && b.net.has(peerId('AAAA2222')));
      expect(a.net.around.map((d) => d.code), ['BBBB3333']);
      await a.net.stop();
      await b.net.stop();
      out.close();
    });

    test('a device found through a QR code: beacons go straight to it, and it answers back', () async {
      final a = Lan('AAAA2222'); // sends nowhere on its own
      final b = Lan('BBBB3333');
      await a.start();
      await b.start();
      await Future<void>.delayed(const Duration(milliseconds: 500));
      expect(a.net.has(peerId('BBBB3333')), isFalse);
      a.net.reach(['127.0.0.1'], b.net.discovery);
      await until(() => a.net.has(peerId('BBBB3333')) && b.net.has(peerId('AAAA2222')));
      await a.net.stop();
      await b.net.stop();
    });

    test('a new device: encrypted link, text and file bytes both ways, unchanged', () async {
      final (a, b) = await pair();
      final inbound = Completer<(String, Pipe)>();
      b.net.incoming.listen(inbound.complete);
      final pa = a.net.dial(peerId('BBBB3333'));
      expect(pa.direct, isTrue);
      await pa.opened;
      final (from, pb) = await inbound.future;
      expect(from, peerId('AAAA2222'));
      await pb.opened;

      final gotB = <Object>[];
      final gotA = <Object>[];
      pb.messages.listen(gotB.add);
      pa.messages.listen(gotA.add);
      final data = noise(3 * 1024 * 1024 + 17, 1);
      pa.sendText('{"t":"hello"}');
      for (var p = 0; p < data.length; p += 256 * 1024) {
        pa.sendBytes(Uint8List.sublistView(data, p, min(p + 256 * 1024, data.length)));
      }
      pa.sendText('ünïcode ✓');
      pb.sendText('back');
      pb.sendBytes(Uint8List(0));
      await until(() => gotB.length == 2 + (data.length / (256 * 1024)).ceil() && gotA.length == 2);
      expect(gotB.first, '{"t":"hello"}');
      expect(gotB.last, 'ünïcode ✓');
      final joined = BytesBuilder();
      for (final m in gotB.whereType<Uint8List>()) {
        joined.add(m);
      }
      expect(sha256.convert(joined.takeBytes()), sha256.convert(data));
      expect(gotA, ['back', isA<Uint8List>().having((b) => b.length, 'length', 0)]);

      // Closing one end closes the other.
      pa.close();
      await pb.closed.timeout(const Duration(seconds: 5));
      await a.net.stop();
      await b.net.stop();
    });

    test('frames sent right behind the set-up answer, in the same read, are not lost', () async {
      final (a, b) = await pair();
      b.net.incoming.listen((e) => e.$2.sendText('first')); // at once, while "ok" is still queued
      LanPipe.debugBatch = const Duration(milliseconds: 60);
      try {
        final pa = a.net.dial(peerId('BBBB3333'));
        final got = <Object>[];
        pa.messages.listen(got.add);
        await pa.opened;
        await until(() => got.isNotEmpty || (pa as LanPipe).isClosed);
        expect(got, ['first']);
        pa.close();
      } finally {
        LanPipe.debugBatch = Duration.zero;
      }
      await a.net.stop();
      await b.net.stop();
    });

    test('saved devices prove themselves both ways', () async {
      final (a, b) = await pair();
      final kA = newKey(), kB = newKey(); // kA: A gave it to B; kB: B gave it to A
      a.keysFor = (give: kA, check: kB);
      b.keysFor = (give: kB, check: kA);
      final inbound = Completer<(String, Pipe)>();
      b.net.incoming.listen(inbound.complete);
      final p = a.net.dial(peerId('BBBB3333'));
      await p.opened;
      await inbound.future;
      p.close();
      await a.net.stop();
      await b.net.stop();
    });

    test('a saved device with the wrong key, or none, is refused (each side checks)', () async {
      final (a, b) = await pair();
      var inbound = 0;
      b.net.incoming.listen((_) => inbound++);

      // B checks A, A proves with a key B does not know.
      a.keysFor = (give: newKey(), check: null);
      b.keysFor = (give: null, check: newKey());
      await expectLater(a.net.dial(peerId('BBBB3333')).opened, throwsA(isA<StateError>()));

      // B checks A, A sends no proof at all.
      a.keysFor = (give: null, check: null);
      await expectLater(a.net.dial(peerId('BBBB3333')).opened, throwsA(isA<StateError>()));

      // A checks B, B cannot prove itself.
      b.keysFor = (give: null, check: null);
      a.keysFor = (give: null, check: newKey());
      await expectLater(a.net.dial(peerId('BBBB3333')).opened, throwsA(isA<StateError>()));
      await Future<void>.delayed(const Duration(milliseconds: 300));
      expect(inbound, 1, reason: 'only the last one reaches B (B had nothing to check), and A then drops it');

      // A device that was never heard here cannot be dialled.
      await expectLater(a.net.dial(peerId('CCCC4444')).opened, throwsA(isA<StateError>()));
      await a.net.stop();
      await b.net.stop();
    });

    test('a proof is tied to the set-up (both ECDH keys) and the nonce', () {
      final k = newKey();
      final p = makeLinkProof(k, 'AAAA2222', 'BBBB3333', 'setup1', 'n1');
      expect(checkLinkProof(k, p, 'AAAA2222', 'BBBB3333', 'setup1', 'n1'), isTrue);
      expect(checkLinkProof(k, p, 'AAAA2222', 'BBBB3333', 'setup2', 'n1'), isFalse);
      expect(checkLinkProof(k, p, 'AAAA2222', 'BBBB3333', 'setup1', 'n2'), isFalse);
      expect(checkLinkProof(k, p, 'BBBB3333', 'AAAA2222', 'setup1', 'n1'), isFalse);
      expect(checkLinkProof(newKey(), p, 'AAAA2222', 'BBBB3333', 'setup1', 'n1'), isFalse);
      expect(checkLinkProof(k, null, 'AAAA2222', 'BBBB3333', 'setup1', 'n1'), isFalse);
    });

    test('real AES-GCM: the same frames as Android makes, and a changed frame closes the link', () async {
      // Known answer, made with Java's AES/GCM/NoPadding as Local.kt uses it (key 0..31, counter 7, type 1, "DropKiwi").
      final key = Uint8List.fromList(List.generate(32, (i) => i));
      final sealed = await GcmSealer().seal(key, 7, 1, Uint8List.fromList('DropKiwi'.codeUnits));
      expect(base64.encode(sealed), javaVector);
      expect(String.fromCharCodes(await GcmSealer().open(key, 7, 1, sealed)), 'DropKiwi');
      await expectLater(GcmSealer().open(key, 8, 1, sealed), throwsA(anything)); // another counter
      await expectLater(GcmSealer().open(key, 7, 0, sealed), throwsA(anything)); // another type

      final (a, b) = await pair(sealer: GcmSealer.new);
      final inbound = Completer<(String, Pipe)>();
      b.net.incoming.listen(inbound.complete);
      final pa = a.net.dial(peerId('BBBB3333'));
      await pa.opened;
      final (_, pb) = await inbound.future;
      final got = <Object>[];
      pb.messages.listen(got.add);
      final data = noise(300 * 1024, 5);
      pa.sendText('hi');
      pa.sendBytes(data);
      await until(() => got.length == 2);
      expect(got.first, 'hi');
      expect(got.last, data);
      pa.close();
      await a.net.stop();
      await b.net.stop();
    });

    test('a frame that fails its check closes the link', () async {
      final (a, b) = await pair();
      final inbound = Completer<(String, Pipe)>();
      b.net.incoming.listen(inbound.complete);
      final pa = a.net.dial(peerId('BBBB3333'));
      await pa.opened;
      final (_, pb) = await inbound.future;
      // A's next frame is sealed with a counter B does not expect, as a replayed or injected frame would be.
      final bad = await a.sealer.seal(Uint8List(32), 99, 0, Uint8List.fromList('x'.codeUnits));
      final frame = Uint8List(5 + bad.length);
      frame[0] = 0;
      ByteData.sublistView(frame).setUint32(1, bad.length);
      frame.setRange(5, frame.length, bad);
      (pa as LanPipe).debugRaw(frame);
      await pb.closed.timeout(const Duration(seconds: 5));
      expect((b.sealer as FakeSealer).tampered, 1);
      await a.net.stop();
      await b.net.stop();
    });

    test('speed: 256 MB over the local link, with its buffer kept small', () async {
      final (a, b) = await pair();
      final inbound = Completer<(String, Pipe)>();
      b.net.incoming.listen(inbound.complete);
      final pa = a.net.dial(peerId('BBBB3333'));
      await pa.opened;
      final (_, pb) = await inbound.future;
      var got = 0;
      pb.messages.listen((m) => got += m is Uint8List ? m.length : 0);
      final chunk = noise(256 * 1024, 2);
      const total = 256 * 1024 * 1024;
      var room = Completer<void>();
      pa.onBufferedLow = () {
        if (!room.isCompleted) room.complete();
      };
      var maxBuffered = 0;
      final watch = Stopwatch()..start();
      for (var sent = 0; sent < total; sent += chunk.length) {
        while (pa.bufferedAmount > 6 * 1024 * 1024) {
          room = Completer<void>();
          await room.future.timeout(const Duration(seconds: 5));
        }
        pa.sendBytes(chunk);
        maxBuffered = max(maxBuffered, pa.bufferedAmount);
      }
      await until(() => got == total, timeout: const Duration(seconds: 60));
      watch.stop();
      final mbs = total / 1024 / 1024 / (watch.elapsedMilliseconds / 1000);
      // ignore: avoid_print
      print('local link: 256 MB in ${watch.elapsedMilliseconds} ms = ${mbs.toStringAsFixed(0)} MB/s (framing only, test sealer, loopback)');
      expect(maxBuffered, lessThan(7 * 1024 * 1024));
      pa.close();
      await a.net.stop();
      await b.net.stop();
    }, timeout: const Timeout(Duration(minutes: 2)));
  });

  group('hotspot QR code', () {
    const h = (ssid: 'DIRECT-dk-Pixel', pass: 'q8w7e6r5t4y3', security: 2, addresses: ['192.168.49.1', '10.0.0.12'], port: 47811);
    test('carries the code and the hotspot, and reads back the same', () {
      final link = hotspotLink(defaultSite, 'K7QM2XPA', h);
      expect(link, startsWith('https://dropkiwi.vercel.app/#c=K7QM2XPA&w='));
      expect(normalizeCode(link), 'K7QM2XPA');
      expect(siteOf(link), defaultSite);
      final back = hotspotOf(link)!;
      expect(back.ssid, h.ssid);
      expect(back.pass, h.pass);
      expect(back.security, 2);
      expect(back.addresses, h.addresses);
      expect(back.port, 47811);
    });
    test('an ordinary invite link, or a broken one, has no hotspot', () {
      expect(hotspotOf('https://dropkiwi.vercel.app/#c=K7QM2XPA'), isNull);
      expect(hotspotOf('https://dropkiwi.vercel.app/#c=K7QM2XPA&w=%%%'), isNull);
      expect(hotspotOf('https://dropkiwi.vercel.app/#c=K7QM2XPA&w=bm90IGpzb24'), isNull);
      // Addresses that are not IPv4 are dropped; a bad port spoils it.
      final odd = hotspotLink(defaultSite, 'K7QM2XPA', (ssid: 'x', pass: 'p', security: 1, addresses: ['evil.example', '192.168.1.4'], port: 1));
      expect(hotspotOf(odd)!.addresses, ['192.168.1.4']);
      final bad = hotspotLink(defaultSite, 'K7QM2XPA', (ssid: 'x', pass: 'p', security: 1, addresses: const [], port: 70000));
      expect(hotspotOf(bad), isNull);
    });
  });

  group('engines over the local link', () {
    Future<Engine> engine(String code, Network network, {MemFiles? files}) async {
      final store = MemStore()
        ..map['code'] = code
        ..map['name'] = 'Phone $code';
      final e = Engine(network: network, store: store, files: files ?? MemFiles(), platform: 'DropKiwi app on Android');
      return e;
    }

    test('no internet: pair, send 64 MB, then link again with proofs', () async {
      final pa = freePort(), pb = pa + 1;
      late Engine ea, eb;
      LanNetwork lan(String code, int port, int other) => LanNetwork(
            store: MemStore(),
            sealer: FakeSealer(),
            me: () => (name: 'Phone $code', platform: 'DropKiwi app on Android', id: 'id-$code-0123456789', hidden: false),
            keys: (c) => (code == 'AAAA2222' ? ea : eb).linkKeys(c),
            discoveryPort: port,
            beaconTargets: [(InternetAddress.loopbackIPv4, other)],
            beaconEvery: const Duration(milliseconds: 300),
          );
      final filesB = MemFiles();
      final la = lan('AAAA2222', pa, pb), lb = lan('BBBB3333', pb, pa);
      ea = await engine('AAAA2222', HybridNetwork(DeadNet(), la));
      eb = await engine('BBBB3333', HybridNetwork(DeadNet(), lb), files: filesB);
      await ea.start();
      await eb.start();
      await until(() => ea.me.status == MeStatus.online && eb.me.status == MeStatus.online);
      expect(ea.me.localOnly, isTrue);
      await until(() => ea.nearby.any((n) => n.code == 'BBBB3333' && n.local));

      ea.addDevice('BBBB3333');
      eb.addDevice('AAAA2222');
      await until(() => ea.devices['BBBB3333']?.linked == true && eb.devices['AAAA2222']?.linked == true);
      expect(ea.isDirect('BBBB3333'), isTrue);
      // Saved both ways: the keys for proofs have been swapped.
      await until(() => ea.linkKeys('BBBB3333').check != null && eb.linkKeys('AAAA2222').check != null);

      final data = noise(64 * 1024 * 1024, 3);
      final watch = Stopwatch()..start();
      final id = ea.sendFiles('BBBB3333', [BytesItem('big.bin', data)]);
      await until(() => ea.transfers[id]?.status == Status.done, timeout: const Duration(seconds: 60), state: () => '${ea.transfers[id]?.status} ${ea.transfers[id]?.error}');
      watch.stop();
      // ignore: avoid_print
      print('engine to engine, no internet: 64 MB in ${watch.elapsedMilliseconds} ms');
      expect(sha256.convert(filesB.saved['big.bin']!), sha256.convert(data));

      // The link drops (Wi-Fi blip): the devices find each other again and link with proofs.
      await la.stop();
      await until(() => ea.devices['BBBB3333']?.linked != true);
      await la.start(peerId('AAAA2222'));
      await until(() => ea.devices['BBBB3333']?.linked == true && eb.devices['AAAA2222']?.linked == true, timeout: const Duration(seconds: 30));
      expect(ea.isDirect('BBBB3333'), isTrue);
      await ea.stop();
      await eb.stop();
    }, timeout: const Timeout(Duration(minutes: 2)));

    test('linked over the internet first: moves to the local link once they hear each other', () async {
      final hub = MemHub();
      late Engine ea, eb;
      LanNetwork lan(String code) => LanNetwork(
            store: MemStore(),
            sealer: FakeSealer(),
            me: () => (name: 'Phone $code', platform: 'DropKiwi app on Android', id: 'id-$code-0123456789', hidden: false),
            keys: (c) => (code == 'AAAA2222' ? ea : eb).linkKeys(c),
            discoveryPort: freePort(),
            beaconTargets: const [], // they do not hear each other yet
            beaconEvery: const Duration(milliseconds: 300),
          );
      final la = lan('AAAA2222'), lb = lan('BBBB3333');
      ea = await engine('AAAA2222', HybridNetwork(MemNetwork(hub), la));
      eb = await engine('BBBB3333', HybridNetwork(MemNetwork(hub), lb));
      await ea.start();
      await eb.start();
      await until(() => ea.me.status == MeStatus.online && eb.me.status == MeStatus.online);
      expect(ea.me.localOnly, isFalse);
      ea.addDevice('BBBB3333');
      eb.addDevice('AAAA2222');
      await until(() => ea.devices['BBBB3333']?.linked == true && eb.devices['AAAA2222']?.linked == true);
      expect(ea.isDirect('BBBB3333'), isFalse);

      la.reach(['127.0.0.1'], lb.discovery);
      await until(() => ea.isDirect('BBBB3333') && eb.isDirect('AAAA2222'), timeout: const Duration(seconds: 20));
      expect(ea.devices['BBBB3333']!.linked, isTrue);
      // And it still sends.
      final id = ea.sendFiles('BBBB3333', [BytesItem('a.txt', noise(1000, 4))]);
      await until(() => ea.transfers[id]?.status == Status.done);
      await ea.stop();
      await eb.stop();
    });
  });
}
