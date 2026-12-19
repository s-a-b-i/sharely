import 'dart:math';

/// Device codes: 8 characters from an alphabet without look-alikes (no 0/O, 1/I/L, U).
/// Mirrors `src/core/codes.ts` on the website; both must stay identical.
const alphabet = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const codeLength = 8;
const _prefix = 'hopdrop-v1-';

/// The website's address. Invite links and nearby discovery use it.
const defaultSite = 'https://share-ly.netlify.app';

String newCode([Random? random]) {
  final r = random ?? Random.secure();
  return List.generate(codeLength, (_) => alphabet[r.nextInt(alphabet.length)]).join();
}

/// A random lower-case id, used for transfer ids (18 hex characters) and one-time QR keys.
String uid([int length = 18, Random? random]) {
  final r = random ?? Random.secure();
  const hex = '0123456789abcdef';
  return List.generate(length, (_) => hex[r.nextInt(16)]).join();
}

/// Accepts what people type or paste: lower case, spaces, dashes, a whole invite link, O for 0 and so on.
String? normalizeCode(String input) {
  final fromLink = RegExp(r'[#?&]c=([A-Za-z0-9-]+)').firstMatch(input);
  final raw = (fromLink != null ? fromLink.group(1)! : input)
      .toUpperCase()
      .replaceAll(RegExp(r'[\s-]'), '')
      .replaceAll('O', '0')
      .replaceAll(RegExp('[IL]'), '1');
  if (raw.length != codeLength) return null;
  for (final ch in raw.split('')) {
    if (!alphabet.contains(ch)) return null;
  }
  return raw;
}

String formatCode(String code) => code.length == codeLength ? '${code.substring(0, 4)}-${code.substring(4)}' : code;

String peerId(String code) => _prefix + code.toLowerCase();

String? codeFromPeerId(String id) => id.startsWith(_prefix) ? id.substring(_prefix.length).toUpperCase() : null;

/// `https://site/#c=CODE`. Opening it asks the other device to connect (it carries no key, so it is safe to forward).
String? inviteLink(String site, String code) {
  final base = site.trim();
  if (!RegExp(r'^https?://', caseSensitive: false).hasMatch(base)) return null;
  return '${base.replaceAll(RegExp(r'#.*$'), '')}#c=$code';
}

/// What a QR code holds: the invite link plus a one-time key, so the device that scanned it connects without asking.
String qrText(String site, String code, String key) => '${inviteLink(site, code) ?? 'hopdrop:#c=$code'}&k=$key';

/// The one-time key in a scanned QR code.
String? keyOf(String text) => RegExp(r'[#?&]k=([a-z0-9]{8,40})', caseSensitive: false).firstMatch(text)?.group(1);
