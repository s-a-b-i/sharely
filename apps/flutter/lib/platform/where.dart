// Where this device is, for the distances on the map (the Android app's ui/Where.kt). Only while they are turned on
// and the app is on the screen; the place goes only to connected devices, never to a server.
import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:geolocator/geolocator.dart';

import '../core/engine.dart';
import '../core/models.dart';

Future<bool> mayLocate() async {
  try {
    final p = await Geolocator.checkPermission();
    return p == LocationPermission.always || p == LocationPermission.whileInUse;
  } catch (_) {
    return false;
  }
}

/// Turns the distances on; the system asks for the permission first. Returns false when it was not given.
Future<bool> turnOnDistances(Engine engine) async {
  var ok = await mayLocate();
  if (!ok) {
    try {
      final p = await Geolocator.requestPermission();
      ok = p == LocationPermission.always || p == LocationPermission.whileInUse;
    } catch (_) {
      ok = false;
    }
  }
  if (ok) await engine.updateSettings((s) => s.location = true);
  return ok;
}

/// Where the device is now, or where it last was when nothing new comes in time.
Future<Place?> _locate() async {
  try {
    final at = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.medium, timeLimit: Duration(seconds: 12)));
    return Place(at.latitude, at.longitude);
  } catch (_) {
    try {
      final last = await Geolocator.getLastKnownPosition();
      return last == null ? null : Place(last.latitude, last.longitude);
    } catch (_) {
      return null;
    }
  }
}

/// Keeps this device's place up to date while [on] and the app is on the screen: every 2 minutes, or every 20
/// seconds while it cannot be found.
class KeepPlace extends StatefulWidget {
  const KeepPlace({super.key, required this.engine, required this.on, required this.onOff, required this.child});
  final Engine engine;
  final bool on;

  /// Location is turned off in the system settings.
  final VoidCallback onOff;
  final Widget child;

  @override
  State<KeepPlace> createState() => _KeepPlaceState();
}

class _KeepPlaceState extends State<KeepPlace> with WidgetsBindingObserver {
  Timer? _next;
  bool _shown = true;
  int _run = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _restart();
  }

  @override
  void didUpdateWidget(KeepPlace old) {
    super.didUpdateWidget(old);
    if (old.on != widget.on) _restart();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final shown = state == AppLifecycleState.resumed;
    if (shown == _shown) return;
    _shown = shown;
    _restart();
  }

  void _restart() {
    _next?.cancel();
    final run = ++_run;
    if (!widget.on || !_shown) return;
    unawaited(() async {
      try {
        if (!await Geolocator.isLocationServiceEnabled() && run == _run) widget.onOff();
      } catch (_) {}
      await _tick(run);
    }());
  }

  Future<void> _tick(int run) async {
    final at = await mayLocate() ? await _locate() : null;
    if (run != _run || !mounted) return;
    if (at != null) widget.engine.setPlace(at);
    _next = Timer(Duration(seconds: at != null ? 120 : 20), () => _tick(run));
  }

  @override
  void dispose() {
    _run++;
    _next?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
