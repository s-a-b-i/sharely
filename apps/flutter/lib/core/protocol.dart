import 'dart:convert';

/// DropKiwi data-channel protocol, version 1. See docs/PROTOCOL.md and `src/core/protocol.ts`.
const protocolVersion = 1;
const appVersion = '1.0.0';

/// Bytes read from disk at once on the sending side, then cut into frames.
const readBlock = 4 * 1024 * 1024;

/// Unacknowledged bytes in flight (sent but not yet written by the receiver).
const window = 24 * 1024 * 1024;

/// Keep the data channel's own buffer below this.
const maxBuffered = 6 * 1024 * 1024;

/// Receiver sends an ack after this many new bytes.
const ackEvery = 2 * 1024 * 1024;
const maxText = 1024 * 1024;

int frameSize(num? maxMessageSize) {
  if (maxMessageSize == null || maxMessageSize <= 0 || !maxMessageSize.isFinite) return 64 * 1024;
  return maxMessageSize.clamp(16 * 1024, 256 * 1024).toInt();
}

/// A control message: a JSON object with a type field `t`. Returns null for anything else.
Map<String, dynamic>? parseMsg(String data) {
  try {
    final m = jsonDecode(data);
    if (m is Map<String, dynamic> && m['t'] is String) return m;
  } catch (_) {}
  return null;
}

String encodeMsg(Map<String, Object?> m) => jsonEncode(m..removeWhere((_, v) => v == null));

/// The largest whole number that is exact on every platform (JavaScript numbers included).
const maxSafeInt = 9007199254740991;

int asInt(Object? v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0;

/// Extra ICE servers, one per line: "stun:host:port" or "turn:host:port|user|password".
List<Map<String, String>> parseIce(String text) {
  final out = <Map<String, String>>[];
  for (final line in text.split('\n')) {
    final parts = line.trim().split('|').map((s) => s.trim()).toList();
    final urls = parts.first;
    if (urls.isEmpty || !RegExp(r'^(stun|turns?):', caseSensitive: false).hasMatch(urls)) continue;
    out.add(parts.length > 1 && parts[1].isNotEmpty ? {'urls': urls, 'username': parts[1], 'credential': parts.length > 2 ? parts[2] : ''} : {'urls': urls});
  }
  return out;
}

const defaultIce = [
  {'urls': 'stun:stun.l.google.com:19302'},
  {'urls': 'stun:stun.cloudflare.com:3478'},
  {'urls': 'stun:global.stun.twilio.com:3478'},
];
