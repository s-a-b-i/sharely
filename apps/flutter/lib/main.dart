import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

import 'app.dart';
import 'core/engine.dart';
import 'core/models.dart';
import 'net/peerjs.dart';
import 'platform/io.dart' if (dart.library.js_interop) 'platform/io_web.dart' as io;
import 'platform/native.dart';
import 'platform/stores.dart';
import 'ui/design.dart';
import 'ui/home.dart';
import 'ui/watch.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final store = await PrefsStore.open();
  late final Engine engine;
  final files = await io.openFileStore(() => engine.settings.saveTo);

  // Web test build only: point at a local signalling server and auto-accept, from the page address.
  final test = io.testParams();
  final kind = switch (test['kind']) { 'tv' => DeviceKind.tv, 'watch' => DeviceKind.watch, _ => await Native.kind() };
  final net = PeerJsNetwork(() => engine.settings);
  // Devices on the same Wi-Fi or hotspot talk straight to each other (fast, and without internet). Not in the web
  // test build, which runs against a local signalling server only.
  final network = test['signal'] != null
      ? net
      : io.withLocal(
          net,
          store,
          () => (name: engine.deviceName, platform: engine.platform, id: engine.id, hidden: !engine.settings.discoverable),
          (code) => engine.linkKeys(code),
        );
  engine = Engine(
    network: network,
    store: store,
    files: files,
    platform: _platformName(kind),
    nearbyCall: test['signal'] != null ? null : _nearby,
  );
  if (test['signal'] != null) {
    // Web test build: a local signalling server, no nearby list. Saved before start() so it connects there first.
    final parts = test['signal']!.split(':');
    final s = Settings(signalHost: parts.first, signalPort: int.tryParse(parts.length > 1 ? parts[1] : '') ?? 9000, signalSecure: false, discoverable: false);
    await store.set('settings', jsonEncode(s.toJson()));
  }
  engine.released = (items) => unawaited(Native.release(items));
  if (store.get('name') == null) await store.set('name', test['name'] ?? await _defaultName(kind));
  // Before anything new can arrive; the settings say which folder was chosen.
  final saved = store.get('settings');
  if (saved != null) engine.settings = Settings.fromJson(jsonDecode(saved) as Map<String, dynamic>);
  await io.cleanUpFiles(files);
  await engine.start();
  engine.changes.listen((_) {
    io.exposeForTests('dropkiwiCode', engine.me.code);
    if (test.isNotEmpty) {
      io.exposeForTests('dropkiwiState', jsonEncode([
        for (final t in engine.transfers.values) {'dir': t.direction.name, 'status': t.status.name, 'done': t.done, 'total': t.total, 'error': t.error},
        for (final d in engine.devices.values) {'device': d.code, 'online': d.online, 'paired': d.paired, 'back': d.pairedBack},
      ]));
    }
  });
  io.exposeForTests('dropkiwiCode', engine.me.code);
  if (test['pair'] != null) engine.addDevice(test['pair']!);
  if (test['send'] != null) unawaited(_testSend(engine, test['send']!, int.tryParse(test['mb'] ?? '') ?? 8));
  runApp(DropKiwiApp(engine: engine, kind: kind, net: net));
}

/// Web test build only: once [code] is paired both ways and online, sends [mb] MB of seeded random bytes and
/// publishes their SHA-256 as `window.dropkiwiSent` for the test to compare.
Future<void> _testSend(Engine engine, String code, int mb) async {
  while (true) {
    final d = engine.devices[code];
    if (d != null && d.online && d.pairedBack) break;
    await Future<void>.delayed(const Duration(milliseconds: 300));
  }
  final rnd = Random(7);
  final bytes = Uint8List(mb * 1024 * 1024);
  // Random per 4 KB block, a cheap pattern inside it: varied bytes without stalling the page.
  for (var b = 0; b < bytes.length; b += 4096) {
    final seed = rnd.nextInt(256);
    for (var i = b; i < b + 4096 && i < bytes.length; i++) {
      bytes[i] = (seed + i * 7) & 255;
    }
  }
  io.exposeForTests('dropkiwiSent', sha256.convert(bytes).toString());
  engine.sendFiles(code, [BytesItem('from-flutter.bin', bytes)]);
}

String _platformName(DeviceKind kind) {
  if (io.isWebBuild) return 'DropKiwi app on the web';
  if (io.isIOS) return 'DropKiwi app on iOS';
  return switch (kind) { DeviceKind.tv => 'DropKiwi app on Android TV', DeviceKind.watch => 'DropKiwi app on Wear OS', _ => 'DropKiwi app on Android' };
}

Future<String> _defaultName(DeviceKind kind) async {
  if (io.isIOS) return 'iPhone';
  final model = await Native.model();
  if (model != null && model.trim().isNotEmpty) return model.trim();
  return switch (kind) { DeviceKind.tv => 'Android TV', DeviceKind.watch => 'Watch', _ => 'Android phone' };
}

Future<Map<String, dynamic>?> _nearby(String url, Map<String, Object?> body) async {
  final res = await http.post(Uri.parse(url), headers: {'content-type': 'application/json'}, body: jsonEncode(body)).timeout(const Duration(seconds: 8));
  if (res.statusCode != 200) return null;
  return jsonDecode(res.body) as Map<String, dynamic>;
}

class DropKiwiApp extends StatefulWidget {
  const DropKiwiApp({super.key, required this.engine, required this.kind, required this.net});
  final Engine engine;
  final DeviceKind kind;
  final PeerJsNetwork net;
  @override
  State<DropKiwiApp> createState() => _DropKiwiAppState();
}

class _DropKiwiAppState extends State<DropKiwiApp> with WidgetsBindingObserver {
  late final _hop = Hop(widget.engine, widget.kind)..start();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _network = Native.network.stream.listen((_) {
      if (widget.engine.offline) return;
      widget.engine.networkChanged();
      widget.net.reconnectNow();
      unawaited(io.refreshLocal());
    });
  }

  StreamSubscription<void>? _network;

  @override
  void dispose() {
    _network?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    _hop.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Back in the foreground: the phone may have dropped the server connection while asleep.
    if (state != AppLifecycleState.resumed || widget.engine.offline) return;
    if (widget.engine.me.status != MeStatus.online || widget.engine.me.localOnly) {
      widget.net.reconnectNow();
    } else {
      widget.engine.refresh();
    }
  }

  @override
  void didChangePlatformBrightness() => setState(() {});

  @override
  Widget build(BuildContext context) {
    // Light or dark with the system, like the Android app.
    final palette = MediaQuery.platformBrightnessOf(context) == Brightness.dark ? Palette.night : Palette.light;
    return HopScope(
      hop: _hop,
      child: Colorway(
        palette: palette,
        child: MaterialApp(
          title: 'DropKiwi',
          debugShowCheckedModeBanner: false,
          theme: themeFor(palette),
          // TV remotes and keyboards: Select and Enter press what has the focus.
          shortcuts: {...WidgetsApp.defaultShortcuts, const SingleActivator(LogicalKeyboardKey.select): const ActivateIntent()},
          builder: (context, child) => Colorway(palette: palette, child: child!),
          home: widget.kind == DeviceKind.watch ? const WatchMain() : const Main(),
        ),
      ),
    );
  }
}
