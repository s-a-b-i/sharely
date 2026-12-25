// Every screen at the sizes it really meets (a TV is only 960 x 540 points, a small phone with large text, a watch).
// It always runs: anything that overflows ("BOTTOM OVERFLOWED BY 57 PIXELS") fails it. With
// `SHOTS=1 flutter test test/shots_test.dart` it also writes PNGs to build/shots, to look at. With STORE=1 it writes the
// Google Play screenshots instead (phone 2160 x 3840, TV 3840 x 2160) to build/store.
// The engine is never started; its state is set by hand below, so nothing goes over a network.
import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:dropkiwi/app.dart';
import 'package:dropkiwi/core/codes.dart';
import 'package:dropkiwi/core/engine.dart';
import 'package:dropkiwi/core/models.dart';
import 'package:dropkiwi/platform/native.dart';
import 'package:dropkiwi/ui/design.dart';
import 'package:dropkiwi/ui/home.dart';
import 'package:dropkiwi/ui/offline.dart';
import 'package:dropkiwi/ui/watch.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

final _on = Platform.environment['SHOTS'] == '1';
final _store = Platform.environment['STORE'] == '1';
const _now = 1766150000000;

Engine _engine({String platform = 'DropKiwi app on Android', bool devices = true, bool one = false, bool busy = false, bool request = false, bool history = false, String? places}) {
  final e = Engine(network: MemNetwork(MemHub()), store: MemStore(), files: MemFiles(), platform: platform, now: () => _now);
  e.me = const Me(code: 'K7QM2XPA', name: 'Pixel 9 Pro', status: MeStatus.online);
  if (one) {
    e.devices['FFFF7777'] = Device(code: 'FFFF7777', name: 'Google Pixel 7a', platform: 'DropKiwi app on Android', paired: true, pairedBack: true, online: true, lastSeen: _now);
  }
  if (devices && !one) {
    e.devices['AAAA2222'] = Device(code: 'AAAA2222', name: 'MacBook Air', platform: 'Chrome on macOS', paired: true, pairedBack: true, online: true, lastSeen: _now);
    e.devices['BBBB3333'] = Device(code: 'BBBB3333', name: "Sara's iPhone", platform: 'DropKiwi app on iOS', paired: true, pairedBack: true, online: true, lastSeen: _now);
    e.devices['CCCC4444'] = Device(code: 'CCCC4444', name: 'Living room TV', platform: 'DropKiwi app on Android TV', paired: true, lastSeen: _now - 7200000);
    e.nearby = const [NearbyDevice(code: 'DDDD5555', name: 'Noble Walrus', platform: 'Firefox on Windows')];
  }
  // Places: 'shared' puts the MacBook and Sara's iPhone in one building 3 km away; 'inside' puts every device in
  // this phone's building.
  if (places != null) {
    const mine = Place(38.7223, -9.1393);
    const there = Place(38.7400, -9.1100);
    e.me = Me(code: e.me.code, name: e.me.name, status: e.me.status, place: mine);
    e.settings.location = true;
    for (final d in e.devices.values) {
      d.place = places == 'inside' ? const Place(38.7224, -9.1394) : (d.code == 'CCCC4444' ? const Place(38.70, -9.20) : there);
    }
    if (places == 'inside') e.nearby = const [];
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
      t('h3', Direction.incoming, 'AAAA2222', 'MacBook Air', const [], Status.done, 9000000, text: 'https://dropkiwi.vercel.app/app'),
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

Future<void> _shot(WidgetTester tester, String name, Engine engine,
    {Size size = const Size(412, 915), bool dark = false, DeviceKind kind = DeviceKind.phone, double text = 1, Future<void> Function()? act, void Function(Hop hop)? prep, double ratio = 2, String? dir}) async {
  tester.view.physicalSize = size * ratio;
  tester.view.devicePixelRatio = ratio;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  tester.platformDispatcher.platformBrightnessTestValue = dark ? Brightness.dark : Brightness.light;
  final hop = Hop(engine, kind);
  prep?.call(hop);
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
  final problem = tester.takeException();
  final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  if (_on || dir != null) {
   await tester.runAsync(() async {
    final ui.Image img = await boundary.toImage(pixelRatio: ratio);
    final png = await img.toByteData(format: ui.ImageByteFormat.png);
    final out = dir ?? 'build/shots';
    Directory(out).createSync(recursive: true);
    File('$out/$name.png').writeAsBytesSync(png!.buffer.asUint8List());
   });
  }
  expect(problem, isNull, reason: '$name: something did not fit');
  await tester.pumpWidget(const SizedBox());
  await tester.pump(const Duration(seconds: 1));
}

void main() {
  setUpAll(() async {
    await _fonts();
  });

  testWidgets('screens', (tester) async {
    for (final dark in [false, true]) {
      final s = dark ? 'dark' : 'light';
      await _shot(tester, 'phone-empty-$s', _engine(devices: false), dark: dark);
      await _shot(tester, 'phone-home-$s', _engine(), dark: dark);
      await _shot(tester, 'phone-busy-$s', _engine(busy: true), dark: dark);
      await _shot(tester, 'phone-request-$s', _engine(request: true), dark: dark);
      await _shot(tester, 'phone-files-$s', _engine(busy: true, history: true), dark: dark, act: () => tester.tap(find.bySemanticsLabel(RegExp(r'^Files'))));
      await _shot(tester, 'phone-settings-$s', _engine(), dark: dark, act: () => tester.tap(find.bySemanticsLabel('Settings')));
      await _shot(tester, 'phone-send-$s', _engine(), dark: dark, act: () => tester.tap(find.bySemanticsLabel('Send').first));
      await _shot(tester, 'phone-connect-$s', _engine(platform: 'DropKiwi app on Android TV', devices: false), dark: dark, act: () => tester.tap(find.bySemanticsLabel(RegExp('^Show it larger'))));
      await _shot(tester, 'phone-shared-$s', _engine(places: 'shared'), dark: dark);
      await _shot(tester, 'phone-inside-$s', _engine(places: 'inside'), dark: dark);
      await _shot(tester, 'tv-home-$s', _engine(platform: 'DropKiwi app on Android TV'), size: const Size(960, 540), kind: DeviceKind.tv, dark: dark);
      await _shot(tester, 'tv-one-$s', _engine(platform: 'DropKiwi app on Android TV', one: true), size: const Size(960, 540), kind: DeviceKind.tv, dark: dark);
      await _shot(tester, 'tv-empty-$s', _engine(platform: 'DropKiwi app on Android TV', devices: false), size: const Size(960, 540), kind: DeviceKind.tv, dark: dark);
      await _shot(tester, 'tv-busy-$s', _engine(platform: 'DropKiwi app on Android TV', one: true, busy: true), size: const Size(960, 540), kind: DeviceKind.tv, dark: dark);
      await _shot(tester, 'tv-settings-$s', _engine(platform: 'DropKiwi app on Android TV', one: true), size: const Size(960, 540), kind: DeviceKind.tv, dark: dark,
          act: () => tester.tap(find.text('Settings').first));
      await _shot(tester, 'tv-files-$s', _engine(platform: 'DropKiwi app on Android TV', one: true, history: true), size: const Size(960, 540), kind: DeviceKind.tv, dark: dark,
          act: () => tester.tap(find.text('Files').first));
      await _shot(tester, 'tv-files-busy-$s', _engine(platform: 'DropKiwi app on Android TV', one: true, busy: true, history: true), size: const Size(960, 540), kind: DeviceKind.tv, dark: dark,
          act: () => tester.tap(find.text('Files').first));
      await _shot(tester, 'watch-$s', _engine(platform: 'DropKiwi app on Wear OS', devices: false), size: const Size(225, 225), kind: DeviceKind.watch, dark: dark);
    }
    await _shot(tester, 'watch-request', _engine(platform: 'DropKiwi app on Wear OS', request: true), size: const Size(225, 225), kind: DeviceKind.watch, dark: true);
    await _shot(tester, 'phone-narrow', _engine(busy: true), size: const Size(360, 640));

    // Sharing without Wi-Fi: the hotspot sheet (on, and when it cannot start), and the line under the top bar.
    final link = hotspotLink(defaultSite, 'K7QM2XPA', (ssid: 'DIRECT-dk-Pixel9Pro', pass: 'q8w7e6r5t4y3', security: 2, addresses: ['192.168.49.1', '10.0.0.12'], port: 47811));
    Future<void> sheet() async => unawaited(openHotspotSheet(tester.element(find.byType(Main))));
    for (final dark in [false, true]) {
      final s = dark ? 'dark' : 'light';
      await _shot(tester, 'phone-hotspot-$s', _engine(), dark: dark, prep: (h) => h.hotspot.value = link, act: sheet);
      await _shot(tester, 'phone-local-$s', _engine()..me = const Me(code: 'K7QM2XPA', name: 'Pixel 9 Pro', status: MeStatus.online, localOnly: true), dark: dark);
    }
    await _shot(tester, 'phone-hotspot-error', _engine(), act: sheet);
    await _shot(tester, 'phone-joined', _engine(), prep: (h) => h.joined.value = 'DIRECT-dk-Pixel9Pro');
    await _shot(tester, 'phone-small-hotspot', _engine(busy: true), size: const Size(320, 568), text: 1.3, prep: (h) => h.hotspot.value = link);
    await _shot(tester, 'phone-small-hotspot-sheet', _engine(), size: const Size(320, 568), text: 1.3, prep: (h) => h.hotspot.value = link, act: sheet);
    // A small phone with the largest common text size, and a 720p TV with large text.
    await _shot(tester, 'phone-small-big-text', _engine(one: true), size: const Size(320, 568), text: 1.3);
    await _shot(tester, 'phone-small-settings', _engine(one: true), size: const Size(320, 568), text: 1.3,
        act: () => tester.tap(find.bySemanticsLabel('Settings')));
    await _shot(tester, 'phone-small-connect', _engine(devices: false), size: const Size(320, 568), text: 1.3,
        act: () => tester.tap(find.bySemanticsLabel(RegExp('^Show it larger'))));
    // The remote's focus on a settings row: a rounded wash and ring, not a square outline.
    await _shot(tester, 'tv-settings-focus', _engine(platform: 'DropKiwi app on Android TV', one: true), size: const Size(960, 540), kind: DeviceKind.tv, act: () async {
      await tester.tap(find.text('Settings').first);
      await tester.pump(const Duration(milliseconds: 600));
      for (var i = 0; i < 3; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
        await tester.pump(const Duration(milliseconds: 200));
      }
    });
    await _shot(tester, 'tv-big-text', _engine(platform: 'DropKiwi app on Android TV', one: true), size: const Size(960, 540), kind: DeviceKind.tv, text: 1.3);
    await _shot(tester, 'watch-small', _engine(platform: 'DropKiwi app on Wear OS', request: true), size: const Size(192, 192), kind: DeviceKind.watch);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  });

  // Google Play screenshots: a 9:16 phone at 2160 x 3840 and a TV at 3840 x 2160 (Play's largest, so they stay sharp), light theme.
  testWidgets('store', (tester) async {
    const phone = Size(360, 640), tv = Size(960, 540), out = 'build/store';
    // On the TV shots the TV is this device, so it is not also in its own list.
    Engine onTv({bool one = false, bool busy = false, bool history = false, bool devices = true}) {
      final e = _engine(platform: 'DropKiwi app on Android TV', one: one, busy: busy, history: history, devices: devices);
      e.me = const Me(code: 'K7QM2XPA', name: 'Living room TV', status: MeStatus.online);
      e.devices.remove('CCCC4444');
      e.transfers.remove('h4');
      return e;
    }
    await _shot(tester, 'phone-1-home', _engine(), size: phone, ratio: 6, dir: out);
    await _shot(tester, 'phone-2-send', _engine(), size: phone, ratio: 6, dir: out, act: () => tester.tap(find.bySemanticsLabel('Send').first));
    await _shot(tester, 'phone-3-busy', _engine(busy: true), size: phone, ratio: 6, dir: out);
    await _shot(tester, 'phone-4-request', _engine(request: true), size: phone, ratio: 6, dir: out);
    await _shot(tester, 'phone-5-files', _engine(busy: true, history: true), size: phone, ratio: 6, dir: out, act: () => tester.tap(find.bySemanticsLabel(RegExp(r'^Files'))));
    await _shot(tester, 'phone-6-connect', _engine(devices: false), size: phone, ratio: 6, dir: out, act: () => tester.tap(find.bySemanticsLabel(RegExp('^Show it larger'))));
    await _shot(tester, 'tv-1-home', onTv(), size: tv, kind: DeviceKind.tv, ratio: 4, dir: out);
    await _shot(tester, 'tv-2-busy', onTv(busy: true), size: tv, kind: DeviceKind.tv, ratio: 4, dir: out);
    await _shot(tester, 'tv-3-files', onTv(one: true, history: true), size: tv, kind: DeviceKind.tv, ratio: 4, dir: out,
        act: () => tester.tap(find.text('Files').first));
    await _shot(tester, 'tv-4-empty', onTv(devices: false), size: tv, kind: DeviceKind.tv, ratio: 4, dir: out);
    addTearDown(tester.view.reset);
  }, skip: !_store);
}
