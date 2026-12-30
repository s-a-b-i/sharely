import 'dart:async';
import 'dart:typed_data';

import 'models.dart';

/// One open WebRTC data channel to another device. Text frames are control messages, binary frames are file bytes.
abstract class Pipe {
  /// Fires once the channel is open, or completes with an error if it never opens.
  Future<void> get opened;

  /// String (control message) or Uint8List (file bytes).
  Stream<Object> get messages;

  /// Fires once when the channel closes for any reason.
  Future<void> get closed;

  void sendText(String text);
  void sendBytes(Uint8List bytes);
  int get bufferedAmount;

  /// SCTP max message size, when the platform reports it.
  int? get maxMessageSize;

  /// Called when the channel's buffer drains below 1 MB.
  set onBufferedLow(void Function()? fn);

  /// The other device answered the call, even if no channel opened (some networks block direct connections).
  bool get answered;

  /// A straight local link (same Wi-Fi or hotspot), not one over the internet.
  bool get direct;
  void close();
}

enum NetStatus { starting, online, offline, error }

class NetEvent {
  const NetEvent(this.status, [this.error, this.idTaken = false, this.local = false]);
  final NetStatus status;
  final String? error;
  final bool idTaken;

  /// Online through the local network only (no internet): nearby devices can still be reached.
  final bool local;
}

/// A network that also hears devices on the same Wi-Fi or hotspot.
abstract class LocalPeers {
  /// Everyone heard on the local network right now, each time the list changes (hidden ones included).
  Stream<List<NearbyDevice>> get local;
}

/// The keys the engine holds for a saved device: [give] is the one this device gave it (to prove itself with),
/// [check] the one it gave this device (to check it with). Both null for a device that is not saved.
typedef LinkKeys = ({String? give, String? check});

/// What this device tells others on the local network.
typedef LanMe = ({String name, String platform, String id, bool hidden});

/// AES-256-GCM for the local link (docs/PROTOCOL.md, "Local link"), done by the platform: Dart's own crypto is far
/// too slow for file bytes. The nonce is 4 zero bytes and [counter] as 8 bytes big-endian; the frame [type] (one byte)
/// is the associated data; the result is the ciphertext followed by the 16-byte tag.
abstract class Sealer {
  Future<Uint8List> seal(Uint8List key, int counter, int type, Uint8List data);

  /// Throws when the bytes were changed or do not belong to this key and counter.
  Future<Uint8List> open(Uint8List key, int counter, int type, Uint8List data);
}

/// The local link's network (lib/net/lan.dart): it can only reach devices it has heard.
abstract class LocalNetwork implements Network, LocalPeers {
  /// Whether [peerId] was heard on the local network lately.
  bool has(String peerId);
}

/// The signalling layer: registers this device's peer id and opens pipes to other ids.
abstract class Network {
  Stream<NetEvent> get events;

  /// Connections other devices opened to this one, with their peer id.
  Stream<(String peer, Pipe pipe)> get incoming;

  /// Peer ids the server reported as unavailable.
  Stream<String> get unavailable;

  /// [token] proves a restart is the same device, so the server hands its code back at once.
  Future<void> start(String id, [String token = '']);
  Pipe dial(String id);
  Future<void> stop();
}

/// Small key-value store (SharedPreferences in the app, a map in tests).
abstract class KeyValue {
  String? get(String key);
  Future<void> set(String key, String value);
}

/// Bytes of one incoming file being written.
abstract class FileSink {
  int get written;
  Future<void> write(Uint8List bytes);

  /// Flushes and returns the number of bytes on disk.
  Future<int> close();
  Future<void> abort();
}

/// Where received files go.
abstract class FileStore {
  /// Opens (or reopens at [offset], for resume) the partial file for one incoming file.
  Future<FileSink> open(String transferId, int index, String name, int offset);

  /// Moves a finished file to its final place ([path] is the safe folder path plus file name). Returns where it went.
  Future<String> save(Transfer t, int index, List<String> path);

  /// Deletes a partial file.
  Future<void> remove(String transferId, int index);
}
