/// File and folder names from another device are cleaned before anything is written. Mirrors `safeSegment` and
/// `safePath` in `src/core/format.ts`.
final _bad = RegExp(r'[\u0000-\u001f\u007f<>:"/\\|?*~]');
final _edges = RegExp(r'^[\s.]+|[\s.]+$');
final _reserved = RegExp(r'^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$', caseSensitive: false);

String safeSegment(String name, [String fallback = 'file']) {
  var s = name.replaceAll(_bad, '_').replaceAll(_edges, '').trim();
  if (s.isEmpty) s = fallback;
  if (_reserved.hasMatch(s)) s = '_$s';
  if (s.length > 120) {
    final dot = s.lastIndexOf('.');
    final ext = dot > 0 && s.length - dot <= 12 ? s.substring(dot) : '';
    s = s.substring(0, 120 - ext.length) + ext;
  }
  return s;
}

List<String> safePath(String path) =>
    path.split(RegExp(r'[\\/]+')).where((p) => p.isNotEmpty && p != '.' && p != '..').map((p) => safeSegment(p, 'folder')).toList();

/// "0 B", "1.50 KB", "12.3 MB", "512 GB": the same as the Android app's Format.bytes.
String formatBytes(num bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  var v = bytes < 0 ? 0.0 : bytes.toDouble();
  var i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  final s = i == 0 ? '${v.toInt()}' : (v < 10 ? v.toStringAsFixed(2) : (v < 100 ? v.toStringAsFixed(1) : '${v.round()}'));
  return '$s ${units[i]}';
}

/// "12s left", "3m 5s left", "1h 2m left"; empty when it cannot be told.
String formatEta(int remaining, double perSecond) {
  if (perSecond <= 0 || remaining <= 0) return '';
  final s = (remaining / perSecond).ceil();
  if (s < 60) return '${s}s left';
  if (s < 3600) return '${s ~/ 60}m ${s % 60}s left';
  return '${s ~/ 3600}h ${s % 3600 ~/ 60}m left';
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "just now", "5 min ago", "3 h ago", then the date.
String formatAgo(int at, [int? now]) {
  final s = (((now ?? DateTime.now().millisecondsSinceEpoch) - at) ~/ 1000).clamp(0, 1 << 52);
  if (s < 45) return 'just now';
  if (s < 3600) return '${(s ~/ 60).clamp(1, 60)} min ago';
  if (s < 86400) return '${s ~/ 3600} h ago';
  final d = DateTime.fromMillisecondsSinceEpoch(at);
  return '${_months[d.month - 1]} ${d.day}, ${d.year}';
}

bool isUrl(String text) => RegExp(r'^https?://\S+$', caseSensitive: false).hasMatch(text.trim());
