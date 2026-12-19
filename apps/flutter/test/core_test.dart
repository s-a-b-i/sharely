import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dropkiwi/core/codes.dart';
import 'package:dropkiwi/core/engine.dart';
import 'package:dropkiwi/core/models.dart';
import 'package:dropkiwi/core/protocol.dart';
import 'package:dropkiwi/core/safe.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

Uint8List bytes(int n, int seed) => Uint8List.fromList(List.generate(n, (i) => (i * 31 + seed) & 0xff));

Future<void> until(bool Function() ok, {Duration timeout = const Duration(seconds: 10), String Function()? state}) async {
  final end = DateTime.now().add(timeout);
  while (!ok()) {
    if (DateTime.now().isAfter(end)) throw TimeoutException('condition not met${state == null ? '' : ': ${state()}'}');
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
}

class Dev {
  Dev(this.hub, String code, String name) {
    store.map['code'] = code;
    store.map['name'] = name;
    engine = Engine(network: net, store: store, files: files, platform: 'test');
  }
  final MemHub hub;
  late final net = MemNetwork(hub);
  final store = MemStore();
  final files = MemFiles();
  late final Engine engine;
  final events = <EngineEvent>[];
  Future<void> start() async {
    engine.events.listen(events.add);
    await engine.start();
    await until(() => engine.me.status == MeStatus.online);
  }
}

void main() {
  group('codes', () {
    test('normalize accepts typed and linked codes the same way the website does', () {
      expect(normalizeCode('k7qm-2xpa'), 'K7QM2XPA');
      expect(normalizeCode(' K7QM 2XPA '), 'K7QM2XPA');
      expect(normalizeCode('https://share-ly.netlify.app/#c=K7QM2XPA&k=abcdef1234'), 'K7QM2XPA');
      // O becomes 0, which is not in the alphabet, so a code with O is rejected (same as the website).
      expect(normalizeCode('K7QO2XPA'), isNull);
      expect(normalizeCode('K7QM2XP'), isNull);
      expect(normalizeCode('K7QM2XPU'), isNull);
    });
    test('new codes use only the alphabet', () {
      for (var i = 0; i < 200; i++) {
        final c = newCode();
        expect(c.length, 8);
        expect(normalizeCode(c), c);
      }
    });
    test('peer ids and links', () {
      expect(peerId('K7QM2XPA'), 'hopdrop-v1-k7qm2xpa');
      expect(codeFromPeerId('hopdrop-v1-k7qm2xpa'), 'K7QM2XPA');
      expect(codeFromPeerId('other'), isNull);
      expect(formatCode('K7QM2XPA'), 'K7QM-2XPA');
      expect(inviteLink('https://share-ly.netlify.app/', 'K7QM2XPA'), 'https://share-ly.netlify.app/#c=K7QM2XPA');
      expect(inviteLink('share-ly.netlify.app', 'K7QM2XPA'), isNull);
      expect(qrText('https://a.b', 'K7QM2XPA', 'abcdef123456'), 'https://a.b#c=K7QM2XPA&k=abcdef123456');
      expect(keyOf('https://a.b#c=K7QM2XPA&k=abcdef123456'), 'abcdef123456');
      expect(keyOf('https://a.b#c=K7QM2XPA'), isNull);
    });
  });

  group('protocol helpers', () {
    test('frame size bounds', () {
      expect(frameSize(null), 64 * 1024);
      expect(frameSize(1000), 16 * 1024);
      expect(frameSize(1 << 30), 256 * 1024);
      expect(frameSize(100000), 100000);
    });
    test('parseMsg ignores junk', () {
      expect(parseMsg('nope'), isNull);
      expect(parseMsg('[1]'), isNull);
      expect(parseMsg('{"x":1}'), isNull);
      expect(parseMsg('{"t":"bye"}'), {'t': 'bye'});
    });
    test('encodeMsg drops nulls', () {
      expect(jsonDecode(encodeMsg({'t': 'hello', 'key': null, 'v': 1})), {'t': 'hello', 'v': 1});
    });
    test('parseIce', () {
      expect(parseIce('stun:a:1\nturn:b:2|u|p\nhttp://x\n'), [
        {'urls': 'stun:a:1'},
        {'urls': 'turn:b:2', 'username': 'u', 'credential': 'p'},
      ]);
    });
  });

  group('safe names', () {
    test('segments', () {
      expect(safeSegment('a/b'), 'a_b');
      expect(safeSegment('..'), 'file');
      expect(safeSegment(' .hidden. '), 'hidden');
      expect(safeSegment('con.txt'), '_con.txt');
      expect(safeSegment('x:y*z?.png'), 'x_y_z_.png');
      final long = '${'a' * 200}.jpg';
      expect(safeSegment(long).length, 120);
      expect(safeSegment(long).endsWith('.jpg'), isTrue);
    });
    test('paths drop traversal', () {
      expect(safePath('../../etc/passwd'), ['etc', 'passwd']);
      expect(safePath(r'Holiday\Day 1/./x'), ['Holiday', 'Day 1', 'x']);
      expect(safePath(''), isEmpty);
    });
  });

  group('engine', () {
    late MemHub hub;
    late Dev a, b;
    setUp(() async {
      MemPipe.frameDelay = Duration.zero;
      hub = MemHub();
      a = Dev(hub, 'AAAA2222', 'Phone A');
      b = Dev(hub, 'BBBB3333', 'Laptop B');
      await a.start();
      await b.start();
    });
    tearDown(() async {
      await a.engine.stop();
      await b.engine.stop();
    });

    test('pairing by code: the other side is asked, then both know each other', () async {
      a.engine.addDevice('bbbb-3333');
      await until(() => b.engine.devices['AAAA2222']?.name == 'Phone A');
      expect(b.events.where((e) => e.type == 'pair').length, 1);
      expect(b.engine.devices['AAAA2222']!.paired, isFalse);
      await until(() => a.engine.devices['BBBB3333']!.name == 'Laptop B');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.pairedBack);
      expect(b.engine.devices['AAAA2222']!.paired, isTrue);
    });

    test('QR key connects without asking and is used up', () async {
      final key = b.engine.me.key;
      a.engine.addDevice('BBBB3333', key: key);
      await until(() => b.engine.devices['AAAA2222']?.paired ?? false);
      expect(b.events.where((e) => e.type == 'pair'), isEmpty);
      expect(b.engine.me.key, isNot(key));
    });

    test('files from a saved device arrive byte for byte, folders kept, multi-frame', () async {
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.pairedBack && b.engine.devices['AAAA2222']!.pairedBack);
      final big = bytes(3 * 1024 * 1024 + 123, 7); // several frames and two acks
      final small = bytes(10, 1);
      final empty = Uint8List(0);
      final id = a.engine.sendFiles('BBBB3333', [
        BytesItem('big.bin', big, dir: 'Holiday/Day 1'),
        BytesItem('small.txt', small),
        BytesItem('empty.txt', empty),
      ]);
      await until(() => a.engine.transfers[id]!.status == Status.done && b.engine.transfers[id]?.status == Status.done);
      expect(b.files.saved['Holiday/Day 1/big.bin'], big);
      expect(b.files.saved['small.txt'], small);
      expect(b.files.saved['empty.txt'], empty);
      expect(a.events.where((e) => e.type == 'sent').length, 1);
      expect(b.events.where((e) => e.type == 'received').length, 1);
      expect(a.engine.transfers[id]!.done, big.length + small.length);
      // Profile totals: counted once per finished transfer, on each side, and saved.
      final total = big.length + small.length;
      expect((a.engine.stats.sentFiles, a.engine.stats.sentBytes, a.engine.stats.receivedFiles), (3, total, 0));
      expect((b.engine.stats.receivedFiles, b.engine.stats.receivedBytes, b.engine.stats.sentFiles), (3, total, 0));
      await until(() => b.store.get('stats') != null);
      expect(Stats.fromJson(jsonDecode(b.store.get('stats')!) as Map<String, dynamic>).receivedBytes, total);
    });

    test('an unsaved device must be accepted; decline ends it on both sides', () async {
      final id = a.engine.sendFiles('BBBB3333', [BytesItem('x.bin', bytes(100, 2))]);
      await until(() => b.events.any((e) => e.type == 'request'));
      expect(b.engine.transfers[id]!.status, Status.requested);
      b.engine.respond(id, false);
      await until(() => a.engine.transfers[id]!.status == Status.declined);
      expect(b.files.saved, isEmpty);
    });

    test('accepting from an unsaved device delivers the file', () async {
      final data = bytes(70000, 3);
      final id = a.engine.sendFiles('BBBB3333', [BytesItem('photo.jpg', data, mime: 'image/jpeg')]);
      await until(() => b.engine.transfers[id]?.status == Status.requested);
      b.engine.respond(id, true);
      await until(() => a.engine.transfers[id]!.status == Status.done);
      expect(b.files.saved['photo.jpg'], data);
    });

    test('text to a saved device arrives at once', () async {
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.pairedBack);
      final id = a.engine.sendText('BBBB3333', 'https://example.com/x');
      await until(() => a.engine.transfers[id]!.status == Status.done);
      expect(b.engine.transfers[id]!.text, 'https://example.com/x');
    });

    test('sending no files is refused before anything goes out', () async {
      expect(() => a.engine.sendFiles('BBBB3333', []), throwsArgumentError);
      expect(a.engine.transfers, isEmpty);
    });

    test('a hostile file name from the other side is cleaned before saving', () async {
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.pairedBack && b.engine.devices['AAAA2222']!.pairedBack);
      final id = a.engine.sendFiles('BBBB3333', [BytesItem('../../evil.sh', bytes(5, 0), dir: '../../..')]);
      await until(() => b.engine.transfers[id]?.status == Status.done);
      expect(b.files.saved.keys, ['_.._evil.sh']);
    });

    test('a dropped connection pauses, and the transfer resumes from what is on disk', () async {
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.pairedBack && b.engine.devices['AAAA2222']!.pairedBack);
      final data = bytes(8 * 1024 * 1024, 9);
      MemPipe.frameDelay = const Duration(milliseconds: 2);
      final id = a.engine.sendFiles('BBBB3333', [BytesItem('video.mp4', data)]);
      String st() => 'a=${a.engine.transfers[id]?.status} ${a.engine.transfers[id]?.done} b=${b.engine.transfers[id]?.status} ${b.engine.transfers[id]?.done}';
      await until(() => (b.engine.transfers[id]?.done ?? 0) > 1024 * 1024, state: st);
      a.net.dropAll();
      await until(() => a.engine.transfers[id]!.status == Status.paused && b.engine.transfers[id]!.status == Status.paused, state: st);
      MemPipe.frameDelay = Duration.zero;
      final kept = b.engine.transfers[id]!.done;
      expect(kept, greaterThan(0));
      // Back online: the sender redials saved devices and offers the same id again.
      a.engine.addDevice('BBBB3333');
      await until(() => a.engine.transfers[id]!.status == Status.done, timeout: const Duration(seconds: 20), state: st);
      expect(b.files.saved['video.mp4'], data);
    });

    test('sending to a device that does not exist leaves it queued, not crashed', () async {
      final id = a.engine.sendText('ZZZZ9999', 'hi');
      await Future<void>.delayed(const Duration(milliseconds: 100));
      expect(a.engine.transfers[id]!.status, Status.queued);
    });

    test('cancel by the receiver stops the sender', () async {
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.pairedBack && b.engine.devices['AAAA2222']!.pairedBack);
      MemPipe.frameDelay = const Duration(milliseconds: 2);
      final id = a.engine.sendFiles('BBBB3333', [BytesItem('big.bin', bytes(20 * 1024 * 1024, 4))]);
      String st() => 'a=${a.engine.transfers[id]?.status} b=${b.engine.transfers[id]?.status} ${b.engine.transfers[id]?.done}';
      await until(() => (b.engine.transfers[id]?.done ?? 0) > 0, state: st);
      b.engine.cancel(id);
      await until(() => a.engine.transfers[id]!.status == Status.cancelled, state: st);
      expect(b.files.saved, isEmpty);
    });
  });
}
