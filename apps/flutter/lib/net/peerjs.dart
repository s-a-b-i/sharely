import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../core/codes.dart';
import '../core/models.dart';
import '../core/ports.dart';
import '../core/protocol.dart';
import 'socket_io.dart' if (dart.library.js_interop) 'socket_web.dart';

/// Connection events in debug builds (adb logcat -s flutter), to see why a link opened or closed.
void trace(String m) {
  if (kDebugMode) debugPrint('[dk] ${DateTime.now().toIso8601String().substring(11, 23)} $m');
}

/// How long a connection may stay "disconnected" before it is given up. Wi-Fi power saving and a busy network stop
/// packets for a few seconds now and then; WebRTC recovers from that by itself, and closing early turned each such
/// pause into a visible disconnect and reconnect. A link that is really gone reaches "failed" on its own.
const iceGrace = Duration(seconds: 30);

/// PeerJS signalling spoken directly (docs/PROTOCOL.md, section 2), so the app meets the website and the extension on
/// the same server, then WebRTC data channels with raw serialization: text frames for JSON, binary for file bytes.
class PeerJsNetwork implements Network {
  PeerJsNetwork(this.settings);

  /// Read on every start, so a changed server applies on the next reconnect.
  final Settings Function() settings;

  final _events = StreamController<NetEvent>.broadcast();
  final _incoming = StreamController<(String, Pipe)>.broadcast();
  final _unavailable = StreamController<String>.broadcast();
  final _conns = <String, _RtcPipe>{};

  WebSocketChannel? _ws;
  StreamSubscription<dynamic>? _wsSub;
  Timer? _heartbeat, _retry;
  String? _id;
  String _token = '';
  bool _stopped = true;
  int _retryDelay = 1000;
  int _idTaken = 0;

  @override
  Stream<NetEvent> get events => _events.stream;
  @override
  Stream<(String, Pipe)> get incoming => _incoming.stream;
  @override
  Stream<String> get unavailable => _unavailable.stream;

  Uri _url(String id) {
    final s = settings();
    final custom = s.signalHost.trim();
    final secure = custom.isEmpty || s.signalSecure;
    final host = custom.isEmpty ? '0.peerjs.com' : custom;
    final port = custom.isEmpty ? 443 : (s.signalPort > 0 ? s.signalPort : (secure ? 443 : 80));
    var path = custom.isEmpty ? '/' : (s.signalPath.isEmpty ? '/' : s.signalPath);
    if (!path.endsWith('/')) path = '$path/';
    final key = custom.isEmpty ? 'peerjs' : (s.signalKey.isEmpty ? 'peerjs' : s.signalKey);
    // The same token on every connect: the server then hands this device its code back at once after a restart or a
    // network change, instead of refusing it until the old connection times out.
    final token = _token.isNotEmpty ? _token : Random.secure().nextInt(0x7fffffff).toRadixString(36);
    return Uri.parse('${secure ? 'wss' : 'ws'}://$host:$port${path}peerjs?key=$key&id=$id&token=$token&version=1.5.5');
  }

  Map<String, dynamic> get _rtcConfig {
    final s = settings();
    return {
      'iceServers': [...defaultIce, ...parseIce(s.iceServers)],
      'sdpSemantics': 'unified-plan',
    };
  }

  @override
  Future<void> start(String id, [String token = '']) async {
    _id = id;
    _token = token;
    _stopped = false;
    _connect();
  }

  void _connect() {
    if (_stopped || _id == null) return;
    _retry?.cancel();
    _heartbeat?.cancel();
    _wsSub?.cancel();
    _ws?.sink.close();
    _events.add(const NetEvent(NetStatus.starting));
    try {
      final ws = openSocket(_url(_id!));
      _ws = ws;
      // A failed connect is also reported here, besides the stream below.
      ws.ready.ignore();
      _wsSub = ws.stream.listen(_onServer, onDone: () => _lost(ws, 'closed'), onError: (Object e) => _lost(ws, '$e'));
      // The server drops a device after 60 s without a sign of life: every 15 s keeps it well inside that, with a third
      // of the traffic (and of the phone's radio wake-ups) of every 5 s.
      _heartbeat = Timer.periodic(const Duration(seconds: 15), (_) => _sendServer({'type': 'HEARTBEAT'}));
    } catch (e) {
      _lost(null, '$e');
    }
  }

  void _lost(WebSocketChannel? ws, String why) {
    if (ws != null && ws != _ws) return;
    if (_stopped) return;
    trace('server lost: $why, retry in $_retryDelay ms');
    _heartbeat?.cancel();
    // Open data channels keep working without the server; only new connections need it.
    _events.add(const NetEvent(NetStatus.offline));
    _schedule(_retryDelay);
    _retryDelay = min(_retryDelay * 2, 30000);
  }

  void _schedule(int ms) {
    _retry?.cancel();
    _retry = Timer(Duration(milliseconds: ms), _connect);
  }

  /// The server is reachable again (the app came back to the foreground, the network changed): reconnect now.
  void reconnectNow() {
    _retryDelay = 1000;
    _idTaken = 0;
    _connect();
  }

  void _sendServer(Map<String, Object?> m) {
    try {
      _ws?.sink.add(jsonEncode(m));
    } catch (_) {}
  }

  void _onServer(dynamic raw) {
    if (raw is! String) return;
    Map<String, dynamic> m;
    try {
      m = jsonDecode(raw) as Map<String, dynamic>;
    } catch (_) {
      return;
    }
    final src = m['src'] is String ? m['src'] as String : '';
    final payload = m['payload'] is Map ? Map<String, dynamic>.from(m['payload'] as Map) : const <String, dynamic>{};
    switch (m['type']) {
      case 'OPEN':
        trace('server open as $_id');
        _retryDelay = 1000;
        _idTaken = 0;
        _events.add(const NetEvent(NetStatus.online));
      case 'ID-TAKEN':
        trace('server: code in use');
        // Usually this device's own previous connection that the server has not let go of yet.
        _idTaken++;
        final lasting = _idTaken > 6;
        _events.add(NetEvent(lasting ? NetStatus.error : NetStatus.starting,
            lasting ? 'This device code is in use somewhere else, maybe on a phone restored from this one\'s backup. If it stays that way, this device gets a new code by itself in a minute.' : null, true));
        _wsSub?.cancel();
        _ws?.sink.close();
        _ws = null;
        _schedule(lasting ? 10000 : 3000);
      case 'INVALID-KEY':
        _events.add(const NetEvent(NetStatus.error, 'The connection server rejected its key. Check Advanced settings.'));
      case 'ERROR':
        _events.add(NetEvent(NetStatus.offline, '${payload['msg'] ?? 'Connection server error'}'));
      case 'EXPIRE':
        // A message to that device could not be delivered (it is not on the server, or it was away for a moment).
        // Only calls still being set up depend on the server; an open channel does not, so it stays.
        trace('server: expired for $src');
        _unavailable.add(src);
        for (final c in _conns.values.where((c) => c.peer == src && !c.isOpen).toList()) {
          c.close('expired');
        }
      case 'OFFER':
        unawaited(_onOffer(src, payload));
      case 'ANSWER':
        _conns[payload['connectionId']]?.onAnswer(payload);
      case 'CANDIDATE':
        _conns[payload['connectionId']]?.onCandidate(payload);
      case 'LEAVE':
        trace('server: $src left');
        for (final c in _conns.values.where((c) => c.peer == src).toList()) {
          c.close('left');
        }
    }
  }

  Future<void> _onOffer(String src, Map<String, dynamic> payload) async {
    if (payload['type'] != 'data') return;
    final id = '${payload['connectionId'] ?? ''}';
    if (id.isEmpty || _conns.containsKey(id)) return;
    final pipe = _RtcPipe(this, src, id);
    _conns[id] = pipe;
    _incoming.add((src, pipe));
    try {
      await pipe.answer(payload);
    } catch (e) {
      pipe.close('answer failed: $e');
    }
  }

  @override
  Pipe dial(String target) {
    final id = 'dc_${uid(16)}';
    final pipe = _RtcPipe(this, target, id);
    _conns[id] = pipe;
    pipe.offer().catchError((Object e) => pipe.close('offer failed: $e'));
    // A dial that never opens (no answer, ICE failure) is closed so the engine can try again later.
    Timer(const Duration(seconds: 25), () {
      if (!pipe.isOpen) pipe.close('no answer');
    });
    return pipe;
  }

  @override
  Future<void> stop() async {
    _stopped = true;
    _retry?.cancel();
    _heartbeat?.cancel();
    for (final c in _conns.values.toList()) {
      c.close('stopped');
    }
    _conns.clear();
    _sendServer({'type': 'LEAVE', 'dst': _id});
    await _wsSub?.cancel();
    await _ws?.sink.close();
    _ws = null;
  }
}

class _RtcPipe implements Pipe {
  _RtcPipe(this.net, this.peer, this.connectionId);
  final PeerJsNetwork net;
  final String peer;
  final String connectionId;

  RTCPeerConnection? _pc;
  RTCDataChannel? _dc;
  final _opened = Completer<void>();
  final _closed = Completer<void>();
  final _messages = StreamController<Object>();
  final _pendingCandidates = <RTCIceCandidate>[];
  bool _remoteSet = false;
  bool _isClosed = false;
  void Function()? _low;

  bool get isOpen => _opened.isCompleted && !_isClosed;

  @override
  Future<void> get opened => _opened.future;
  @override
  Stream<Object> get messages => _messages.stream;
  @override
  Future<void> get closed => _closed.future;
  /// Bytes on their way to the platform, and bytes it took since it last said how full its buffer is. The plugin's own
  /// number lags behind, and WebRTC drops what does not fit in its buffer (16 MB) without a word.
  int _handing = 0, _unseen = 0;
  bool _answered = false;

  @override
  bool get answered => _answered;
  @override
  int get bufferedAmount => (_dc?.bufferedAmount ?? 0) + _handing + _unseen;
  @override
  int? get maxMessageSize => null;
  @override
  bool get direct => false;
  @override
  set onBufferedLow(void Function()? fn) => _low = fn;

  Future<RTCPeerConnection> _makePc() async {
    final pc = await createPeerConnection(net._rtcConfig);
    if (_isClosed) {
      // Given up while it was being made: nobody else would close it.
      unawaited(pc.dispose());
      throw StateError('closed');
    }
    _pc = pc;
    pc.onIceCandidate = (c) {
      if (c.candidate == null || c.candidate!.isEmpty) return;
      net._sendServer({
        'type': 'CANDIDATE',
        'dst': peer,
        'payload': {
          'candidate': {'candidate': c.candidate, 'sdpMid': c.sdpMid, 'sdpMLineIndex': c.sdpMLineIndex},
          'type': 'data',
          'connectionId': connectionId,
        },
      });
    };
    pc.onIceConnectionState = (s) {
      trace('$peer ice ${s.name.replaceFirst('RTCIceConnectionState', '')}');
      if (s == RTCIceConnectionState.RTCIceConnectionStateFailed || s == RTCIceConnectionState.RTCIceConnectionStateClosed) close('ice ${s.name}');
      if (s == RTCIceConnectionState.RTCIceConnectionStateDisconnected) {
        Timer(iceGrace, () {
          if (pc.iceConnectionState == RTCIceConnectionState.RTCIceConnectionStateDisconnected) close('ice disconnected for ${iceGrace.inSeconds} s');
        });
      }
    };
    pc.onDataChannel = _useChannel;
    return pc;
  }

  void _useChannel(RTCDataChannel dc) {
    _dc = dc;
    dc.bufferedAmountLowThreshold = 1024 * 1024;
    dc.onBufferedAmountLow = (_) => _low?.call();
    dc.onBufferedAmountChange = (_, _) => _unseen = 0;
    dc.onDataChannelState = (s) {
      if (s == RTCDataChannelState.RTCDataChannelOpen && !_opened.isCompleted) {
        trace('$peer channel open');
        _opened.complete();
      }
      if (s == RTCDataChannelState.RTCDataChannelClosed) close('channel closed');
    };
    dc.onMessage = (m) {
      if (_isClosed) return;
      _messages.add(m.isBinary ? m.binary : m.text);
    };
    if (dc.state == RTCDataChannelState.RTCDataChannelOpen && !_opened.isCompleted) _opened.complete();
  }

  /// The side that connects: create the channel and send an OFFER through the server.
  Future<void> offer() async {
    final pc = await _makePc();
    final init = RTCDataChannelInit()..ordered = true;
    _useChannel(await pc.createDataChannel(connectionId, init));
    final desc = await pc.createOffer();
    await pc.setLocalDescription(desc);
    net._sendServer({
      'type': 'OFFER',
      'dst': peer,
      'payload': {
        'sdp': {'type': desc.type, 'sdp': desc.sdp},
        'type': 'data',
        'connectionId': connectionId,
        'label': connectionId,
        'reliable': true,
        'serialization': 'raw',
        'metadata': {'v': protocolVersion},
      },
    });
  }

  /// The side that was called: answer the OFFER; the channel arrives through onDataChannel.
  Future<void> answer(Map<String, dynamic> payload) async {
    final pc = await _makePc();
    final sdp = Map<String, dynamic>.from(payload['sdp'] as Map);
    await pc.setRemoteDescription(RTCSessionDescription('${sdp['sdp']}', '${sdp['type'] ?? 'offer'}'));
    await _flushCandidates();
    final desc = await pc.createAnswer();
    await pc.setLocalDescription(desc);
    net._sendServer({
      'type': 'ANSWER',
      'dst': peer,
      'payload': {
        'sdp': {'type': desc.type, 'sdp': desc.sdp},
        'type': 'data',
        'connectionId': connectionId,
      },
    });
  }

  Future<void> onAnswer(Map<String, dynamic> payload) async {
    final pc = _pc;
    if (pc == null || payload['sdp'] is! Map) return;
    _answered = true;
    final sdp = Map<String, dynamic>.from(payload['sdp'] as Map);
    try {
      await pc.setRemoteDescription(RTCSessionDescription('${sdp['sdp']}', '${sdp['type'] ?? 'answer'}'));
      await _flushCandidates();
    } catch (e) {
      close('bad answer: $e');
    }
  }

  Future<void> onCandidate(Map<String, dynamic> payload) async {
    final c = payload['candidate'];
    if (c is! Map) return;
    final cand = RTCIceCandidate('${c['candidate'] ?? ''}', c['sdpMid'] as String?, (c['sdpMLineIndex'] as num?)?.toInt());
    if (!_remoteSet || _pc == null) {
      _pendingCandidates.add(cand);
      return;
    }
    try {
      await _pc!.addCandidate(cand);
    } catch (_) {}
  }

  Future<void> _flushCandidates() async {
    _remoteSet = true;
    for (final c in [..._pendingCandidates]) {
      try {
        await _pc?.addCandidate(c);
      } catch (_) {}
    }
    _pendingCandidates.clear();
  }

  @override
  void sendText(String text) {
    final dc = _dc;
    if (dc == null || _isClosed) throw StateError('closed');
    dc.send(RTCDataChannelMessage(text)).catchError((Object e) => close('send failed: $e'));
  }

  @override
  void sendBytes(Uint8List bytes) {
    final dc = _dc;
    if (dc == null || _isClosed) throw StateError('closed');
    final n = bytes.length;
    _handing += n;
    dc.send(RTCDataChannelMessage.fromBinary(bytes)).then((_) {
      _handing -= n;
      _unseen += n;
    }, onError: (Object e) {
      _handing -= n;
      close('send failed: $e');
    });
  }

  @override
  void close([String why = 'by the app']) {
    if (_isClosed) return;
    _isClosed = true;
    trace('$peer closed: $why${_opened.isCompleted ? '' : ' (never opened)'}');
    net._conns.remove(connectionId);
    if (!_opened.isCompleted) _opened.completeError(StateError('closed before opening'));
    _opened.future.catchError((_) {});
    if (!_closed.isCompleted) _closed.complete();
    unawaited(_messages.close());
    unawaited(_free(_dc, _pc));
  }

  /// Disposed, not only closed: a closed connection keeps its memory and threads until then, and one is made for every
  /// call to a device that is away.
  static Future<void> _free(RTCDataChannel? dc, RTCPeerConnection? pc) async {
    try {
      await dc?.close();
    } catch (_) {}
    try {
      await pc?.close();
    } catch (_) {}
    try {
      await pc?.dispose();
    } catch (_) {}
  }
}
