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

String formatBytes(num bytes) {
  if (bytes < 1024) return '${bytes.toInt()} B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  var v = bytes / 1024;
  var i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return '${v >= 100 ? v.toStringAsFixed(0) : v.toStringAsFixed(1)} ${units[i]}';
}

bool isUrl(String text) => RegExp(r'^https?://\S+$', caseSensitive: false).hasMatch(text.trim());
