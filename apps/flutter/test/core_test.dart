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
  Dev(this.hub, String code, String name, {int Function()? now}) {
    store.map['code'] = code;
    store.map['name'] = name;
    engine = now == null ? Engine(network: net, store: store, files: files, platform: 'test') : Engine(network: net, store: store, files: files, platform: 'test', now: now);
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
      expect(inviteLink('https://dropkiwi.vercel.app/', 'K7QM2XPA'), 'https://dropkiwi.vercel.app/#c=K7QM2XPA');
      expect(inviteLink('dropkiwi.vercel.app', 'K7QM2XPA'), isNull);
      // The same as the Android app's Codes.qr: the site, a slash, then #c=.
      expect(qrText('https://a.b', 'K7QM2XPA'), 'https://a.b/#c=K7QM2XPA');
      expect(qrText('https://a.b/', 'K7QM2XPA'), 'https://a.b/#c=K7QM2XPA');
      expect(qrText('', 'K7QM2XPA'), 'hopdrop:#c=K7QM2XPA');
      expect(normalizeCode(qrText('https://a.b', 'K7QM2XPA')), 'K7QM2XPA');
    });
    test('the website address is learnt from invite links, and typed ones are tidied', () {
      expect(siteOf('https://drop.example.com/#c=K7QM2XPA'), 'https://drop.example.com');
      expect(siteOf('https://drop.example.com:8443/app#c=K7QM2XPA'), 'https://drop.example.com:8443');
      expect(siteOf('http://drop.example.com/#c=K7QM2XPA'), isNull);
      expect(siteOf('hopdrop:#c=K7QM2XPA'), isNull);
      expect(siteOf('K7QM2XPA'), isNull);
      expect(cleanSite('drop.example.com/x'), 'https://drop.example.com');
      expect(cleanSite(' https://drop.example.com/ '), 'https://drop.example.com');
      expect(cleanSite('http://drop.example.com'), isNull);
      expect(cleanSite('nothing'), isNull);
      expect(cleanSite(''), isNull);
    });
    test('two-word names match the website (values from src/core/names.ts)', () {
      expect(nameOf('K7QM2XPA'), 'Clever Heron');
      expect(nameOf('AAAA2222'), 'Noble Walrus');
      expect(nameOf('ZZZZ9999'), 'Noble Heron');
      expect(nameOf('23456789'), 'Frosty Moose');
      expect(nameOf('k7qm2xpa'), 'Clever Heron');
    });
    test('distances and directions', () {
      const london = Place(51.5074, -0.1278);
      const paris = Place(48.8566, 2.3522);
      final w = london.to(paris);
      expect(w.km, closeTo(343.5, 1.5));
      expect(w.deg, closeTo(148, 2));
      expect(w.text, '344 km away');
      expect(const Way(0.1, 0).text, 'Within 150 m');
      expect(const Way(0.1, 0).here, isTrue);
      expect(const Way(0.42, 0).text, '400 m away');
      expect(const Way(3.24, 0).text, '3.2 km away');
      expect(const Place(1.234567, -9.876543).rounded(), const Place(1.2346, -9.8765));
      // Due north and due east.
      expect(const Place(0, 0).to(const Place(1, 0)).deg, closeTo(0, 0.01));
      expect(const Place(0, 0).to(const Place(0, 1)).deg, closeTo(90, 0.01));
    });
    test('history survives a restart; unfinished ones are marked interrupted', () {
      final t = Transfer(id: 'x1', direction: Direction.outgoing, kind: Kind.files, peer: 'K7QM2XPA', peerName: 'Laptop', files: [TransferFile(name: 'a.jpg', dir: 'Trip', size: 10, mime: 'image/jpeg', saved: '/d/a.jpg')], status: Status.active, createdAt: 5);
      t.done = 4;
      final back = Transfer.fromJson(jsonDecode(jsonEncode(t.toJson())) as Map<String, dynamic>);
      expect((back.id, back.incoming, back.peer, back.peerName, back.total, back.done, back.createdAt), ('x1', false, 'K7QM2XPA', 'Laptop', 10, 4, 5));
      expect(back.status, Status.failed);
      expect(back.error, 'Interrupted (the app was closed)');
      expect((back.files.single.name, back.files.single.dir, back.files.single.mime, back.files.single.saved), ('a.jpg', 'Trip', 'image/jpeg', '/d/a.jpg'));
      final text = Transfer(id: 'x2', direction: Direction.incoming, kind: Kind.text, peer: 'K7QM2XPA', peerName: 'L', files: [], text: 'hello\nworld', status: Status.done, createdAt: 6);
      final t2 = Transfer.fromJson(jsonDecode(jsonEncode(text.toJson())) as Map<String, dynamic>);
      expect((t2.kind, t2.text, t2.status, t2.error, t2.title), (Kind.text, 'hello\nworld', Status.done, null, 'hello'));
    });
    test('titles', () {
      Transfer f(List<TransferFile> files) => Transfer(id: 'i', direction: Direction.incoming, kind: Kind.files, peer: 'p', peerName: 'n', files: files, status: Status.done, createdAt: 0);
      expect(f([TransferFile(name: 'a.jpg', size: 1)]).title, 'a.jpg');
      expect(f([TransferFile(name: 'a', dir: 'Trip/Day', size: 1), TransferFile(name: 'b', dir: 'Trip', size: 1)]).title, 'Trip (2 files)');
      expect(f([TransferFile(name: 'a', size: 1), TransferFile(name: 'b', dir: 'Trip', size: 1)]).title, '2 files');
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
      expect(b.events.where((e) => e.type == 'asks').length, 1);
      expect(b.engine.devices['AAAA2222']!.paired, isFalse);
      expect(b.engine.asking.map((d) => d.code), ['AAAA2222']);
      await until(() => a.engine.devices['BBBB3333']!.name == 'Laptop B');
      expect(a.engine.devices['BBBB3333']!.asked, isTrue);
      expect(a.engine.devices['BBBB3333']!.linked, isFalse);
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.pairedBack);
      expect(b.engine.devices['AAAA2222']!.paired, isTrue);
      expect(a.engine.devices['BBBB3333']!.linked, isTrue);
      expect(b.engine.asking, isEmpty);
      // Asked once, not again on every hello.
      expect(b.events.where((e) => e.type == 'asks').length, 1);
    });

    test('a typed code is saved only once a device with it answers', () async {
      expect(await a.engine.reach('bbbb-3333'), isNull);
      expect(a.engine.devices['BBBB3333']!.paired, isTrue);
      await until(() => b.engine.asking.map((d) => d.code).contains('AAAA2222'));
    });

    test('a code no device has is not saved, and says so', () async {
      final problem = await a.engine.reach('CCCC-4444');
      expect(problem, contains('No device with the code CCCC-4444 answered'));
      expect(a.engine.devices['CCCC4444'], isNull);
      expect(a.engine.paired, isEmpty);
      // Nothing keeps calling it.
      a.engine.dialRound();
      await Future<void>.delayed(const Duration(milliseconds: 30));
      expect(a.engine.devices['CCCC4444'], isNull);
    });

    test('a device that never answers in time is not saved', () async {
      await b.engine.goOffline();
      final problem = await a.engine.reach('BBBB3333', wait: const Duration(milliseconds: 300));
      expect(problem, contains('No device with the code BBBB-3333 answered'));
      expect(a.engine.devices['BBBB3333']?.paired ?? false, isFalse);
    });

    test('own code, a bad code and a device already added are refused', () async {
      expect(await a.engine.reach('AAAA2222'), contains('own code'));
      expect(await a.engine.reach('hello'), contains('not a DropKiwi code'));
      expect(await a.engine.reach('BBBB3333'), isNull);
      expect(await a.engine.reach('bbbb3333'), contains('already added'));
      expect(a.engine.paired.length, 1);
    });

    test('a scanned QR code (with an old key) still needs a yes', () async {
      a.engine.addDevice('https://share-ly.netlify.app/#c=BBBB3333&k=abcdef123456');
      await until(() => b.engine.devices['AAAA2222']?.pairedBack ?? false);
      await Future<void>.delayed(const Duration(milliseconds: 50));
      expect(b.engine.devices['AAAA2222']!.paired, isFalse);
      expect(b.events.where((e) => e.type == 'asks').length, 1);
    });

    test('declining a request forgets it on both sides and tells the asker', () async {
      a.engine.addDevice('BBBB3333');
      await until(() => b.engine.asking.isNotEmpty);
      b.engine.removeDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']?.declined ?? false);
      expect(a.engine.devices['BBBB3333']!.paired, isFalse);
      expect(a.engine.paired, isEmpty);
      expect(b.engine.asking, isEmpty);
      a.engine.seenDecline('BBBB3333');
      expect(a.engine.devices['BBBB3333']!.declined, isFalse);
      // Asking again works.
      a.engine.addDevice('BBBB3333');
      await until(() => b.engine.asking.isNotEmpty);
    });

    test('removing a saved device makes the other one forget it too', () async {
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.linked && b.engine.devices['AAAA2222']!.linked);
      a.engine.renameDevice('BBBB3333', 'Work laptop');
      expect(a.engine.devices['BBBB3333']!.label, 'Work laptop');
      a.engine.removeDevice('BBBB3333');
      await until(() => !(b.engine.devices['AAAA2222']?.paired ?? false));
      expect(b.engine.devices['AAAA2222']!.declined, isFalse); // it was saved on both sides: not a declined request
      expect(a.engine.devices['BBBB3333']!.alias, isNull);
      expect(jsonDecode(a.store.get('devices') ?? '[]'), isEmpty);
    });

    test('distances: only shared between devices saved on both sides, and taken back', () async {
      await a.engine.updateSettings((s) => s.location = true);
      a.engine.setPlace(const Place(51.50741, -0.12779));
      a.engine.addDevice('BBBB3333');
      await until(() => b.engine.asking.isNotEmpty);
      await Future<void>.delayed(const Duration(milliseconds: 50));
      expect(b.engine.devices['AAAA2222']!.place, isNull); // not before a yes
      b.engine.addDevice('AAAA2222');
      await until(() => b.engine.devices['AAAA2222']!.place != null);
      expect(b.engine.devices['AAAA2222']!.place, const Place(51.5074, -0.1278));
      expect(b.engine.wantsPlace?.code, 'AAAA2222');
      await a.engine.updateSettings((s) => s.location = false);
      expect(a.engine.me.place, isNull);
      await until(() => b.engine.devices['AAAA2222']!.place == null);
      expect(b.engine.wantsPlace, isNull);
    });

    test('the old website address is forgotten and never learnt again', () async {
      expect(isOldSite('https://share-ly.netlify.app/'), isTrue);
      expect(isOldSite('https://dropkiwi.vercel.app'), isFalse);
      // Remembered from before the move: the new built-in address is used.
      final c = Dev(hub, 'CCCC4444', 'Phone C');
      c.store.map['settings'] = jsonEncode((Settings()..site = 'https://share-ly.netlify.app').toJson());
      await c.start();
      expect(c.engine.site, defaultSite);
      // A device that still sends the old address does not teach it back.
      b.engine.settings.site = 'https://share-ly.netlify.app';
      c.engine.addDevice('BBBB3333');
      b.engine.addDevice('CCCC4444');
      await until(() => c.engine.devices['BBBB3333']!.linked);
      expect(c.engine.site, defaultSite);
      await c.engine.stop();
    });

    test('the website address is learnt from a saved device, a typed one is kept', () async {
      a.engine.settings.site = '';
      b.engine.settings.site = 'https://drop.example.com';
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.site == 'https://drop.example.com');
      a.engine.settings.site = 'https://mine.example.com';
      b.engine.removeDevice('AAAA2222');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.linked);
      expect(a.engine.site, 'https://mine.example.com');
    });

    test('names: two words from the code until one is typed; empty goes back', () async {
      final d = Dev(hub, 'K7QM2XPA', '');
      await d.start();
      expect(d.engine.me.name, 'Clever Heron');
      await d.engine.setName('  My phone  ');
      expect(d.engine.me.name, 'My phone');
      await d.engine.setName('');
      expect(d.engine.me.name, 'Clever Heron');
      await d.engine.stop();
    });

    test('a failed send can be tried again; history is cleared and saved', () async {
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.linked);
      // Slow enough that it cannot be done before it is cancelled.
      MemPipe.frameDelay = const Duration(milliseconds: 30);
      addTearDown(() => MemPipe.frameDelay = Duration.zero);
      final id = a.engine.sendFiles('BBBB3333', [BytesItem('x.bin', bytes(5000, 4))]);
      await until(() => b.engine.transfers[id] != null);
      b.engine.cancel(id);
      await until(() => a.engine.transfers[id]!.status == Status.cancelled);
      MemPipe.frameDelay = Duration.zero;
      expect(a.engine.canRetry(id), isTrue);
      final again = a.engine.retry(id)!;
      expect(a.engine.transfers.containsKey(id), isFalse);
      await until(() => a.engine.transfers[again]!.status == Status.done);
      expect(b.files.saved['x.bin'], bytes(5000, 4));
      expect(a.engine.canRetry(again), isFalse); // done
      await until(() => (jsonDecode(a.store.get('history') ?? '[]') as List).length == 1);
      a.engine.clearHistory();
      expect(a.engine.history, isEmpty);
      await until(() => (jsonDecode(a.store.get('history') ?? '[1]') as List).isEmpty);
    });

    test('several devices: one transfer each', () async {
      final c = Dev(hub, 'CCCC4444', 'Tablet C');
      await c.start();
      for (final (x, y) in [(a, b), (a, c)]) {
        x.engine.addDevice(y.engine.me.code);
        y.engine.addDevice(x.engine.me.code);
      }
      await until(() => a.engine.devices['BBBB3333']!.linked && a.engine.devices['CCCC4444']!.linked);
      final ids = a.engine.sendFilesTo(['BBBB3333', 'CCCC4444'], [BytesItem('both.txt', bytes(300, 9))]);
      expect(ids.toSet().length, 2);
      await until(() => ids.every((i) => a.engine.transfers[i]!.status == Status.done));
      expect(b.files.saved['both.txt'], bytes(300, 9));
      expect(c.files.saved['both.txt'], bytes(300, 9));
      await c.engine.stop();
    });

    test('a stranger cannot answer for another device\'s transfer', () async {
      final c = Dev(hub, 'CCCC4444', 'Stranger');
      await c.start();
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.linked);
      // B is asked first (autoAccept off), so the transfer waits.
      await b.engine.updateSettings((s) => s.autoAccept = false);
      final id = a.engine.sendFiles('BBBB3333', [BytesItem('x.bin', bytes(100, 1))]);
      await until(() => b.engine.transfers[id]?.status == Status.requested);
      c.engine.addDevice('AAAA2222'); // C connects to A and sends fake answers
      await until(() => a.engine.devices['CCCC4444']?.online ?? false);
      c.net.sendRaw('AAAA2222', {'t': 'decline', 'id': id});
      c.net.sendRaw('AAAA2222', {'t': 'done', 'id': id});
      await Future<void>.delayed(const Duration(milliseconds: 80));
      expect(a.engine.transfers[id]!.status, isNot(Status.declined));
      expect(a.engine.transfers[id]!.status, isNot(Status.done));
      b.engine.respond(id, true);
      await until(() => a.engine.transfers[id]!.status == Status.done);
      await c.engine.stop();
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

    test('a saved device that does not answer is called less and less often, and at once when it calls', () async {
      var t = 1000000;
      final c = Dev(hub, 'CCCC4444', 'Phone C', now: () => t);
      await c.start();
      int calls() => c.net.peerOf.values.where((p) => p == peerId('DDDD5555')).length;
      c.engine.addDevice('DDDD5555'); // saved, but not online: the call goes nowhere
      await until(() => calls() == 1 && !c.engine.devices['DDDD5555']!.online);
      await Future<void>.delayed(const Duration(milliseconds: 20));
      t += 30000;
      c.engine.dialRound();
      expect(calls(), 1, reason: 'not again before 40 s');
      t += 11000;
      c.engine.dialRound();
      await until(() => calls() == 2);
      await Future<void>.delayed(const Duration(milliseconds: 20));
      t += 60000;
      c.engine.dialRound();
      expect(calls(), 2, reason: 'the second wait is longer (80 s)');
      // The device comes online and calls: connected at once, and called normally again from then on.
      final d = Dev(hub, 'DDDD5555', 'Laptop D');
      await d.start();
      d.engine.addDevice('CCCC4444');
      await until(() => c.engine.devices['DDDD5555']!.linked);
      await d.engine.stop();
      await c.engine.stop();
    });

    test('going offline drops every device and pauses transfers; back online they continue', () async {
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['BBBB3333']!.linked && b.engine.devices['AAAA2222']!.linked);
      final data = bytes(6 * 1024 * 1024, 5);
      MemPipe.frameDelay = const Duration(milliseconds: 2);
      final id = a.engine.sendFiles('BBBB3333', [BytesItem('clip.mp4', data)]);
      String st() => 'a=${a.engine.transfers[id]?.status} b=${b.engine.transfers[id]?.status} ${b.engine.transfers[id]?.done} me=${a.engine.me.status}';
      await until(() => (b.engine.transfers[id]?.done ?? 0) > 512 * 1024, state: st);
      await a.engine.goOffline();
      expect(a.engine.offline, isTrue);
      expect(a.engine.me.status, MeStatus.offline);
      expect(a.engine.devices['BBBB3333']!.online, isFalse);
      expect(hub.nets.containsKey(peerId('AAAA2222')), isFalse, reason: 'off the connection server');
      await until(() => b.engine.devices['AAAA2222']!.online == false && b.engine.transfers[id]!.status == Status.paused, state: st);
      // Settings that would reconnect do nothing while offline.
      await a.engine.reconnect();
      expect(hub.nets.containsKey(peerId('AAAA2222')), isFalse);
      MemPipe.frameDelay = Duration.zero;
      await a.engine.goOnline();
      expect(a.engine.offline, isFalse);
      await until(() => a.engine.transfers[id]!.status == Status.done, timeout: const Duration(seconds: 20), state: st);
      expect(b.files.saved['clip.mp4'], data);
      expect(a.engine.devices['BBBB3333']!.linked, isTrue);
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

  group('format', () {
    test('bytes like the Android app', () {
      expect(formatBytes(0), '0 B');
      expect(formatBytes(-5), '0 B');
      expect(formatBytes(1023), '1023 B');
      expect(formatBytes(1536), '1.50 KB');
      expect(formatBytes(12.34 * 1024 * 1024), '12.3 MB');
      expect(formatBytes(512 * 1024 * 1024 * 1024), '512 GB');
      expect(formatBytes(3 * 1024 * 1024 * 1024 * 1024 * 1024), '3072 TB');
    });
    test('time left', () {
      expect(formatEta(100, 0), '');
      expect(formatEta(0, 10), '');
      expect(formatEta(95, 10), '10s left');
      expect(formatEta(185, 1), '3m 5s left');
      expect(formatEta(3720, 1), '1h 2m left');
    });
    test('how long ago', () {
      const now = 1700000000000;
      expect(formatAgo(now - 10 * 1000, now), 'just now');
      expect(formatAgo(now + 5000, now), 'just now');
      expect(formatAgo(now - 50 * 1000, now), '1 min ago');
      expect(formatAgo(now - 5 * 60 * 1000, now), '5 min ago');
      expect(formatAgo(now - 3 * 3600 * 1000, now), '3 h ago');
      final old = DateTime(2023, 3, 4, 12).millisecondsSinceEpoch;
      expect(formatAgo(old, now), 'Mar 4, 2023');
    });
  });
}
