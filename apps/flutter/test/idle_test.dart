// Leaving the app: with "Receive in the background" it stays reachable for a while, then goes offline (and the
// service and its notification stop) once nothing has happened for Hop.idleFor.
import 'package:dropkiwi/app.dart';
import 'package:dropkiwi/core/engine.dart';
import 'package:dropkiwi/core/models.dart';
import 'package:dropkiwi/platform/native.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

Engine _engine({bool background = true, bool allDay = false}) {
  final e = Engine(network: MemNetwork(MemHub()), store: MemStore(), files: MemFiles(), platform: 'DropKiwi app on Android');
  e.settings.background = background;
  e.settings.allDay = allDay;
  return e;
}

void main() {
  testWidgets('with background on: still online at 9 minutes, offline after 10 with nothing happening', (tester) async {
    final e = _engine();
    final hop = Hop(e, DeviceKind.phone);
    hop.didChangeAppLifecycleState(AppLifecycleState.paused);
    await tester.pump(const Duration(minutes: 9));
    expect(e.offline, isFalse);
    await tester.pump(const Duration(minutes: 1, seconds: 31));
    expect(e.offline, isTrue);
    hop.dispose();
  });

  testWidgets('reachable all day: still online after 12 hours, and the 10 minutes apply once it is turned off', (tester) async {
    final e = _engine(allDay: true);
    final hop = Hop(e, DeviceKind.phone);
    hop.didChangeAppLifecycleState(AppLifecycleState.paused);
    await tester.pump(const Duration(hours: 12));
    expect(e.offline, isFalse);
    e.settings.allDay = false;
    await tester.pump(const Duration(seconds: 31));
    expect(e.offline, isTrue);
    hop.dispose();
  });

  test('reachable all day is off unless chosen, and is remembered', () {
    expect(Settings.fromJson({}).allDay, isFalse);
    expect((Settings()..allDay = true).copy().allDay, isTrue);
  });

  testWidgets('with background off: offline at the first check, 30 seconds on', (tester) async {
    final e = _engine(background: false);
    final hop = Hop(e, DeviceKind.phone);
    hop.didChangeAppLifecycleState(AppLifecycleState.paused);
    await tester.pump(const Duration(seconds: 29));
    expect(e.offline, isFalse);
    await tester.pump(const Duration(seconds: 2));
    expect(e.offline, isTrue);
    hop.dispose();
  });

  testWidgets('files moving keep it online, and the 10 minutes start again once they stop', (tester) async {
    final e = _engine();
    final hop = Hop(e, DeviceKind.phone);
    final t = Transfer(id: 't', direction: Direction.incoming, kind: Kind.files, peer: 'AAAA2222', peerName: 'MacBook Air', files: const [], status: Status.active, createdAt: 0);
    e.transfers[t.id] = t;
    hop.didChangeAppLifecycleState(AppLifecycleState.paused);
    await tester.pump(const Duration(minutes: 30));
    expect(e.offline, isFalse);
    t.status = Status.done;
    await tester.pump(const Duration(minutes: 9));
    expect(e.offline, isFalse);
    await tester.pump(const Duration(minutes: 1, seconds: 31));
    expect(e.offline, isTrue);
    hop.dispose();
  });

  testWidgets('coming back to the app stops the wait', (tester) async {
    final e = _engine();
    final hop = Hop(e, DeviceKind.phone);
    hop.didChangeAppLifecycleState(AppLifecycleState.paused);
    await tester.pump(const Duration(minutes: 5));
    hop.didChangeAppLifecycleState(AppLifecycleState.resumed);
    await tester.pump(const Duration(minutes: 20));
    expect(e.offline, isFalse);
    hop.dispose();
  });
}
