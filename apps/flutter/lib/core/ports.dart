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
  void close();
}

enum NetStatus { starting, online, offline, error }

class NetEvent {
  const NetEvent(this.status, [this.error, this.idTaken = false]);
  final NetStatus status;
  final String? error;
  final bool idTaken;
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
