// Pictures of every screen, to look at: `SHOTS=1 flutter test test/shots_test.dart` writes PNGs to build/shots.
// The engine is never started; its state is set by hand below, so nothing goes over a network.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:dropkiwi/app.dart';
import 'package:dropkiwi/core/engine.dart';
import 'package:dropkiwi/core/models.dart';
import 'package:dropkiwi/platform/native.dart';
import 'package:dropkiwi/ui/design.dart';
import 'package:dropkiwi/ui/home.dart';
import 'package:dropkiwi/ui/watch.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

final _on = Platform.environment['SHOTS'] == '1';
const _now = 1766150000000;

Engine _engine({bool devices = true, bool busy = false, bool request = false, bool history = false}) {
  final e = Engine(network: MemNetwork(MemHub()), store: MemStore(), files: MemFiles(), platform: 'DropKiwi app on Android', now: () => _now);
  e.me = const Me(code: 'K7QM2XPA', name: 'Pixel 9 Pro', status: MeStatus.online);
  if (devices) {
    e.devices['AAAA2222'] = Device(code: 'AAAA2222', name: 'MacBook Air', platform: 'Chrome on macOS', paired: true, pairedBack: true, online: true, lastSeen: _now);
    e.devices['BBBB3333'] = Device(code: 'BBBB3333', name: "Sara's iPhone", platform: 'DropKiwi app on iOS', paired: true, pairedBack: true, online: true, lastSeen: _now);
    e.devices['CCCC4444'] = Device(code: 'CCCC4444', name: 'Living room TV', platform: 'DropKiwi app on Android TV', paired: true, lastSeen: _now - 7200000);
    e.nearby = const [NearbyDevice(code: 'DDDD5555', name: 'Noble Walrus', platform: 'Firefox on Windows')];
  }
  Transfer t(String id, Direction d, String peer, String name, List<TransferFile> files, Status s, int ago, {String? text}) =>
      Transfer(id: id, direction: d, kind: text != null ? Kind.text : Kind.files, peer: peer, peerName: name, files: files, text: text, status: s, createdAt: _now - ago);
  if (busy) {
    final a = t('t1', Direction.outgoing, 'AAAA2222', 'MacBook Air', [TransferFile(name: 'Holiday in Lisbon.mp4', size: 734003200)], Status.active, 20000);
    a.done = 301465600;
    a.speed = 24117248;
    e.transfers[a.id] = a;
  }
  if (history) {
    for (final x in [
      t('h1', Direction.incoming, 'BBBB3333', "Sara's iPhone", [for (var i = 0; i < 14; i++) TransferFile(name: 'IMG_20${40 + i}.HEIC', dir: 'Camera', size: 2400000 + i * 7000)], Status.done, 300000),
      t('h2', Direction.outgoing, 'AAAA2222', 'MacBook Air', [TransferFile(name: 'Quarterly report, final version (2).pdf', size: 1843200)], Status.done, 7200000),
      t('h3', Direction.incoming, 'AAAA2222', 'MacBook Air', const [], Status.done, 9000000, text: 'https://share-ly.netlify.app/app'),
      t('h4', Direction.outgoing, 'CCCC4444', 'Living room TV', [TransferFile(name: 'movie.mkv', size: 2147483648)], Status.failed, 90000000)..error = 'Interrupted (the app was closed)',
    ]) {
      e.transfers[x.id] = x;
    }
  }
  if (request) {
    e.transfers['r1'] = t('r1', Direction.incoming, 'EEEE6666', 'Clever Heron', [TransferFile(name: 'slides.key', size: 48234496)], Status.requested, 1000);
  }
  return e;
}

Future<void> _fonts() async {
  final jakarta = FontLoader('Jakarta')..addFont(rootBundle.load('assets/fonts/Jakarta.ttf'));
  await jakarta.load();
  final mono = File('C:/Windows/Fonts/consolab.ttf');
  if (mono.existsSync()) {
    final l = FontLoader('monospace')..addFont(Future.value(ByteData.sublistView(mono.readAsBytesSync())));
    await l.load();
  }
}

Future<void> _shot(WidgetTester tester, String name, Engine engine, {Size size = const Size(412, 915), bool dark = false, DeviceKind kind = DeviceKind.phone, Future<void> Function()? act}) async {
  tester.view.physicalSize = size * 2;
  tester.view.devicePixelRatio = 2;
  tester.platformDispatcher.platformBrightnessTestValue = dark ? Brightness.dark : Brightness.light;
  final hop = Hop(engine, kind);
  final palette = dark ? Palette.night : Palette.light;
  final key = GlobalKey();
  await tester.pumpWidget(RepaintBoundary(
    key: key,
    child: HopScope(
      hop: hop,
      child: Colorway(
        palette: palette,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: themeFor(palette),
          builder: (context, child) => Colorway(palette: palette, child: child!),
          home: kind == DeviceKind.watch ? const WatchMain() : const Main(),
        ),
      ),
    ),
  ));
  // Long enough for the first-connect stage to have played.
  for (var i = 0; i < 8; i++) {
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 100)));
    await tester.pump(const Duration(milliseconds: 600));
  }
  if (act != null) {
    await act();
    for (var i = 0; i < 4; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 100)));
      await tester.pump(const Duration(milliseconds: 500));
    }
  }
  final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  await tester.runAsync(() async {
    final ui.Image img = await boundary.toImage(pixelRatio: 2);
    final png = await img.toByteData(format: ui.ImageByteFormat.png);
    Directory('build/shots').createSync(recursive: true);
    File('build/shots/$name.png').writeAsBytesSync(png!.buffer.asUint8List());
  });
  await tester.pumpWidget(const SizedBox());
  await tester.pump(const Duration(seconds: 1));
}

void main() {
  setUpAll(() async {
    if (_on) await _fonts();
  });

  testWidgets('screens', (tester) async {
    for (final dark in [false, true]) {
      final s = dark ? 'dark' : 'light';
      await _shot(tester, 'phone-empty-$s', _engine(devices: false), dark: dark);
      await _shot(tester, 'phone-home-$s', _engine(), dark: dark);
      await _shot(tester, 'phone-busy-$s', _engine(busy: true), dark: dark);
      await _shot(tester, 'phone-request-$s', _engine(request: true), dark: dark);
      await _shot(tester, 'phone-files-$s', _engine(busy: true, history: true), dark: dark, act: () => tester.tap(find.bySemanticsLabel('Files')));
      await _shot(tester, 'phone-settings-$s', _engine(), dark: dark, act: () => tester.tap(find.bySemanticsLabel('Settings')));
      await _shot(tester, 'phone-send-$s', _engine(), dark: dark, act: () => tester.tap(find.bySemanticsLabel('Send').first));
      await _shot(tester, 'phone-connect-$s', _engine(devices: false), dark: dark, act: () => tester.tap(find.bySemanticsLabel(RegExp('^Show it larger'))));
      await _shot(tester, 'tv-home-$s', _engine(), size: const Size(960, 540), kind: DeviceKind.tv, dark: dark);
      await _shot(tester, 'watch-$s', _engine(devices: false), size: const Size(225, 225), kind: DeviceKind.watch, dark: dark);
    }
    await _shot(tester, 'watch-request', _engine(request: true), size: const Size(225, 225), kind: DeviceKind.watch, dark: true);
    await _shot(tester, 'phone-narrow', _engine(busy: true), size: const Size(360, 640));
    addTearDown(tester.view.reset);
  }, skip: !_on);
}
