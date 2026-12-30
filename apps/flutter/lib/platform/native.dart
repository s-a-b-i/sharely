// The Dart side of the Android code in android/app/src/main/kotlin (App.kt, MainActivity.kt): pickers, the QR
// scanner, files shared from other apps, the background service and notifications. iOS and the web build use Flutter
// plugins for what they have, and do without the rest.
import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:cross_file/cross_file.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../core/models.dart';
import '../core/ports.dart';

enum DeviceKind { phone, tv, watch }

/// A file picked or shared on Android, read in blocks through its content URI.
class UriItem implements OutItem {
  UriItem({required this.uri, required this.name, required this.size, this.mime = '', this.dir = ''});
  final String uri;
  @override
  final String name;
  @override
  final int size;
  @override
  final String mime;
  @override
  final String dir;

  static UriItem of(Map<dynamic, dynamic> m) =>
      UriItem(uri: '${m['uri']}', name: '${m['name']}', size: (m['size'] as num).toInt(), mime: '${m['mime'] ?? ''}', dir: '${m['dir'] ?? ''}');

  @override
  Future<List<int>> read(int offset, int length) async => await Native._app.invokeMethod<Uint8List>('read', {'uri': uri, 'offset': offset, 'length': length}) ?? Uint8List(0);
}

/// A photo, video or song on the phone, for the Send drawer.
class MediaEntry {
  const MediaEntry({required this.uri, required this.name, required this.size, this.mime = '', this.video = false, this.date = 0, this.duration = 0, this.artist});
  final String uri, name, mime;
  final int size, date, duration;
  final bool video;
  final String? artist;

  static MediaEntry of(Map<dynamic, dynamic> m) => MediaEntry(
        uri: '${m['uri']}',
        name: '${m['name']}',
        size: (m['size'] as num).toInt(),
        mime: '${m['mime'] ?? ''}',
        video: m['video'] == true,
        date: (m['date'] as num?)?.toInt() ?? 0,
        duration: (m['duration'] as num?)?.toInt() ?? 0,
        artist: m['artist'] is String && (m['artist'] as String) != '<unknown>' ? m['artist'] as String : null,
      );

  OutItem get item => UriItem(uri: uri, name: name, size: size, mime: mime);
}

/// An installed app, and the APK files it is made of (one, or a base and its parts).
class AppEntry {
  const AppEntry({required this.package, required this.name, required this.parts, required this.size, this.version});
  final String package, name;
  final String? version;
  final List<String> parts;
  final int size;

  static AppEntry of(Map<dynamic, dynamic> m) => AppEntry(
        package: '${m['package']}',
        name: '${m['name']}',
        version: m['version'] is String ? m['version'] as String : null,
        parts: [for (final p in (m['parts'] as List? ?? const [])) '$p'],
        size: (m['size'] as num?)?.toInt() ?? 0,
      );

  /// What goes out: one "Name.apk", or a folder named after the app with every part, which the other phone installs
  /// together.
  List<OutItem> get items {
    final clean = name.replaceAll(RegExp(r'[\\/:*?"<>|]'), ' ').trim();
    final label = clean.isEmpty ? package : clean;
    if (parts.length == 1) return [PathItem(parts.first, name: '$label.apk', mime: apkMime)];
    return [
      for (var i = 0; i < parts.length; i++)
        PathItem(parts[i], name: i == 0 ? 'base.apk' : parts[i].split('/').last, dir: '$label (app)', mime: apkMime),
    ];
  }
}

const apkMime = 'application/vnd.android.package-archive';

/// Something shared from another app, waiting for the user to pick a device.
class Shared {
  const Shared(this.items, this.text, {this.missing = 0});
  final List<OutItem> items;
  final String? text;

  /// How many could not be read.
  final int missing;
}

class Native {
  static const _app = MethodChannel('dropkiwi/native');
  static const _screen = MethodChannel('dropkiwi/screen');
  static const _local = MethodChannel('dropkiwi/local');
  static bool get android => !kIsWeb && Platform.isAndroid;
  static bool get ios => !kIsWeb && Platform.isIOS;

  /// A notification button was pressed (name: yes, no, add, drop, stop; id: the transfer or device).
  static final actions = StreamController<(String, String)>.broadcast();

  /// Another app shared something: call [takeShared].
  static final sharing = StreamController<void>.broadcast();

  /// The hotspot this phone joined went away (the other phone stopped it, or walked off).
  static final hotspotLost = StreamController<void>.broadcast();

  /// An app install finished: null when it worked, otherwise what went wrong.
  static final installed = StreamController<String?>.broadcast();

  /// The phone moved to another network (Wi-Fi to mobile data, another Wi-Fi, or back online).
  static final network = StreamController<void>.broadcast();

  static bool _listening = false;
  static void listen() {
    if (!android || _listening) return;
    _listening = true;
    _app.setMethodCallHandler((call) async {
      final a = call.arguments;
      switch (call.method) {
        case 'action':
          if (a is Map) actions.add(('${a['name']}', '${a['id'] ?? ''}'));
        case 'shared':
          sharing.add(null);
        case 'hotspotLost':
          hotspotLost.add(null);
        case 'network':
          network.add(null);
        case 'installed':
          installed.add(a is String ? a : null);
      }
      return null;
    });
  }

  static Future<T?> _call<T>(MethodChannel ch, String method, [Map<String, Object?>? args]) async {
    if (!android) return null;
    try {
      return await ch.invokeMethod<T>(method, args);
    } on MissingPluginException {
      return null;
    }
  }

  // ---------- the Send drawer's own lists (Android) ----------

  /// Photos, videos and music may be read. True when the user allows all or some of them.
  static Future<bool> askMedia() async => await _call<bool>(_screen, 'askMedia') ?? false;

  /// Photos and videos ([kind] "visual") or music ("audio"), newest first.
  static Future<List<MediaEntry>> media(String kind, {int offset = 0, int limit = 90}) async {
    final list = await _call<List<Object?>>(_screen, 'media', {'kind': kind, 'offset': offset, 'limit': limit}) ?? const [];
    return [for (final m in list.whereType<Map<dynamic, dynamic>>()) MediaEntry.of(m)];
  }

  /// A small picture of a photo or video.
  static Future<Uint8List?> mediaThumb(String uri, int px) async {
    try {
      return await _call<Uint8List>(_screen, 'thumb', {'uri': uri, 'px': px});
    } catch (_) {
      return null;
    }
  }

  /// The apps someone installed, with the files each is made of.
  static Future<List<AppEntry>> apps() async {
    final list = await _call<List<Object?>>(_screen, 'apps') ?? const [];
    return [for (final m in list.whereType<Map<dynamic, dynamic>>()) AppEntry.of(m)];
  }

  static Future<Uint8List?> appIcon(String package, int px) => _call<Uint8List>(_screen, 'appIcon', {'package': package, 'px': px});

  /// A short buzz, for the "Vibrate" alert setting.
  static Future<void> buzz() async {
    try {
      await _call<void>(_app, 'buzz');
    } catch (_) {}
  }

  /// DropKiwi may install apps (the user allows it once on a settings page).
  static Future<bool> askInstall() async => await _call<bool>(_screen, 'askInstall') ?? false;

  /// Installs an app from its APK files; Android asks the user first. Returns what is wrong, or null.
  static Future<String?> install(List<String> paths) => _call<String>(_screen, 'install', {'paths': paths});

  /// TV (leanback), watch, or phone/tablet. iOS and web are phones.
  static Future<DeviceKind> kind() async {
    try {
      final k = await _call<String>(_app, 'kind');
      return k == 'tv' ? DeviceKind.tv : (k == 'watch' ? DeviceKind.watch : DeviceKind.phone);
    } catch (_) {
      return DeviceKind.phone;
    }
  }

  static Future<String?> downloadsDir() async {
    try {
      return await _call<String>(_app, 'downloadsDir');
    } catch (_) {
      return null;
    }
  }

  /// Makes a saved photo or video show up in the gallery.
  static Future<void> scanFile(String path) async {
    try {
      await _call<void>(_app, 'scanFile', {'path': path});
    } catch (_) {}
  }

  /// "Samsung SM-S918B" style model name.
  static Future<String?> model() async {
    try {
      return await _call<String>(_app, 'model');
    } catch (_) {
      return null;
    }
  }

  /// Photos (image), videos (video), any files (files), music (audio) or a whole folder (folder). Empty when nothing
  /// was picked.
  static Future<List<OutItem>> pick(String what) async {
    if (android) {
      final list = await _call<List<Object?>>(_screen, 'pick', {'what': what}) ?? const [];
      return [for (final m in list.whereType<Map<dynamic, dynamic>>()) UriItem.of(m)];
    }
    if (what == 'folder') {
      final dir = await FilePicker.pickDirectory();
      if (dir == null || kIsWeb || dir.scheme != 'file') return const [];
      return folderItems(dir.toFilePath());
    }
    final type = switch (what) { 'media' => FileType.media, 'image' => FileType.image, 'video' => FileType.video, 'audio' => FileType.audio, _ => FileType.any };
    final picked = await FilePicker.pickFiles(type: type);
    return [
      for (final f in picked) XItem(f.xFile, f.name, f.lengthSync() ?? await f.length() ?? 0),
    ];
  }

  /// Every file in a folder and its subfolders, keeping the folder's own name in their paths.
  static Future<List<OutItem>> folderItems(String path) async {
    final root = Directory(path);
    final parent = root.parent.path;
    final out = <OutItem>[];
    await for (final e in root.list(recursive: true, followLinks: false)) {
      if (e is! File || e.uri.pathSegments.last.startsWith('.')) continue;
      final rel = e.parent.path.substring(parent.length).replaceAll('\\', '/').replaceFirst(RegExp('^/'), '');
      out.add(PathItem(e.path, dir: rel));
    }
    return out;
  }

  /// Opens Google's QR scanner. Null when it was closed; throws with a message when it cannot run.
  static Future<String?> scan() async {
    try {
      return await _screen.invokeMethod<String>('scan');
    } on PlatformException catch (e) {
      throw ScanProblem(e.message ?? 'The scanner could not start');
    }
  }

  /// What another app shared, once.
  static Future<Shared?> takeShared() async {
    final m = await _call<Map<dynamic, dynamic>>(_app, 'takeShared');
    if (m == null) return null;
    final files = (m['files'] as List? ?? const []).whereType<Map<dynamic, dynamic>>().map(UriItem.of).toList();
    final text = m['text'] is String ? m['text'] as String : null;
    if (files.isEmpty && text == null) return Shared(const [], null, missing: (m['missing'] as num?)?.toInt() ?? 0);
    return Shared(files, text, missing: (m['missing'] as num?)?.toInt() ?? 0);
  }

  /// Lets go of picked or shared files that will not be sent.
  static Future<void> release(Iterable<OutItem> items) async {
    final uris = [for (final i in items) if (i is UriItem) i.uri];
    if (uris.isNotEmpty) await _call<void>(_app, 'release', {'uris': uris});
  }

  /// A small picture of a received photo or video.
  static Future<Uint8List?> thumb(String path) async {
    try {
      return await _call<Uint8List>(_app, 'thumb', {'path': path});
    } catch (_) {
      return null;
    }
  }

  /// The foreground service that keeps DropKiwi connected while it is not on the screen.
  static Future<void> service(bool on) => _call<void>(_app, 'service', {'on': on});

  /// What the ongoing notification says.
  static Future<void> ongoing(String title, String text, int? percent, bool moving) =>
      _call<void>(_app, 'ongoing', {'title': title, 'text': text, 'percent': percent, 'moving': moving});

  /// A notification for an event. [yes] and [no] are actions as "name:id".
  static Future<void> notify(String key, String title, {String? text, String? yes, String? no, String? open}) =>
      _call<void>(_app, 'notify', {'key': key, 'title': title, 'text': text, 'yes': yes, 'no': no, 'open': open});

  static Future<void> clearNotes() => _call<void>(_app, 'clearNotes');

  /// This device's storage and any memory card or USB drive in it. Empty off Android.
  static Future<List<Volume>> volumes() async {
    if (!android) return const [];
    try {
      final list = await _call<List<Object?>>(_app, 'volumes') ?? const [];
      return [for (final m in list.whereType<Map<dynamic, dynamic>>()) Volume.of(m)];
    } catch (_) {
      return const [];
    }
  }

  /// Whether DropKiwi may read and write anywhere in storage ("All files access").
  static Future<bool> allFiles() async {
    if (!android) return false;
    try {
      return await _call<bool>(_app, 'allFiles') ?? false;
    } catch (_) {
      return false;
    }
  }

  /// What DropKiwi's own file browser may show: photos, videos and music on Android 11 and later (and always the files
  /// DropKiwi received), all storage on older Android.
  static Future<bool> filesAccess() async {
    if (!android) return false;
    try {
      return await _call<bool>(_app, 'filesAccess') ?? false;
    } catch (_) {
      return false;
    }
  }

  /// Whether received files may be saved in any folder the user picks: older Android, or "All files access" (which the
  /// Google Play version does not have). Otherwise only Downloads or DropKiwi's own folder on a memory card.
  static Future<bool> anywhere() async {
    if (!android) return false;
    try {
      return await _call<bool>(_app, 'anywhere') ?? false;
    } catch (_) {
      return false;
    }
  }

  /// Asks for what [filesAccess] needs: Android's photo, video and music question, or the storage one on older Android.
  static Future<bool> askAllFiles() async {
    if (!android) return false;
    try {
      return await _call<bool>(_screen, 'askAllFiles') ?? false;
    } catch (_) {
      return false;
    }
  }

  /// Whether notifications may show (always true before Android 13 unless turned off in settings).
  static Future<bool> notificationsOn() async {
    if (!android) return true;
    try {
      return await _call<bool>(_app, 'notificationsOn') ?? true;
    } catch (_) {
      return true;
    }
  }

  /// Asks to show notifications. True when they may.
  static Future<bool> askNotifications() async {
    if (!android) return true;
    try {
      return await _call<bool>(_screen, 'askNotifications') ?? false;
    } catch (_) {
      return false;
    }
  }

  /// Whether a real app here opens files of this type (TVs answer many with a "not supported" placeholder).
  static Future<bool> canOpen(String mime) async {
    if (!android) return true;
    try {
      return await _call<bool>(_app, 'canOpen', {'mime': mime}) ?? false;
    } catch (_) {
      return false;
    }
  }

  /// Opens the system's Downloads. False when nothing can.
  // ---------- local link ----------

  /// Lets discovery beacons in (many phones drop broadcasts to save power otherwise).
  static Future<void> multicast(bool on) => _call<bool>(_local, 'multicast', {'on': on});

  /// Asks for what making a hotspot needs (Nearby devices, or Location before Android 13).
  static Future<bool> askNearby() async {
    try {
      return await _screen.invokeMethod<bool>('askNearby') ?? false;
    } on MissingPluginException {
      return false;
    }
  }

  /// Starts a hotspot only DropKiwi uses. Throws a [PlatformException] whose message says what is wrong.
  static Future<Hotspot> startHotspot() async {
    final m = await _local.invokeMapMethod<String, Object?>('hotspotStart');
    final ssid = m?['ssid'], pass = m?['pass'];
    if (ssid is! String || ssid.isEmpty || pass is! String) throw PlatformException(code: 'failed', message: 'This device could not start a hotspot');
    return Hotspot(ssid, pass, (m?['sec'] as num?)?.toInt() ?? 1);
  }

  static Future<void> stopHotspot() => _call<bool>(_local, 'hotspotStop');

  /// Joins another phone's hotspot (Android asks the user once). Throws a [PlatformException] that says what is wrong.
  static Future<void> joinHotspot(Hotspot h) => _local.invokeMethod<bool>('join', {'ssid': h.ssid, 'pass': h.pass, 'sec': h.security});

  static Future<void> leaveHotspot() => _call<bool>(_local, 'leave');

  static Future<bool> openDownloads() async => await _call<bool>(_app, 'openDownloads') ?? false;
}

/// A place received files can go: this device's own storage, a memory card or a USB drive.
class Volume {
  const Volume({required this.path, required this.label, required this.removable, required this.primary, required this.free, required this.total});
  factory Volume.of(Map<dynamic, dynamic> m) => Volume(
        path: '${m['path']}',
        label: '${m['label'] ?? 'Storage'}',
        removable: m['removable'] == true,
        primary: m['primary'] == true,
        free: (m['free'] as num?)?.toInt() ?? 0,
        total: (m['total'] as num?)?.toInt() ?? 0,
      );
  final String path, label;
  final bool removable, primary;
  final int free, total;
}

/// Something the file store wants the person to know, such as a memory card that was not there.
final storageNotice = ValueNotifier<String?>(null);

class ScanProblem implements Exception {
  const ScanProblem(this.message);
  final String message;
}

/// A file from the system picker on iOS and the web, read in blocks.
class XItem implements OutItem {
  XItem(this.file, this.name, this.size);
  final XFile file;
  @override
  final String name;
  @override
  final int size;
  @override
  String get dir => '';
  @override
  String get mime => file.mimeType ?? '';

  @override
  Future<List<int>> read(int offset, int length) async {
    final out = BytesBuilder(copy: false);
    await for (final b in file.openRead(offset, (offset + length).clamp(0, size))) {
      out.add(b);
    }
    return out.takeBytes();
  }
}

/// A file on this device, read in blocks so any size works.
class PathItem implements OutItem {
  PathItem(this.path, {String? name, this.dir = '', this.mime = ''})
      : name = name ?? File(path).uri.pathSegments.last,
        size = File(path).lengthSync();
  final String path;
  @override
  final String name;
  @override
  final String dir;
  @override
  final String mime;
  @override
  final int size;

  @override
  Future<List<int>> read(int offset, int length) async {
    final raf = await File(path).open();
    try {
      await raf.setPosition(offset);
      return await raf.read(length);
    } finally {
      await raf.close();
    }
  }
}

/// A hotspot only DropKiwi uses. [security]: Android's SoftApConfiguration security type (1 WPA2, 2 WPA3 with WPA2, 3 WPA3).
class Hotspot {
  const Hotspot(this.ssid, this.pass, [this.security = 1]);
  final String ssid;
  final String pass;
  final int security;
}

/// AES-256-GCM on Android's own crypto (lib/net/lan.dart), on a background queue.
class NativeSealer implements Sealer {
  static const _seal = MethodChannel('dropkiwi/seal');

  Future<Uint8List> _run(String method, Uint8List key, int counter, int type, Uint8List data) async {
    final out = await _seal.invokeMethod<Uint8List>(method, {'k': key, 'n': counter, 't': type, 'd': data});
    if (out == null) throw StateError('No answer from the sealer');
    return out;
  }

  @override
  Future<Uint8List> seal(Uint8List key, int counter, int type, Uint8List data) => _run('seal', key, counter, type, data);
  @override
  Future<Uint8List> open(Uint8List key, int counter, int type, Uint8List data) => _run('open', key, counter, type, data);
}
