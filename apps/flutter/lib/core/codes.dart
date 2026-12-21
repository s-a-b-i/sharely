import 'dart:convert';
import 'dart:math';

/// Device codes: 8 characters from an alphabet without look-alikes (no 0/O, 1/I/L, U).
/// Mirrors `src/core/codes.ts` on the website; both must stay identical.
const alphabet = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const codeLength = 8;
const _prefix = 'hopdrop-v1-';

/// The website's address. Invite links and nearby discovery use it. Same as DEFAULT_SITE in src/core/site.ts.
const defaultSite = 'https://dropkiwi.vercel.app';

/// Where the website was before (src/core/site.ts isOldSite). A device that still remembers it uses the new address.
bool isOldSite(String? site) => RegExp(r'^https://(share-ly|s-h-a-r-e-l-y)\.netlify\.app/?$', caseSensitive: false).hasMatch(site?.trim() ?? '');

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

/// What a code field shows while someone types: upper case, with the dash put in after the fourth character
/// ("k7qm2" becomes "K7QM-2"). Anything that is not a code being typed, such as a pasted invite link, is left as it is.
String typingCode(String text) {
  if (!RegExp(r'^[A-Za-z0-9\s-]*$').hasMatch(text)) return text;
  final raw = text.toUpperCase().replaceAll(RegExp(r'[\s-]'), '');
  return raw.length > 4 ? '${raw.substring(0, 4)}-${raw.substring(4)}' : raw;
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

/// What this device's QR code holds: the website's invite link (the iPhone camera only opens web links). Scanning it
/// is the same as typing the code: the other device still has to accept. Without a website only DropKiwi reads it.
String qrText(String site, String code) {
  final base = site.trim().replaceAll(RegExp(r'#.*$'), '').replaceAll(RegExp(r'/+$'), '');
  return RegExp(r'^https?://', caseSensitive: false).hasMatch(base) ? '$base/#c=$code' : 'hopdrop:#c=$code';
}

/// The website's address inside an invite link, so the app learns it from any DropKiwi QR code.
String? siteOf(String link) => RegExp(r'^(https://[A-Za-z0-9.-]+(?::\d+)?)(?:/[^#?]*)?#c=').firstMatch(link.trim())?.group(1);

/// Checks and tidies a website address someone typed. Null when it is not one.
String? cleanSite(String text) {
  var t = text.trim();
  if (t.isEmpty) return null;
  if (!t.contains('://')) t = 'https://$t';
  final u = Uri.tryParse(t);
  if (u == null || u.scheme != 'https' || u.host.isEmpty || !u.host.contains('.')) return null;
  return 'https://${u.host}${u.hasPort ? ':${u.port}' : ''}';
}

const _adjectives = [
  'Amber', 'Brave', 'Bright', 'Calm', 'Clever', 'Coral', 'Cosmic', 'Crimson', 'Daring', 'Dusty', 'Eager', 'Emerald', //
  'Fancy', 'Frosty', 'Gentle', 'Golden', 'Happy', 'Hidden', 'Indigo', 'Jolly', 'Lively', 'Lucky', 'Lunar', 'Mellow',
  'Misty', 'Noble', 'Olive', 'Polar', 'Proud', 'Quick', 'Rapid', 'Rosy', 'Royal', 'Rusty', 'Sandy', 'Scarlet',
  'Silver', 'Sleepy', 'Snowy', 'Solar', 'Sunny', 'Swift', 'Teal', 'Tiny', 'Velvet', 'Vivid', 'Wild', 'Witty',
];
const _animals = [
  'Badger', 'Bear', 'Beaver', 'Bison', 'Cheetah', 'Crane', 'Dolphin', 'Eagle', 'Falcon', 'Ferret', 'Finch', 'Fox', //
  'Gecko', 'Hawk', 'Hedgehog', 'Heron', 'Ibis', 'Jaguar', 'Koala', 'Lemur', 'Leopard', 'Lion', 'Lynx', 'Marten',
  'Moose', 'Narwhal', 'Ocelot', 'Orca', 'Otter', 'Owl', 'Panda', 'Panther', 'Parrot', 'Pelican', 'Penguin', 'Puffin',
  'Quokka', 'Rabbit', 'Raven', 'Robin', 'Salmon', 'Seal', 'Sparrow', 'Swan', 'Tiger', 'Turtle', 'Walrus', 'Wolf',
];

/// A two-word name made from the code, the same one the website and the Android app show (src/core/names.ts).
String nameOf(String code) {
  var h = 0x811c9dc5;
  for (final c in code.toUpperCase().codeUnits) {
    // 32-bit multiply in two halves: exact on the web too, where numbers are doubles.
    final x = h ^ c;
    h = ((x & 0xffff) * 0x01000193 + (((x >> 16) * 0x01000193) % 0x10000) * 0x10000) % 0x100000000;
  }
  return '${_adjectives[h % _adjectives.length]} ${_animals[(h ~/ _adjectives.length) % _animals.length]}';
}

/// What a hotspot QR code carries besides the code: the hotspot to join and where this device listens on it.
typedef HotspotInvite = ({String ssid, String pass, int security, List<String> addresses, int port});

/// The QR code of a phone that made its own hotspot: the usual invite link, plus `w=` with the hotspot. DropKiwi on
/// the other phone joins the hotspot and connects without internet; anything else just sees an invite link.
String hotspotLink(String site, String code, HotspotInvite h) {
  final w = base64Url.encode(utf8.encode(jsonEncode({'s': h.ssid, 'p': h.pass, 'x': h.security, 'a': h.addresses, 'u': h.port}))).replaceAll('=', '');
  return '${qrText(site, code)}&w=$w';
}

/// The hotspot in a scanned link, or null when there is none (or it does not make sense).
HotspotInvite? hotspotOf(String link) {
  final m = RegExp(r'[#&]w=([A-Za-z0-9_-]+)').firstMatch(link);
  if (m == null) return null;
  try {
    final raw = m.group(1)!;
    final j = jsonDecode(utf8.decode(base64Url.decode(raw + '=' * ((4 - raw.length % 4) % 4))));
    if (j is! Map) return null;
    final ssid = j['s'], pass = j['p'], port = j['u'], addresses = j['a'];
    if (ssid is! String || ssid.isEmpty || ssid.length > 32 || pass is! String || pass.length > 63) return null;
    if (port is! int || port <= 0 || port > 65535 || addresses is! List) return null;
    final ips = [for (final a in addresses.take(8)) if (a is String && RegExp(r'^\d{1,3}(\.\d{1,3}){3}$').hasMatch(a)) a];
    final sec = j['x'];
    return (ssid: ssid, pass: pass, security: sec is int ? sec : 1, addresses: ips, port: port);
  } catch (_) {
    return null;
  }
}
