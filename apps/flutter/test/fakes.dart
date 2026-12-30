import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dropkiwi/core/codes.dart';
import 'package:dropkiwi/core/models.dart';
import 'package:dropkiwi/core/ports.dart';

/// One end of an in-memory data channel. Frames are delivered asynchronously and in order, like WebRTC.
class MemPipe implements Pipe {
  MemPipe._();
  late MemPipe other;
  final _opened = Completer<void>();
  final _closed = Completer<void>();
  final _messages = StreamController<Object>();
  bool _isClosed = false;
  bool get isClosed => _isClosed;

  /// The channel takes no file bytes any more, though it still looks open.
  bool refuseBytes = false;

  /// Bytes and text frames this end has sent (for assertions).
  final sentText = <String>[];
  int sentBytes = 0;

  static (MemPipe, MemPipe) pair() {
    final a = MemPipe._();
    final b = MemPipe._();
    a.other = b;
    b.other = a;
    return (a, b);
  }

  void open() {
    if (!_opened.isCompleted) _opened.complete();
    if (!other._opened.isCompleted) other._opened.complete();
  }

  @override
  Future<void> get opened => _opened.future;
  @override
  Stream<Object> get messages => _messages.stream;
  @override
  Future<void> get closed => _closed.future;
  @override
  int get bufferedAmount => 0;
  @override
  int? get maxMessageSize => 64 * 1024;
  @override
  bool get direct => false;
  @override
  bool get answered => _opened.isCompleted;
  @override
  set onBufferedLow(void Function()? fn) {}

  @override
  void sendText(String text) {
    if (_isClosed) throw StateError('closed');
    sentText.add(text);
    _queue(text);
  }

  @override
  void sendBytes(Uint8List bytes) {
    if (_isClosed || refuseBytes) throw StateError('closed');
    sentBytes += bytes.length;
    _queue(Uint8List.fromList(bytes));
  }

  /// Frames wait in one ordered queue. With [frameDelay] set, each frame takes that long, like a real network,
  /// so a test can drop the link or cancel halfway.
  static Duration frameDelay = Duration.zero;
  final _pending = <Object>[];
  bool _pumping = false;
  void _queue(Object m) {
    _pending.add(m);
    if (_pumping) return;
    _pumping = true;
    () async {
      while (_pending.isNotEmpty) {
        await Future<void>.delayed(frameDelay);
        if (_pending.isEmpty) break;
        other._deliver(_pending.removeAt(0));
      }
      _pumping = false;
    }();
  }

  void _deliver(Object m) {
    if (!_isClosed) _messages.add(m);
  }

  @override
  void close() {
    if (_isClosed) return;
    _isClosed = true;
    _pending.clear();
    if (!_closed.isCompleted) _closed.complete();
    other.close();
  }
}

/// A signalling server in memory: devices register their peer id and dial each other.
class MemHub {
  final nets = <String, MemNetwork>{};
}

class MemNetwork implements Network {
  MemNetwork(this.hub);
  final MemHub hub;
  String? id;
  final _events = StreamController<NetEvent>.broadcast();
  final _incoming = StreamController<(String, Pipe)>.broadcast();
  final _unavailable = StreamController<String>.broadcast();
  final pipes = <MemPipe>[];

  @override
  Stream<NetEvent> get events => _events.stream;
  @override
  Stream<(String, Pipe)> get incoming => _incoming.stream;
  @override
  Stream<String> get unavailable => _unavailable.stream;

  /// The token of the last start: a restart must keep it (the server refuses the code to another token).
  String token = '';

  @override
  Future<void> start(String id, [String token = '']) async {
    this.id = id;
    this.token = token;
    hub.nets[id] = this;
    scheduleMicrotask(() => _events.add(const NetEvent(NetStatus.online)));
  }

  /// The server says the code is held by another connection, as PeerJS's ID-TAKEN.
  void emitTaken() => _events.add(const NetEvent(NetStatus.starting, null, true));

  /// The server says a device could not be reached.
  void emitUnavailable(String code) => _unavailable.add(peerId(code));

  @override
  Pipe dial(String target) {
    final (mine, theirs) = MemPipe.pair();
    pipes.add(mine);
    peerOf[mine] = target;
    final net = hub.nets[target];
    if (net == null) {
      scheduleMicrotask(() {
        _unavailable.add(target);
        mine.close();
      });
      return mine;
    }
    net.pipes.add(theirs);
    net.peerOf[theirs] = id!;
    scheduleMicrotask(() {
      net._incoming.add((id!, theirs));
      mine.open();
    });
    return mine;
  }

  /// Which device each pipe leads to.
  final peerOf = <MemPipe, String>{};

  /// Sends a message the engine would never send itself, on any open pipe to [code]: a misbehaving device.
  void sendRaw(String code, Map<String, Object?> m) {
    for (final p in pipes) {
      if (!p.isClosed && peerOf[p] == peerId(code)) return p.sendText(jsonEncode(m));
    }
    throw StateError('no open pipe to $code');
  }

  /// Drops every open connection, like Wi-Fi going away.
  void dropAll() {
    for (final p in [...pipes]) {
      p.close();
    }
    pipes.clear();
  }

  @override
  Future<void> stop() async {
    hub.nets.remove(id);
  }
}

class MemStore implements KeyValue {
  final map = <String, String>{};
  @override
  String? get(String key) => map[key];
  @override
  Future<void> set(String key, String value) async => map[key] = value;
}

class MemSink implements FileSink {
  MemSink(this.bytes);
  final BytesBuilder bytes;
  @override
  int get written => bytes.length;
  @override
  Future<void> write(Uint8List data) async => bytes.add(data);
  @override
  Future<int> close() async => bytes.length;
  @override
  Future<void> abort() async {}
}

class MemFiles implements FileStore {
  final partial = <String, BytesBuilder>{};
  final saved = <String, Uint8List>{};

  @override
  Future<FileSink> open(String transferId, int index, String name, int offset) async {
    final key = '$transferId/$index';
    final b = partial[key] ??= BytesBuilder();
    if (b.length > offset) {
      final keep = b.toBytes().sublist(0, offset);
      b
        ..clear()
        ..add(keep);
    }
    return MemSink(b);
  }

  @override
  Future<String> save(Transfer t, int index, List<String> path) async {
    final key = '${t.id}/$index';
    final p = path.join('/');
    saved[p] = partial.remove(key)!.toBytes();
    return p;
  }

  @override
  Future<void> remove(String transferId, int index) async => partial.remove('$transferId/$index');
}
