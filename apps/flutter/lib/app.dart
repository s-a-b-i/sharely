// What the whole app does around the screens, the same as App.kt in the Android app: chimes, notifications while the
// app is not on the screen, the background service, going offline 30 seconds after the app is hidden unless
// "Receive in the background" is on, notification buttons, invite links and files shared from other apps.
import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import 'core/codes.dart';
import 'core/engine.dart';
import 'core/models.dart';
import 'core/safe.dart';
import 'platform/chime.dart';
import 'platform/io.dart' if (dart.library.js_interop) 'platform/io_web.dart' as io;
import 'platform/native.dart';

class Hop with WidgetsBindingObserver {
  Hop(this.engine, this.kind);
  final Engine engine;
  final DeviceKind kind;

  /// Something another app shared, until it is sent or dropped.
  final shared = ValueNotifier<Shared?>(null);

  /// A link or QR code that was opened: what went wrong with it, for the screen to show.
  final linkProblem = ValueNotifier<String?>(null);

  /// The QR link of this device's own hotspot while it is on (devices that scan it join and connect, no internet).
  final hotspot = ValueNotifier<String?>(null);

  /// The name of the other phone's hotspot this one joined from a QR code.
  final joined = ValueNotifier<String?>(null);

  bool _visible = true;
  Timer? _rest;
  bool _awake = false;
  String _summary = '';
  final _subs = <StreamSubscription<Object?>>[];

  void start() {
    WidgetsBinding.instance.addObserver(this);
    Native.listen();
    _subs.add(engine.events.listen(_onEvent));
    _subs.add(engine.changes.listen((_) => _onChange()));
    _subs.add(Native.actions.stream.listen((a) => _onAction(a.$1, a.$2)));
    _subs.add(Native.sharing.stream.listen((_) => _takeShared()));
    _subs.add(Native.hotspotLost.stream.listen((_) {
      if (joined.value == null) return;
      unawaited(leaveHotspot());
      linkProblem.value = "The other phone's hotspot is gone";
    }));
    unawaited(_takeShared());
    if (!io.isWebBuild) {
      final links = AppLinks();
      links.getInitialLink().then((u) => u == null ? null : openLink('$u'));
      _subs.add(links.uriLinkStream.listen((u) => openLink('$u')));
    }
    unawaited(Native.service(true));
    _onChange();
  }

  // ---------- on and off the screen ----------

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final visible = state == AppLifecycleState.resumed;
    if (visible == _visible) return;
    _visible = visible;
    engine.background = !visible;
    if (visible) {
      _rest?.cancel();
      unawaited(Native.clearNotes());
      unawaited(engine.goOnline());
      unawaited(Native.service(true));
    } else {
      _hidden();
    }
  }

  /// How long the app stays reachable after it leaves the screen with nothing happening, when "Receive in the
  /// background" is on. Then it goes offline and its notification goes away, to spare the battery and the network;
  /// opening the app brings it back. "Reachable all day" in Settings leaves this out.
  static const idleFor = Duration(minutes: 10);

  /// The app goes offline once it has been off the screen with nothing happening for a while: right away (at the
  /// first check, 30 seconds on) without "Receive in the background", after [idleFor] with it. Files moving, or a
  /// device asking to send or to connect, count as something happening and start the wait again.
  void _hidden() {
    _rest?.cancel();
    const check = Duration(seconds: 30);
    var quiet = Duration.zero;
    _rest = Timer.periodic(check, (t) {
      if (engine.moving || engine.asking.isNotEmpty || engine.transfers.values.any((x) => x.status == Status.requested)) {
        quiet = Duration.zero;
        return;
      }
      quiet += check;
      if (engine.settings.background && (engine.settings.allDay || quiet < idleFor)) return;
      t.cancel();
      unawaited(engine.goOffline());
      unawaited(Native.service(false));
    });
  }

  // ---------- events ----------

  void _onEvent(EngineEvent e) {
    // Vibrate instead of a chime: one short buzz for what a chime would have said.
    if (!engine.settings.sounds && engine.settings.vibrate && const {'received', 'sent', 'failed', 'request', 'asks'}.contains(e.type)) {
      unawaited(Native.buzz());
    }
    if (engine.settings.sounds) {
      switch (e.type) {
        case 'received':
          Chime.received.play();
        case 'sent':
          Chime.sent.play();
        case 'failed':
          Chime.failed.play();
        case 'request' || 'asks':
          Chime.request.play();
      }
    }
    if (!_visible) _note(e);
  }

  void _note(EngineEvent e) {
    final t = e.transfer;
    switch (e.type) {
      case 'request' when t != null:
        Native.notify(t.id, '${t.peerName} wants to send you ${t.text != null ? 'a text' : t.title}',
            text: t.text != null ? null : formatBytes(t.total), yes: 'yes:${t.id}', no: 'no:${t.id}');
      case 'asks' when e.device != null:
        final d = e.device!;
        Native.notify(d.code, '${d.label} wants to connect', text: d.platform, yes: 'add:${d.code}', no: 'drop:${d.code}');
      case 'received' when t != null:
        final one = t.files.length == 1 ? t.files.first.saved : null;
        Native.notify(t.id, t.text != null ? 'Text from ${t.peerName}' : 'Received ${t.title}', text: t.text ?? 'From ${t.peerName}', open: one);
      case 'failed' when t != null:
        Native.notify(t.id, '${t.title} did not arrive', text: t.error);
      case 'renewed' when e.code != null:
        Native.notify('renewed', 'This phone has a new code', text: 'The old one was in use on another device too. New code: ${formatCode(e.code!)}.');
    }
  }

  void _onAction(String name, String id) {
    switch (name) {
      case 'stop':
        _rest?.cancel();
        unawaited(engine.goOffline());
      case 'yes':
        engine.respond(id, true);
      case 'no':
        engine.respond(id, false);
      case 'add':
        engine.addDevice(id);
      case 'drop':
        engine.removeDevice(id);
    }
  }

  /// The ongoing notification, and the screen kept on while files move.
  void _onChange() {
    final moving = engine.moving;
    if (moving != _awake && !io.isWebBuild) {
      _awake = moving;
      unawaited(moving ? WakelockPlus.enable() : WakelockPlus.disable());
    }
    final t = engine.transfers.values.where((t) => t.status == Status.active).firstOrNull;
    final linked = engine.devices.values.where((d) => d.linked).toList();
    final (String title, String text, int? percent) = t != null
        ? ('${t.incoming ? 'Receiving' : 'Sending'} ${t.title}', '${t.incoming ? 'From' : 'To'} ${t.peerName}', (t.progress * 100).toInt())
        : linked.isNotEmpty
            ? ('Connected to ${linked.map((d) => d.label).join(', ')}', 'Ready to send and receive', null)
            : engine.me.status == MeStatus.online
                ? ('Ready to receive', 'No device connected', null)
                : engine.offline
                    ? ('Offline', 'Open DropKiwi to connect again', null)
                    : ('Connecting…', 'Files arrive once this phone is back online', null);
    final key = '$title|$text|$percent|$moving';
    if (key == _summary) return;
    _summary = key;
    unawaited(Native.ongoing(title, text, percent, moving));
  }

  // ---------- links and shares ----------

  /// An invite link or a scanned QR code: adds the device; it still has to accept. Returns what is wrong, or null.
  /// Adds the device behind a typed, scanned or opened code, once it answers. Returns what is wrong, or null.
  Future<String?> join(String input) async {
    final code = normalizeCode(input);
    if (code == null) return 'That is not a DropKiwi code. A code has 8 letters and numbers, like K7QM-2XPA.';
    if (code == engine.me.code) return "That is this phone's own code. Use the one on the other device.";
    // A scanned code can also tell this phone where the website is, for its own QR code and nearby devices.
    final site = siteOf(input);
    if (site != null && (engine.settings.site.isEmpty || engine.settings.site == defaultSite)) {
      unawaited(engine.updateSettings((s) => s.site = site));
    }
    // A hotspot QR code: on its Wi-Fi first, or the other phone cannot be reached to check.
    final h = hotspotOf(input);
    if (h != null && io.hasLocal) await _joinHotspot(h);
    return engine.reach(code);
  }

  // ---------- sharing without Wi-Fi ----------

  /// Starts a hotspot only DropKiwi uses and makes its QR code. Returns what is wrong, or null.
  Future<String?> startHotspot() async {
    if (!io.hasLocal) return 'Sharing without Wi-Fi works between Android devices';
    if (!await Native.askNearby()) return 'Allow Nearby devices for DropKiwi to make a hotspot';
    final before = (await io.localAddresses()).toSet();
    try {
      final h = await Native.startHotspot();
      // The hotspot's own address shows up a moment after it starts.
      var now = await io.localAddresses();
      for (var i = 0; i < 15 && now.every(before.contains); i++) {
        await Future<void>.delayed(const Duration(milliseconds: 200));
        now = await io.localAddresses();
      }
      final fresh = [...now.where((a) => !before.contains(a)), ...now.where(before.contains)];
      hotspot.value = hotspotLink(engine.site, engine.me.code, (ssid: h.ssid, pass: h.pass, security: h.security, addresses: fresh, port: io.localPort));
      return null;
    } on PlatformException catch (e) {
      return e.message ?? 'This device could not start a hotspot';
    }
  }

  Future<void> stopHotspot() async {
    hotspot.value = null;
    await Native.stopHotspot();
  }

  Future<void> _joinHotspot(HotspotInvite h) async {
    try {
      await Native.joinHotspot(Hotspot(h.ssid, h.pass, h.security));
      joined.value = h.ssid;
      await io.reachLocal(h.addresses, h.port);
    } on PlatformException catch (e) {
      linkProblem.value = e.message ?? "Could not join the other phone's hotspot";
    }
  }

  Future<void> leaveHotspot() async {
    joined.value = null;
    await Native.leaveHotspot();
    await io.refreshLocal();
  }

  void openLink(String link) {
    if (normalizeCode(link) == null) return;
    unawaited(join(link).then((p) => linkProblem.value = p));
  }

  Future<void> _takeShared() async {
    final s = await Native.takeShared();
    if (s == null) return;
    if (s.items.isEmpty && s.text == null) {
      linkProblem.value = 'DropKiwi could not read that';
      return;
    }
    final old = shared.value;
    if (old != null) unawaited(Native.release(old.items));
    shared.value = s;
    if (s.missing > 0) linkProblem.value = '${s.missing} files could not be read';
  }

  /// Sends what was shared to [codes].
  void sendShared(List<String> codes) {
    final s = shared.value;
    if (s == null || codes.isEmpty) return;
    if (s.text != null) {
      engine.sendTextTo(codes, s.text!);
    } else {
      engine.sendFilesTo(codes, s.items);
    }
    shared.value = null;
  }

  void dropShared() {
    final s = shared.value;
    if (s != null) unawaited(Native.release(s.items));
    shared.value = null;
  }

  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (hotspot.value != null) unawaited(Native.stopHotspot());
    if (joined.value != null) unawaited(Native.leaveHotspot());
    _rest?.cancel();
    for (final s in _subs) {
      s.cancel();
    }
  }
}

/// Gives every screen the app.
class HopScope extends InheritedWidget {
  const HopScope({super.key, required this.hop, required super.child});
  final Hop hop;

  static Hop of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<HopScope>()!.hop;

  @override
  bool updateShouldNotify(HopScope old) => old.hop != hop;
}

/// Rebuilds [builder] whenever the engine's state changes.
class EngineBuilder extends StatelessWidget {
  const EngineBuilder({super.key, required this.builder});
  final Widget Function(BuildContext context, Engine engine) builder;
  @override
  Widget build(BuildContext context) {
    final engine = HopScope.of(context).engine;
    return StreamBuilder<void>(stream: engine.changes, builder: (context, _) => builder(context, engine));
  }
}
