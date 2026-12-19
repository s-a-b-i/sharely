import 'package:flutter/material.dart';

import '../app.dart';
import '../core/codes.dart';
import '../core/models.dart';
import '../core/safe.dart';
import '../platform/io.dart' if (dart.library.js_interop) '../platform/io_web.dart' as io;
import 'theme.dart';

/// The device code as people read it out: XXXX-XXXX in Geist Mono.
class CodeText extends StatelessWidget {
  const CodeText(this.code, {super.key, this.size = 22});
  final String code;
  final double size;
  @override
  Widget build(BuildContext context) => Text(code.isEmpty ? '····-····' : formatCode(code), style: geist(size, weight: FontWeight.w600, mono: true, tracking: size * 0.12));
}

/// A round initial for a device or the user, in the brand violet.
class Avatar extends StatelessWidget {
  const Avatar(this.name, {super.key, this.size = 40, this.online});
  final String name;
  final double size;
  final bool? online;
  @override
  Widget build(BuildContext context) {
    final letter = name.trim().isEmpty ? '?' : name.trim().characters.first.toUpperCase();
    return SizedBox(
      width: size,
      height: size,
      child: Stack(clipBehavior: Clip.none, children: [
        Container(
          width: size,
          height: size,
          decoration: const BoxDecoration(color: K.violetSoft, shape: BoxShape.circle),
          alignment: Alignment.center,
          child: Text(letter, style: geist(size * 0.42, weight: FontWeight.w700, color: K.violetDeep)),
        ),
        // A real presence state, not decoration: green when the device is reachable now.
        if (online != null)
          Positioned(
            right: -1,
            bottom: -1,
            child: Container(
              width: size * 0.3,
              height: size * 0.3,
              decoration: BoxDecoration(color: online! ? K.emerald : const Color(0xFFB9B5C9), shape: BoxShape.circle, border: Border.all(color: K.surface, width: 2)),
            ),
          ),
      ]),
    );
  }
}

String statusLine(Transfer t) {
  final into = t.direction == Direction.incoming ? 'from' : 'to';
  switch (t.status) {
    case Status.queued:
      return 'Waiting for ${t.peerName} to come online';
    case Status.requested:
      return t.direction == Direction.incoming ? 'Waiting for you to accept' : 'Waiting for ${t.peerName}';
    case Status.offered:
      return 'Waiting for ${t.peerName} to accept';
    case Status.active:
      final speed = t.speed > 0 ? ' · ${formatBytes(t.speed)}/s' : '';
      return '${formatBytes(t.done)} of ${formatBytes(t.total)}$speed';
    case Status.paused:
      return t.error ?? 'Paused';
    case Status.done:
      return t.kind == Kind.text ? '${t.direction == Direction.incoming ? 'From' : 'To'} ${t.peerName}' : '${formatBytes(t.total)} $into ${t.peerName}';
    case Status.declined:
      return 'Declined';
    case Status.cancelled:
      return t.error ?? 'Cancelled';
    case Status.failed:
      return t.error ?? 'Failed';
  }
}

IconData fileIcon(String name, String mime) {
  final n = name.toLowerCase();
  if (mime.startsWith('image/') || RegExp(r'\.(jpe?g|png|gif|webp|heic|bmp)$').hasMatch(n)) return Icons.image_outlined;
  if (mime.startsWith('video/') || RegExp(r'\.(mp4|mov|mkv|webm|avi|3gp)$').hasMatch(n)) return Icons.movie_outlined;
  if (mime.startsWith('audio/') || RegExp(r'\.(mp3|m4a|aac|wav|flac|ogg|opus)$').hasMatch(n)) return Icons.music_note_outlined;
  if (n.endsWith('.apk') || n.endsWith('.apks') || n.endsWith('.xapk')) return Icons.android;
  if (RegExp(r'\.(zip|rar|7z|tar|gz)$').hasMatch(n)) return Icons.folder_zip_outlined;
  if (n.endsWith('.pdf')) return Icons.picture_as_pdf_outlined;
  return Icons.insert_drive_file_outlined;
}

/// One transfer: what it is, who it is with, progress, and the one action that makes sense now.
class TransferTile extends StatelessWidget {
  const TransferTile(this.t, {super.key});
  final Transfer t;

  @override
  Widget build(BuildContext context) {
    final engine = AppScope.engineOf(context);
    final title = t.kind == Kind.text ? (t.text ?? '') : (t.files.length == 1 ? t.files.first.name : '${t.files.length} files');
    final icon = t.kind == Kind.text ? Icons.notes_rounded : (t.files.length == 1 ? fileIcon(t.files.first.name, t.files.first.mime) : Icons.folder_copy_outlined);
    final done = t.status == Status.done;
    final bad = t.status == Status.failed || t.status == Status.declined || t.status == Status.cancelled;
    final moving = t.status == Status.active || t.status == Status.paused;
    Widget? action;
    if (!t.finished) {
      action = IconButton(tooltip: 'Cancel', onPressed: () => engine.cancel(t.id), icon: const Icon(Icons.close_rounded, color: K.muted));
    } else if (done && t.direction == Direction.incoming && t.kind == Kind.files && t.files.firstOrNull?.saved != null && !io.isWebBuild) {
      action = TextButton(
        onPressed: () async {
          final err = await io.openReceived(t.files.first.saved!);
          if (err != null) toast('No app can open this file here');
        },
        child: const Text('Open'),
      );
    }
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(children: [
        // File type on the tile; the badge says which way it went and how it ended.
        SizedBox(
          width: 52,
          height: 52,
          child: Stack(clipBehavior: Clip.none, children: [
            Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(color: bad ? const Color(0xFFFBE7E9) : K.violetSoft, borderRadius: BorderRadius.circular(14)),
              child: Icon(icon, color: bad ? K.danger : K.violetDeep),
            ),
            Positioned(
              right: 0,
              bottom: 0,
              child: Container(
                width: 22,
                height: 22,
                decoration: BoxDecoration(
                  color: done ? K.emerald : (bad ? K.danger : K.violet),
                  shape: BoxShape.circle,
                  border: Border.all(color: K.mist, width: 2.5),
                ),
                child: Icon(
                  bad ? Icons.priority_high_rounded : (t.direction == Direction.incoming ? Icons.arrow_downward_rounded : Icons.arrow_upward_rounded),
                  size: 12,
                  color: Colors.white,
                ),
              ),
            ),
          ]),
        ),
        const SizedBox(width: 14),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(15.5, weight: FontWeight.w600)),
            const SizedBox(height: 2),
            Text(statusLine(t), maxLines: 2, overflow: TextOverflow.ellipsis, style: geist(13, color: bad ? K.danger : K.muted)),
            if (moving) ...[
              const SizedBox(height: 8),
              ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: t.progress, minHeight: 5)),
            ],
          ]),
        ),
        ?action,
      ]),
    );
  }
}

/// An empty list's message: says what will appear here and how to make it happen.
class EmptyNote extends StatelessWidget {
  const EmptyNote({super.key, required this.icon, required this.title, required this.body});
  final IconData icon;
  final String title, body;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 12),
        child: Column(children: [
          Icon(icon, size: 30, color: K.muted),
          const SizedBox(height: 10),
          Text(title, textAlign: TextAlign.center, style: geist(16, weight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text(body, textAlign: TextAlign.center, style: geist(14, color: K.muted, height: 1.45)),
        ]),
      );
}

/// "Online", "Connecting…" or "Offline" for this device's link to the connection server.
class MeStatusChip extends StatelessWidget {
  const MeStatusChip(this.me, {super.key});
  final Me me;
  @override
  Widget build(BuildContext context) {
    final (label, color) = switch (me.status) {
      MeStatus.online => ('Online', K.emerald),
      MeStatus.starting => ('Connecting…', K.muted),
      MeStatus.offline => ('Offline', K.danger),
      MeStatus.error => ('Not connected', K.danger),
    };
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Container(width: 8, height: 8, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
      const SizedBox(width: 6),
      Text(label, style: geist(13.5, weight: FontWeight.w600, color: color)),
    ]);
  }
}
