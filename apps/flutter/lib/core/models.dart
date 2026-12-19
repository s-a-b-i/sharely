/// Data the engine keeps and the screens draw. Mirrors the shapes in `src/core/types.ts` where they overlap.
library;

enum Status { queued, requested, offered, active, paused, done, declined, cancelled, failed }

enum Direction { incoming, outgoing }

enum Kind { files, text }

bool isFinished(Status s) => s == Status.done || s == Status.declined || s == Status.cancelled || s == Status.failed;

class Device {
  Device({required this.code, this.name = 'Device', this.platform = '', this.paired = false, this.pairedBack = false, this.online = false, this.lastSeen = 0});
  final String code;
  String name;
  String platform;
  bool paired;
  bool pairedBack;
  bool online;
  int lastSeen;

  Map<String, Object> toJson() => {'code': code, 'name': name, 'platform': platform, 'paired': paired, 'lastSeen': lastSeen};
  static Device fromJson(Map<String, dynamic> j) =>
      Device(code: '${j['code']}', name: '${j['name'] ?? 'Device'}', platform: '${j['platform'] ?? ''}', paired: j['paired'] == true, lastSeen: (j['lastSeen'] as num?)?.toInt() ?? 0);
}

class NearbyDevice {
  const NearbyDevice({required this.code, required this.name, required this.platform});
  final String code;
  final String name;
  final String platform;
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
}

class Transfer {
  Transfer({required this.id, required this.direction, required this.kind, required this.peer, required this.peerName, required this.files, this.text, required this.status, required this.createdAt})
      : total = files.fold(0, (a, f) => a + f.size);
  final String id;
  final Direction direction;
  final Kind kind;
  final String peer;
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
  double get progress => total == 0 ? (status == Status.done ? 1 : 0) : (done / total).clamp(0, 1).toDouble();
}

/// Totals shown on the profile. Only finished file transfers count.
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
  const Me({this.code = '', this.name = '', this.status = MeStatus.starting, this.error, this.key = ''});
  final String code;
  final String name;
  final MeStatus status;
  final String? error;

  /// One-time key in this device's QR code.
  final String key;

  Me copyWith({String? code, String? name, MeStatus? status, String? error, bool clearError = false, String? key}) =>
      Me(code: code ?? this.code, name: name ?? this.name, status: status ?? this.status, error: clearError ? null : (error ?? this.error), key: key ?? this.key);
}

class Settings {
  Settings({this.site = '', this.autoAccept = true, this.discoverable = true, this.signalHost = '', this.signalPort = 443, this.signalPath = '/', this.signalKey = 'peerjs', this.signalSecure = true, this.iceServers = ''});
  String site;
  bool autoAccept;
  bool discoverable;
  String signalHost;
  int signalPort;
  String signalPath;
  String signalKey;
  bool signalSecure;
  String iceServers;

  Map<String, Object> toJson() => {
        'site': site,
        'autoAccept': autoAccept,
        'discoverable': discoverable,
        'signalHost': signalHost,
        'signalPort': signalPort,
        'signalPath': signalPath,
        'signalKey': signalKey,
        'signalSecure': signalSecure,
        'iceServers': iceServers,
      };
  static Settings fromJson(Map<String, dynamic> j) => Settings(
        site: '${j['site'] ?? ''}',
        autoAccept: j['autoAccept'] != false,
        discoverable: j['discoverable'] != false,
        signalHost: '${j['signalHost'] ?? ''}',
        signalPort: (j['signalPort'] as num?)?.toInt() ?? 443,
        signalPath: '${j['signalPath'] ?? '/'}',
        signalKey: '${j['signalKey'] ?? 'peerjs'}',
        signalSecure: j['signalSecure'] != false,
        iceServers: '${j['iceServers'] ?? ''}',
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
