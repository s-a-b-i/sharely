import 'dart:async';

import '../core/models.dart';
import '../core/ports.dart';

/// The internet path (WebRTC through the signalling server) and the local link together. A device heard on the same
/// Wi-Fi or hotspot is called over the local link, which is faster and needs no internet; anyone else over the
/// internet. Without internet this device stays "online" while it has a local network, so nearby devices still work.
class HybridNetwork implements Network, LocalPeers {
  HybridNetwork(this.internet, this.lan) {
    internet.events.listen((e) {
      if (e.idTaken) {
        // The engine counts how long the code stays taken: pass it on as it is.
        _last = null;
        _events.add(e);
      }
      _net = e;
      _emit();
    });
    lan.events.listen((e) {
      _lanUp = e.status == NetStatus.online;
      _emit();
    });
    internet.incoming.listen(_incoming.add);
    lan.incoming.listen(_incoming.add);
    // A device the server cannot find may still be here.
    internet.unavailable.where((id) => !lan.has(id)).listen(_unavailable.add);
  }

  final Network internet;
  final LocalNetwork lan;

  final _events = StreamController<NetEvent>.broadcast();
  final _incoming = StreamController<(String, Pipe)>.broadcast();
  final _unavailable = StreamController<String>.broadcast();
  NetEvent? _net;
  bool _lanUp = false;
  (NetStatus, bool, String?)? _last;

  void _emit() {
    final n = _net;
    final NetEvent out;
    if (n?.status == NetStatus.online) {
      out = const NetEvent(NetStatus.online);
    } else if (_lanUp) {
      out = const NetEvent(NetStatus.online, null, false, true);
    } else if (n != null) {
      out = NetEvent(n.status, n.error);
    } else {
      return;
    }
    final key = (out.status, out.local, out.error);
    if (key == _last) return;
    _last = key;
    _events.add(out);
  }

  @override
  Stream<NetEvent> get events => _events.stream;
  @override
  Stream<(String, Pipe)> get incoming => _incoming.stream;
  @override
  Stream<String> get unavailable => _unavailable.stream;
  @override
  Stream<List<NearbyDevice>> get local => lan.local;

  @override
  Future<void> start(String id, [String token = '']) async {
    // The local link first: it is up in a moment, the server may take a while or never answer.
    await lan.start(id, token);
    await internet.start(id, token);
  }

  @override
  Pipe dial(String id) => lan.has(id) ? lan.dial(id) : internet.dial(id);

  @override
  Future<void> stop() async {
    _last = null;
    await lan.stop();
    await internet.stop();
  }
}
