import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

enum DeviceKind { phone, tv, watch }

/// An installed Android app that can be sent: its APK files (one, or a base plus splits for app bundles).
class InstalledApp {
  const InstalledApp({required this.name, required this.package, required this.apks, required this.size, this.icon});
  final String name;
  final String package;
  final List<String> apks;
  final int size;
  final Uint8List? icon;
}

/// Small Android-only helpers written in Kotlin (android/app/src/main/kotlin/.../MainActivity.kt).
class Native {
  static const _ch = MethodChannel('dropkiwi/native');
  static bool get _android => !kIsWeb && Platform.isAndroid;

  /// TV (leanback), watch, or phone/tablet. iOS and web are phones.
  static Future<DeviceKind> kind() async {
    if (!_android) return DeviceKind.phone;
    try {
      final k = await _ch.invokeMethod<String>('kind');
      return k == 'tv' ? DeviceKind.tv : (k == 'watch' ? DeviceKind.watch : DeviceKind.phone);
    } catch (_) {
      return DeviceKind.phone;
    }
  }

  static Future<String?> downloadsDir() async {
    if (!_android) return null;
    try {
      return await _ch.invokeMethod<String>('downloadsDir');
    } catch (_) {
      return null;
    }
  }

  /// Makes a saved photo or video show up in the gallery.
  static Future<void> scanFile(String path) async {
    if (!_android) return;
    try {
      await _ch.invokeMethod<void>('scanFile', {'path': path});
    } catch (_) {}
  }

  /// Apps the user installed (not system apps), with their APK paths.
  static Future<List<InstalledApp>> apps() async {
    if (!_android) return const [];
    final list = await _ch.invokeListMethod<Map<dynamic, dynamic>>('apps') ?? const [];
    final out = [
      for (final m in list)
        InstalledApp(
          name: '${m['name']}',
          package: '${m['package']}',
          apks: (m['apks'] as List).map((e) => '$e').toList(),
          size: (m['size'] as num).toInt(),
          icon: m['icon'] as Uint8List?,
        ),
    ]..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
    return out;
  }

  /// "Samsung SM-S918B" style model name, for the default device name.
  static Future<String?> model() async {
    if (!_android) return null;
    try {
      return await _ch.invokeMethod<String>('model');
    } catch (_) {
      return null;
    }
  }
}
