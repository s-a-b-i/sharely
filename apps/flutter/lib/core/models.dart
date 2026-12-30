/// Data the engine keeps and the screens draw. Mirrors the shapes in `src/core/types.ts` and the Android app's
/// `core/Model.kt` where they overlap.
library;

import 'dart:math' as math;

import 'identity.dart';

enum Status { queued, requested, offered, active, paused, done, declined, cancelled, failed }

enum Direction { incoming, outgoing }

enum Kind { files, text }

bool isFinished(Status s) => s == Status.done || s == Status.declined || s == Status.cancelled || s == Status.failed;

/// Where a device is. Only told to devices that are connected on both sides, straight from device to device.
class Place {
  const Place(this.lat, this.lon);
  final double lat;
  final double lon;

  /// Rounded to about ten metres.
  Place rounded() => Place((lat * 1e4).roundToDouble() / 1e4, (lon * 1e4).roundToDouble() / 1e4);

  /// How far [b] is, and in which direction in degrees: 0 is north, 90 is east.
  Way to(Place b) {
    const r = math.pi / 180;
    final p = lat * r;
    final q = b.lat * r;
    final d = (b.lon - lon) * r;
    final h = math.pow(math.sin((q - p) / 2), 2) + math.cos(p) * math.cos(q) * math.pow(math.sin(d / 2), 2);
    final deg = math.atan2(math.sin(d) * math.cos(q), math.cos(p) * math.sin(q) - math.sin(p) * math.cos(q) * math.cos(d)) / r;
    return Way(12742 * math.asin(math.min(1.0, math.sqrt(h))), (deg + 360) % 360);
  }

  @override
  bool operator ==(Object other) => other is Place && other.lat == lat && other.lon == lon;
  @override
  int get hashCode => Object.hash(lat, lon);
}

class Way {
  const Way(this.km, this.deg);
  final double km;
  final double deg;

  /// So close that a position says nothing about the direction.
  bool get here => km < 0.15;

  String get text {
    if (here) return 'Within 150 m';
    if (km < 0.95) return '${(km * 20).round() * 50} m away';
    if (km < 10) return '${km.toStringAsFixed(1)} km away';
    return '${km.round()} km away';
  }
}

/// What is going on with a saved device: the same states as on the website (src/ui/status.ts) and in the Kotlin app.
enum LinkState { connected, asked, away, blocked, offline }

/// A page in the background counts as "still there" this long; after that it is simply offline.
const _awayFor = 12 * 3600 * 1000;

class Device {
  Device({required this.code, this.name = 'Device', this.alias, this.platform = '', this.paired = false, this.pairedBack = false, this.declined = false, this.online = false, this.lastSeen = 0, this.place});
  final String code;
  String name;

  /// The name the user gave it on this device.
  String? alias;

  /// Kept at hand on the Files screen, to send to in one tap. On this device only.
  bool favourite = false;
  String platform;
  bool paired;

  /// They saved this device too.
  bool pairedBack;

  /// It said no to this device's request.
  bool declined;
  bool online;
  int lastSeen;

  /// When its page went to the background (0: it did not). Phones stop such a page after a while; it comes back.
  int awayAt = 0;

  /// It answers, but no direct connection can be made: the two networks block it. Not kept on disk.
  bool blocked = false;

  /// Where it is, if it shares that. Not kept on disk.
  Place? place;

  /// Its lasting device id (stays when its code changes); see identity.dart.
  String? id;

  /// The key it gave this device, to check that a hello under a new code really comes from it.
  String? vk;

  /// The key this device gave it, to prove itself the same way.
  String? pk;

  String get label => alias ?? (name.trim().isEmpty ? 'Device' : name);

  /// Connected for real: saved on both sides and reachable now.
  bool get linked => paired && pairedBack && online;

  LinkState get link {
    if (online) return pairedBack ? LinkState.connected : LinkState.asked;
    if (blocked) return LinkState.blocked;
    if (awayAt > 0 && DateTime.now().millisecondsSinceEpoch - awayAt < _awayFor) return LinkState.away;
    return LinkState.offline;
  }

  /// [link] in a word or two.
  String get short => switch (link) {
        LinkState.connected => 'Connected',
        LinkState.asked => 'Waiting for approval',
        LinkState.blocked => 'Network blocked',
        LinkState.away => 'In the background',
        LinkState.offline => 'Offline',
      };

  /// Asked to connect, and it has not said yes. Nothing goes to it before that.
  bool get asked => paired && online && !pairedBack;

  /// Wants to connect to this device and waits for a yes.
  bool get asking => !paired && online && pairedBack;

  Map<String, Object?> toJson() => {
        'code': code,
        'name': name,
        'alias': alias,
        'platform': platform,
        'paired': paired,
        'lastSeen': lastSeen,
        if (favourite) 'favourite': true,
        if (awayAt > 0) 'awayAt': awayAt,
        if (id != null) 'id': id,
        if (vk != null) 'vk': vk,
        if (pk != null) 'pk': pk,
      };
  static Device fromJson(Map<String, dynamic> j) => Device(
        code: '${j['code']}',
        name: '${j['name'] ?? 'Device'}',
        alias: j['alias'] is String && (j['alias'] as String).isNotEmpty ? j['alias'] as String : null,
        platform: '${j['platform'] ?? ''}',
        paired: j['paired'] == true,
        lastSeen: (j['lastSeen'] as num?)?.toInt() ?? 0,
      )
        ..favourite = j['favourite'] == true
        ..awayAt = (j['awayAt'] as num?)?.toInt() ?? 0
        ..id = isDeviceId(j['id']) ? j['id'] as String : null
        ..vk = isKey(j['vk']) ? j['vk'] as String : null
        ..pk = isKey(j['pk']) ? j['pk'] as String : null;
}

class NearbyDevice {
  const NearbyDevice({required this.code, required this.name, required this.platform, this.id, this.local = false, this.hidden = false});
  final String code;
  final String name;
  final String platform;

  /// Heard on this Wi-Fi or hotspot, so files go straight there without the internet.
  final bool local;

  /// Turned off "Show me to nearby devices": only its saved devices use the local link, it stays off the nearby list.
  final bool hidden;

  /// Its lasting device id, if it sends one: only a hint, the nearby service cannot check it.
  final String? id;

  @override
  bool operator ==(Object other) => other is NearbyDevice && other.code == code && other.name == name && other.platform == platform && other.id == id && other.local == local && other.hidden == hidden;
  @override
  int get hashCode => Object.hash(code, name, platform, id, local, hidden);
}

class TransferFile {
  TransferFile({required this.name, this.dir = '', required this.size, this.mime = '', this.done = 0, this.saved});
  final String name;
  final String dir;
  final int size;
  final String mime;
  int done;

  /// Where a received file was saved.
  String? saved;

  Map<String, Object?> toJson() => {'n': name, 'd': dir, 's': size, 'm': mime, 'u': saved};
  static TransferFile fromJson(Map<String, dynamic> j) =>
      TransferFile(name: '${j['n'] ?? 'file'}', dir: '${j['d'] ?? ''}', size: (j['s'] as num?)?.toInt() ?? 0, mime: '${j['m'] ?? ''}', saved: j['u'] is String ? j['u'] as String : null);
}

class Transfer {
  Transfer({required this.id, required this.direction, required this.kind, required this.peer, required this.peerName, required this.files, this.text, required this.status, required this.createdAt})
      : total = files.fold(0, (a, f) => a + f.size);
  final String id;
  final Direction direction;
  final Kind kind;
  /// The other device's code; follows it when that device changes code.
  String peer;
  String peerName;
  final List<TransferFile> files;
  final String? text;
  final int total;
  int done = 0;
  Status status;
  String? error;
  final int createdAt;
  int? finishedAt;

  /// Bytes per second, smoothed.
  double speed = 0;

  bool get finished => isFinished(status);
  bool get incoming => direction == Direction.incoming;
  double get progress => total == 0 ? (status == Status.done ? 1 : 0) : (done / total).clamp(0, 1).toDouble();

  /// What it is called in lists: the text's first line, the file's name, or the folder and how many files.
  String get title {
    final t = text;
    if (t != null) {
      final first = t.trim().split('\n').first;
      final cut = first.length > 120 ? first.substring(0, 120) : first;
      return cut.trim().isEmpty ? 'Text' : cut;
    }
    if (files.length == 1) return files.first.name;
    final folder = files.isEmpty ? '' : files.first.dir.split('/').first;
    if (folder.isNotEmpty && files.every((f) => f.dir.split('/').first == folder)) return '$folder (${files.length} files)';
    return '${files.length} files';
  }

  Map<String, Object?> toJson() => {
        'id': id,
        'in': incoming,
        'peer': peer,
        'name': peerName,
        'state': status.name,
        'text': text == null ? null : (text!.length > 20000 ? text!.substring(0, 20000) : text),
        'done': done,
        'at': createdAt,
        'error': error,
        'files': [for (final f in files.take(500)) f.toJson()],
      };

  /// Anything unfinished from a previous run cannot continue: the files being sent are no longer open.
  static Transfer fromJson(Map<String, dynamic> j) {
    final state = Status.values.firstWhere((s) => s.name == j['state'], orElse: () => Status.failed);
    final files = j['files'] is List ? (j['files'] as List).whereType<Map<String, dynamic>>().map(TransferFile.fromJson).toList() : <TransferFile>[];
    final text = j['text'] is String ? j['text'] as String : null;
    final t = Transfer(
      id: '${j['id']}',
      direction: j['in'] == true ? Direction.incoming : Direction.outgoing,
      kind: text != null ? Kind.text : Kind.files,
      peer: '${j['peer']}',
      peerName: '${j['name'] ?? 'Device'}',
      files: files,
      text: text,
      status: isFinished(state) ? state : Status.failed,
      createdAt: (j['at'] as num?)?.toInt() ?? 0,
    );
    t.done = ((j['done'] as num?)?.toInt() ?? 0).clamp(0, t.total);
    t.error = isFinished(state) ? (j['error'] is String ? j['error'] as String : null) : 'Interrupted (the app was closed)';
    return t;
  }
}

/// Totals of what was sent and received. Only finished file transfers count.
class Stats {
  Stats({this.sentFiles = 0, this.sentBytes = 0, this.receivedFiles = 0, this.receivedBytes = 0});
  int sentFiles, sentBytes, receivedFiles, receivedBytes;
  Map<String, Object> toJson() => {'sentFiles': sentFiles, 'sentBytes': sentBytes, 'receivedFiles': receivedFiles, 'receivedBytes': receivedBytes};
  static Stats fromJson(Map<String, dynamic> j) {
    int n(String k) => (j[k] as num?)?.toInt() ?? 0;
    return Stats(sentFiles: n('sentFiles'), sentBytes: n('sentBytes'), receivedFiles: n('receivedFiles'), receivedBytes: n('receivedBytes'));
  }
}

enum MeStatus { starting, online, offline, error }

class Me {
  const Me({this.code = '', this.name = '', this.status = MeStatus.starting, this.error, this.place, this.localOnly = false});
  final String code;

  /// The name other devices see: the one typed in Settings, or a two-word name made from the code.
  final String name;
  final MeStatus status;
  final String? error;

  /// Where this device is, while distances are on.
  final Place? place;

  /// Online without internet: only devices on the same Wi-Fi or hotspot can be reached.
  final bool localOnly;

  Me copyWith({String? code, String? name, MeStatus? status, String? error, bool clearError = false, Place? place, bool clearPlace = false, bool? localOnly}) => Me(
        code: code ?? this.code,
        name: name ?? this.name,
        status: status ?? this.status,
        error: clearError ? null : (error ?? this.error),
        place: clearPlace ? null : (place ?? this.place),
        localOnly: localOnly ?? this.localOnly,
      );
}

class Settings {
  Settings({
    this.site = '',
    this.autoAccept = true,
    this.discoverable = true,
    this.sounds = true,
    this.vibrate = false,
    this.background = true,
    this.allDay = false,
    this.location = false,
    this.signalHost = '',
    this.signalPort = 443,
    this.signalPath = '/',
    this.signalKey = 'peerjs',
    this.signalSecure = true,
    this.iceServers = '',
    this.saveTo = '',
    this.saveName = '',
    this.welcomed = false,
  });

  /// The DropKiwi website, for QR codes and nearby devices. Empty: the built-in one.
  String site;

  /// Files from saved devices start without asking. Unknown devices always ask.
  bool autoAccept;
  bool discoverable;

  /// A chime when something connects or arrives.
  bool sounds;

  /// Without the chime: a short buzz instead. Neither is silent.
  bool vibrate;

  /// Keep receiving while the app is closed (a quiet notification shows it). Android only.
  bool background;

  /// With [background]: no end to it. Off unless asked for: it keeps the processor awake all day, which costs battery
  /// and which Google Play counts against an app when it is common (Android vitals, excessive partial wake locks).
  bool allDay;

  /// Show on the map how far away connected devices are, and tell them where this device is.
  bool location;
  String signalHost;
  int signalPort;
  String signalPath;
  String signalKey;
  bool signalSecure;
  String iceServers;

  /// The folder received files go to. Empty: Download/DropKiwi on this device. [saveName] is how it is shown.
  String saveTo;
  String saveName;

  /// The first-run screen that asks for permissions was shown.
  bool welcomed;

  /// Where received files go, in words.
  String get saveLabel => saveTo.isEmpty || saveName.isEmpty ? 'Downloads, in the DropKiwi folder' : saveName;

  Settings copy() => Settings.fromJson(toJson());

  /// The parts that change how this device reaches the connection server.
  String get net => '$signalHost|$signalPort|$signalPath|$signalSecure|$signalKey|$iceServers';

  Map<String, Object> toJson() => {
        'site': site,
        'autoAccept': autoAccept,
        'discoverable': discoverable,
        'sounds': sounds,
        'vibrate': vibrate,
        'background': background,
        'allDay': allDay,
        'location': location,
        'signalHost': signalHost,
        'signalPort': signalPort,
        'signalPath': signalPath,
        'signalKey': signalKey,
        'signalSecure': signalSecure,
        'iceServers': iceServers,
        'saveTo': saveTo,
        'saveName': saveName,
        'welcomed': welcomed,
      };
  static Settings fromJson(Map<String, dynamic> j) => Settings(
        site: '${j['site'] ?? ''}',
        autoAccept: j['autoAccept'] != false,
        discoverable: j['discoverable'] != false,
        sounds: j['sounds'] != false,
        vibrate: j['vibrate'] == true,
        background: j['background'] != false,
        allDay: j['allDay'] == true,
        location: j['location'] == true,
        signalHost: '${j['signalHost'] ?? ''}',
        signalPort: (j['signalPort'] as num?)?.toInt() ?? 443,
        signalPath: '${j['signalPath'] ?? '/'}',
        signalKey: '${j['signalKey'] ?? 'peerjs'}',
        signalSecure: j['signalSecure'] != false,
        iceServers: '${j['iceServers'] ?? ''}',
        saveTo: '${j['saveTo'] ?? ''}',
        saveName: '${j['saveName'] ?? ''}',
        welcomed: j['welcomed'] == true,
      );
}

/// Something the user chose to send: a name, an optional folder path, and a way to read its bytes.
abstract class OutItem {
  String get name;
  String get dir;
  int get size;
  String get mime;

  /// Reads up to [length] bytes from [offset].
  Future<List<int>> read(int offset, int length);
}

class BytesItem implements OutItem {
  BytesItem(this.name, this.bytes, {this.dir = '', this.mime = ''});
  @override
  final String name;
  final List<int> bytes;
  @override
  final String dir;
  @override
  final String mime;
  @override
  int get size => bytes.length;
  @override
  Future<List<int>> read(int offset, int length) async => bytes.sublist(offset, (offset + length).clamp(0, bytes.length));
}
