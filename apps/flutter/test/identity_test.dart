import 'package:dropkiwi/core/identity.dart';
import 'package:dropkiwi/core/models.dart';
import 'package:flutter_test/flutter_test.dart';

import 'core_test.dart' show Dev, until;
import 'fakes.dart';

// The same example as tests/identity.test.ts on the website: both apps make the same proofs.
const key = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const proof = 'k3r4b1Pm2ZbjLPWLwAVUZFrncEmR0JiHfhHcmCkRTHc';

void main() {
  group('identity', () {
    test('proofs match the website, and anything else fails', () {
      expect(makeProof(key, 'K7QM2XPA', 'N3JW8BJ8'), proof);
      expect(checkProof(key, proof, 'K7QM2XPA', 'N3JW8BJ8'), isTrue);
      expect(checkProof(key, proof, 'N3JW8BJ8', 'K7QM2XPA'), isFalse);
      expect(checkProof(newKey(), proof, 'K7QM2XPA', 'N3JW8BJ8'), isFalse);
      expect(checkProof(key, '${proof.substring(0, 42)}x', 'K7QM2XPA', 'N3JW8BJ8'), isFalse);
      expect(checkProof(null, proof, 'K7QM2XPA', 'N3JW8BJ8'), isFalse);
      expect(checkProof(key, 42, 'K7QM2XPA', 'N3JW8BJ8'), isFalse);
    });
    test('ids and keys are well formed and random', () {
      final a = newDeviceId();
      expect(isDeviceId(a), isTrue);
      expect(a.length, 22);
      expect(a == newDeviceId(), isFalse);
      expect(isKey(newKey()), isTrue);
      for (final bad in ['', 'x' * 15, 'has space in it 12345', '<script>', 42, null]) {
        expect(isDeviceId(bad), isFalse);
      }
    });
  });

  group('engine identity', () {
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

    Future<void> pair() async {
      a.engine.addDevice('BBBB3333');
      b.engine.addDevice('AAAA2222');
      // Both hold a key from the other once they are linked.
      await until(() => a.engine.devices['BBBB3333']?.vk != null && b.engine.devices['AAAA2222']?.vk != null);
    }

    test('a stable id and token are kept across restarts', () async {
      final id = a.engine.id;
      final token = a.engine.token;
      expect(isDeviceId(id), isTrue);
      expect(a.net.token, token);
      await a.engine.stop();
      final again = Dev(hub, 'AAAA2222', 'Phone A');
      again.store.map.addAll(a.store.map);
      await again.start();
      expect(again.engine.id, id);
      expect(again.net.token, token);
      await again.engine.stop();
    });

    test('saved devices swap keys, and the keys are saved with them', () async {
      await pair();
      final ab = a.engine.devices['BBBB3333']!;
      final ba = b.engine.devices['AAAA2222']!;
      expect(ab.id, b.engine.id);
      expect(ba.id, a.engine.id);
      expect(ab.vk, ba.pk);
      expect(ba.vk, ab.pk);
      await Future<void>.delayed(const Duration(milliseconds: 600));
      expect(a.store.map['devices'], contains(ab.vk));
    });

    test('a new code: saved devices follow by themselves, with their name for it and what waits for it', () async {
      await pair();
      a.engine.renameDevice('BBBB3333', 'Office PC');
      await b.engine.newDeviceCode();
      final now = b.engine.me.code;
      expect(now, isNot('BBBB3333'));
      expect(b.engine.id, isNotEmpty);
      // B calls its saved devices from the new code (here at once instead of on the next round).
      b.engine.dialRound();
      await until(() => a.engine.devices.containsKey(now) && !a.engine.devices.containsKey('BBBB3333'));
      final d = a.engine.devices[now]!;
      expect(d.alias, 'Office PC');
      expect(d.paired, isTrue);
      expect(a.events.where((e) => e.type == 'moved').single.code, 'BBBB3333');
      expect(a.events.where((e) => e.type == 'asks'), isEmpty);
      await until(() => a.engine.devices[now]!.linked);
    });

    test('a device claiming a saved id without the key does not take its place', () async {
      await pair();
      await b.engine.stop();
      final eve = Dev(hub, 'EEEE4444', 'Laptop B');
      // A copy of B's id, but none of B's keys.
      eve.store.map['id'] = b.engine.id;
      await eve.start();
      eve.engine.addDevice('AAAA2222');
      await until(() => a.engine.devices['EEEE4444']?.pairedBack ?? false);
      expect(a.engine.devices['BBBB3333']!.paired, isTrue);
      expect(a.engine.devices['EEEE4444']!.paired, isFalse);
      expect(a.engine.devices['EEEE4444']!.id, isNull);
      expect(a.events.where((e) => e.type == 'moved'), isEmpty);
      await eve.engine.stop();
    });

    test('seen nearby under a new code: offered, and only moved once it proves itself', () async {
      await pair();
      await b.engine.stop();
      a.engine.nearby = [NearbyDevice(code: 'NNNN5555', name: 'Laptop B', platform: 'test', id: b.engine.id)];
      await until(() => !a.engine.devices['BBBB3333']!.online);
      final saved = a.engine.devices['BBBB3333']!;
      expect(a.engine.movedTo(saved), 'NNNN5555');
      expect(a.engine.nearbyNew, isEmpty);
      // Nobody there yet: the saved entry stays until a proof arrives.
      expect(a.engine.followDevice('BBBB3333'), 'BBBB3333');
      expect(a.engine.devices.containsKey('BBBB3333'), isTrue);
    });

    test('code taken for good: a new code and id, and the user is told', () async {
      var clock = 1000000;
      final c = Dev(hub, 'CCCC6666', 'Tablet C', now: () => clock);
      await c.start();
      final id = c.engine.id;
      // Events arrive asynchronously: let each one land before the clock moves on.
      Future<void> taken() async {
        c.net.emitTaken();
        await Future<void>.delayed(const Duration(milliseconds: 20));
      }

      await taken();
      clock += 60000;
      await taken();
      expect(c.engine.me.code, 'CCCC6666', reason: 'not yet: may be its own old connection');
      clock += 61000;
      await taken();
      await until(() => c.engine.me.code != 'CCCC6666');
      expect(c.engine.id, isNot(id));
      expect(c.store.map['code'], c.engine.me.code);
      expect(c.events.where((e) => e.type == 'renewed').single.code, c.engine.me.code);
      await c.engine.stop();
    });
  });
}
