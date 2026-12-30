// Sharing when the network, the other device or the user does something at a bad moment. Each of these left a transfer
// or a device stuck before.
import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:dropkiwi/core/engine.dart';
import 'package:dropkiwi/core/models.dart';
import 'package:dropkiwi/platform/files_io.dart';
import 'package:flutter_test/flutter_test.dart';

import 'core_test.dart' show Dev, bytes, until;
import 'fakes.dart';

const _a = 'AAAA2222', _b = 'BBBB3333';

Future<(Dev, Dev)> _pair() async {
  final hub = MemHub();
  final a = Dev(hub, _a, 'Phone'), b = Dev(hub, _b, 'Laptop');
  await a.start();
  await b.start();
  a.engine.addDevice(_b);
  await until(() => b.engine.asking.isNotEmpty);
  b.engine.addDevice(_a);
  await until(() => (a.engine.devices[_b]?.linked ?? false) && (b.engine.devices[_a]?.linked ?? false));
  return (a, b);
}

void main() {
  tearDown(() => MemPipe.frameDelay = Duration.zero);

  test('a channel that refuses data: the transfer starts over on a new connection', () async {
    final (a, b) = await _pair();
    final data = bytes(300 * 1024, 3);
    a.net.pipes.firstWhere((p) => !p.isClosed).refuseBytes = true;
    a.engine.sendFiles(_b, [BytesItem('x.bin', data)]);
    await until(() => b.files.saved['x.bin'] != null, state: () => '${a.engine.history.first.status}');
    expect(b.files.saved['x.bin'], data);
    await a.engine.stop();
    await b.engine.stop();
  });

  test('reconnecting while files move pauses them, and they go on', () async {
    final (a, b) = await _pair();
    final data = bytes(600 * 1024, 5);
    MemPipe.frameDelay = const Duration(milliseconds: 15);
    a.engine.sendFiles(_b, [BytesItem('y.bin', data)]);
    await until(() => (b.engine.history.firstOrNull?.done ?? 0) > 0);
    final again = a.engine.reconnect();
    await again;
    expect(a.engine.history.first.status, isNot(Status.active));
    MemPipe.frameDelay = Duration.zero;
    await until(() => b.files.saved['y.bin'] != null && a.engine.history.first.status == Status.done, state: () => '${a.engine.history.first.status}');
    expect(b.files.saved['y.bin'], data);
    await a.engine.stop();
    await b.engine.stop();
  });

  test('a dropped connection comes back by itself within seconds', () async {
    final (a, b) = await _pair();
    a.net.dropAll();
    await until(() => !a.engine.devices[_b]!.online);
    await until(() => a.engine.devices[_b]!.linked, timeout: const Duration(seconds: 4));
    await a.engine.stop();
    await b.engine.stop();
  });

  test('everything arrived but the last word was lost: the sender hears it is done, not "declined"', () async {
    final (a, b) = await _pair();
    final id = a.engine.sendFiles(_b, [BytesItem('z.bin', bytes(1000, 1))]);
    await until(() => a.engine.transfers[id]!.status == Status.done);
    a.net.sendRaw(_b, {'t': 'offer', 'id': id, 'total': 1000, 'files': [{'name': 'z.bin', 'size': 1000}]});
    final wire = b.net.pipes.firstWhere((p) => !p.isClosed);
    await until(() => wire.sentText.where((t) => t.contains('"t":"done"')).length == 2);
    expect(wire.sentText.any((t) => t.contains('"t":"decline"')), isFalse);
    await a.engine.stop();
    await b.engine.stop();
  });

  test('back on the screen while going offline: online again, not stuck', () async {
    final hub = MemHub();
    final slow = Completer<void>();
    final net = MemNetwork(hub);
    final e = Engine(
      network: net,
      store: MemStore()..map['code'] = _a,
      files: MemFiles(),
      platform: 'test',
      nearbyCall: (url, body) async {
        if (body['leave'] == true) await slow.future;
        return {'devices': []};
      },
    );
    await e.start();
    await until(() => e.me.status == MeStatus.online);
    final off = e.goOffline();
    final on = e.goOnline();
    slow.complete();
    await off;
    await on;
    await Future<void>.delayed(const Duration(milliseconds: 300));
    expect(e.me.status, MeStatus.online);
    expect(hub.nets, isNotEmpty);
    await e.stop();
  });

  test('a device that says it leaves is offline at once; one in the background says so', () async {
    final (a, b) = await _pair();
    b.net.sendRaw(_a, {'t': 'away', 'on': true});
    await until(() => a.engine.devices[_b]!.awayAt > 0);
    a.net.dropAll();
    await b.engine.stop();
    await until(() => !a.engine.devices[_b]!.online);
    expect(a.engine.devices[_b]!.link, LinkState.away);
    await a.engine.stop();

    final (c, d) = await _pair();
    await d.engine.goOffline();
    await until(() => !c.engine.devices[_b]!.online);
    expect(c.engine.devices[_b]!.link, LinkState.offline);
    await c.engine.stop();
    await d.engine.stop();
  });

  test('a late answer to an old call does not show a connected device as offline', () async {
    final (a, b) = await _pair();
    a.net.emitUnavailable(_b);
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(a.engine.devices[_b]!.online, isTrue);
    await a.engine.stop();
    await b.engine.stop();
  });

  test('more bytes than promised are refused', () async {
    final (a, b) = await _pair();
    a.net.sendRaw(_b, {'t': 'offer', 'id': 'big', 'total': 10, 'files': [{'name': 'w.bin', 'size': 10}]});
    await until(() => b.engine.transfers['big']?.status == Status.active);
    a.net.sendRaw(_b, {'t': 'fs', 'id': 'big', 'index': 0, 'offset': 0});
    a.net.pipes.firstWhere((p) => !p.isClosed).sendBytes(Uint8List(5000));
    await until(() => b.engine.transfers['big']!.status == Status.failed);
    expect(b.files.saved, isEmpty);
    await a.engine.stop();
    await b.engine.stop();
  });

  test('files are let go once the last device that gets them is done', () async {
    final (a, b) = await _pair();
    final let = <OutItem>[];
    a.engine.released = let.addAll;
    final item = BytesItem('s.bin', bytes(2000, 9));
    final ids = a.engine.sendFilesTo([_b, 'CCCC4444'], [item]);
    await until(() => a.engine.transfers[ids.first]!.status == Status.done);
    expect(let, isEmpty, reason: 'the other device still needs it');
    a.engine.removeTransfer(ids.last);
    expect(let, [item]);
    await a.engine.stop();
    await b.engine.stop();
  });

  test('two devices sending the same file name at once: both are kept', () async {
    final tmp = Directory.systemTemp.createTempSync('dk-share-');
    final s = IoFileStore.at(tmp, () => '');
    Future<String> one(String id, int v) async {
      final sink = await s.open(id, 0, 'p.jpg', 0);
      await sink.write(Uint8List.fromList([v]));
      await sink.close();
      return id;
    }

    final ids = [for (var i = 0; i < 8; i++) await one('t$i', i)];
    final paths = await Future.wait([
      for (final id in ids)
        s.save(Transfer(id: id, direction: Direction.incoming, kind: Kind.files, peer: _a, peerName: 'P', files: [TransferFile(name: 'p.jpg', size: 1)], status: Status.active, createdAt: 0), 0, ['p.jpg']),
    ]);
    expect(paths.toSet().length, 8);
    expect({for (final p in paths) File(p).readAsBytesSync().single}, {0, 1, 2, 3, 4, 5, 6, 7});
    tmp.deleteSync(recursive: true);
  });

  test('half-received files of an earlier run are cleared at start', () async {
    final tmp = Directory.systemTemp.createTempSync('dk-clean-');
    File('${tmp.path}/.partial/old-0.part').createSync(recursive: true);
    File('${tmp.path}/keep.jpg').createSync();
    await IoFileStore.at(tmp, () => '').cleanUp();
    expect(File('${tmp.path}/.partial/old-0.part').existsSync(), isFalse);
    expect(File('${tmp.path}/keep.jpg').existsSync(), isTrue);
    tmp.deleteSync(recursive: true);
  });
}
