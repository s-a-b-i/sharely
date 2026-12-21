import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';

/// Who a device is, apart from its code: the same scheme as the website (src/core/identity.ts).
///
/// A code can change; the device id stays, so saved devices follow the new code. The id alone proves nothing, so
/// each pair of saved devices swaps a secret key once, and a device proves it is the same one with an HMAC of
/// `dk1|<its code>|<the other's code>` made with the key it gave the other.

final _idRe = RegExp(r'^[A-Za-z0-9_-]{16,64}$');
final _keyRe = RegExp(r'^[A-Za-z0-9_-]{43}$');

bool isDeviceId(Object? v) => v is String && _idRe.hasMatch(v);
bool isKey(Object? v) => v is String && _keyRe.hasMatch(v);

String _b64(List<int> bytes) => base64Url.encode(bytes).replaceAll('=', '');
List<int> _unb64(String s) => base64Url.decode(s + '=' * ((4 - s.length % 4) % 4));

final _rand = Random.secure();
List<int> _random(int n) => List<int>.generate(n, (_) => _rand.nextInt(256));

/// 16 random bytes: 22 characters.
String newDeviceId() => _b64(_random(16));

/// 32 random bytes: 43 characters.
String newKey() => _b64(_random(32));

/// The proof that the device with code [from] is the one that gave [key] to the device with code [to].
String makeProof(String key, String from, String to) => _b64(Hmac(sha256, _unb64(key)).convert(utf8.encode('dk1|$from|$to')).bytes);

bool checkProof(String? key, Object? proof, String from, String to) {
  if (!isKey(key) || proof is! String || proof.length != 43) return false;
  final want = makeProof(key!, from, to);
  var diff = 0;
  for (var i = 0; i < want.length; i++) {
    diff |= want.codeUnitAt(i) ^ proof.codeUnitAt(i);
  }
  return diff == 0;
}

/// The proof for a local (Wi-Fi or hotspot) link from [from] to [to]: like [makeProof], but tied to the TLS
/// certificate the client saw ([fp]) and a fresh [nonce] from the server, so it cannot be replayed or relayed.
String makeLinkProof(String key, String from, String to, String fp, String nonce) =>
    _b64(Hmac(sha256, _unb64(key)).convert(utf8.encode('dklan|$from|$to|$fp|$nonce')).bytes);

bool checkLinkProof(String? key, Object? proof, String from, String to, String fp, String nonce) {
  if (!isKey(key) || proof is! String || proof.length != 43) return false;
  final want = makeLinkProof(key!, from, to, fp, nonce);
  var diff = 0;
  for (var i = 0; i < want.length; i++) {
    diff |= want.codeUnitAt(i) ^ proof.codeUnitAt(i);
  }
  return diff == 0;
}
