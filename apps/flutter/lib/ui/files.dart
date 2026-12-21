// What was sent and received, the same as the Files screen in the Android app (ui/Lists.kt): the running transfer
// big at the top, then every transfer as a raised pill, several files at once as a stack.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../core/engine.dart';
import '../core/models.dart';
import '../core/safe.dart';
import '../platform/io.dart' if (dart.library.js_interop) '../platform/io_web.dart' as io;
import '../platform/native.dart';
import 'browse.dart';
import 'design.dart';
import 'home.dart';
import 'icons.dart';
import 'send.dart';
import 'thread.dart';

enum _Show {
  all('All'),
  received('Received'),
  sent('Sent');

  const _Show(this.text);
  final String text;
}

class FilesScreen extends StatefulWidget {
  const FilesScreen({super.key});
  @override
  State<FilesScreen> createState() => _FilesScreenState();
}

class _FilesScreenState extends State<FilesScreen> {
  StreamSubscription<String?>? _installs;

  @override
  void initState() {
    super.initState();
    // Android says how an app install went once its own screen is done: only a failure needs a word.
    _installs = Native.installed.stream.listen((problem) {
      if (problem != null && mounted) toast(context, problem, long: true);
    });
  }

  @override
  void dispose() {
    _installs?.cancel();
    super.dispose();
  }

  _Show _show = _Show.all;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return EngineBuilder(builder: (context, engine) {
      final all = engine.history;
      final active = all.where((t) => t.status == Status.active).firstOrNull;
      final list = all.where((t) => t.id != active?.id && (_show == _Show.all || t.incoming == (_show == _Show.received))).toList();
      final title = Padding(
        padding: const EdgeInsets.only(left: 4, bottom: 12),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Row(children: [
            Expanded(child: Semantics(header: true, child: Text('Files', style: Txt.title.copyWith(color: c.text)))),
            if (all.any((t) => t.finished)) LinkText('Clear', onTap: engine.clearHistory),
          ]),
        ),
      );
      final filters = Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: Row(children: [
          for (final s in _Show.values) ...[
            Raised(
              face: _show == s ? violet : c.surface,
              edge: _show == s ? violetEdge : c.edge,
              rim: _show != s,
              radius: 30,
              raise: 4,
              selected: _show == s,
              label: s.text,
              onTap: () => setState(() => _show = s),
              padding: const EdgeInsets.symmetric(horizontal: 17, vertical: 10),
              child: Text(s.text, style: withWeight(Txt.small, 700).copyWith(color: _show == s ? Colors.white : c.text)),
            ),
            const SizedBox(width: 8),
          ],
          const Spacer(),
          if (!io.isWebBuild)
            RoundButton(Ico.Folder, 'Open Downloads', back: c.surface, size: 42, edge: c.edge, onTap: () async {
              await _openFolder(context);
            }),
        ]),
      );
      List<Widget> rows(bool wide) => [
            if (list.isEmpty && (wide || active == null))
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 60, 24, 0),
                child: Column(children: [
                  Icon24(Ico.Files, size: 40, color: c.muted),
                  const SizedBox(height: 18),
                  Text('Nothing here yet', style: Txt.heading.copyWith(color: c.text)),
                  const SizedBox(height: 6),
                  Text(
                    'Files and texts you send and receive show up here. Received files are in Downloads, in the DropKiwi folder.',
                    textAlign: TextAlign.center,
                    style: Txt.body.copyWith(color: c.muted),
                  ),
                ]),
              ),
            for (final t in list)
              Padding(
                key: ValueKey(t.id),
                padding: const EdgeInsets.only(bottom: 12),
                child: _TransferRow(t: t, engine: engine, onTap: () => _openTransfer(context, t.id)),
              ),
          ];
      return SafeArea(
        bottom: false,
        child: LayoutBuilder(builder: (context, box) {
          // A TV (or any wide screen): the list on the left keeps its filters in reach, and what is moving, or the
          // last one that went through, sits on the right.
          if (box.maxWidth >= 860) {
            final last = all.firstOrNull;
            return Padding(
              padding: const EdgeInsets.fromLTRB(48, 4, 48, 0),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(
                  child: FocusTraversalGroup(
                    child: CustomScrollView(slivers: [
                      SliverPadding(
                        padding: const EdgeInsets.only(bottom: 24),
                        sliver: SliverList.list(children: [title, filters, ...rows(true)]),
                      ),
                    ]),
                  ),
                ),
                const SizedBox(width: 32),
                SizedBox(
                  width: 360,
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.only(top: 60, bottom: 24),
                    child: AnimatedSwitcher(
                      duration: context.still ? Duration.zero : const Duration(milliseconds: 260),
                      child: active != null
                          ? _ActiveCard(key: ValueKey('a${active.id}'), t: active, size: 120, onCancel: () => engine.cancel(active.id))
                          : last != null && last.status == Status.done
                              ? _DoneCard(key: ValueKey('d${last.id}'), t: last)
                              : _Idle(key: const ValueKey('idle')),
                    ),
                  ),
                ),
              ]),
            );
          }
          return Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 620),
              child: CustomScrollView(slivers: [
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(18, 10, 18, barSpace + 10),
                  sliver: SliverList.list(children: [
                    title,
                    if (engine.favourites.isNotEmpty) _Favourites(devices: engine.favourites),
                    if (active != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: _ActiveCard(t: active, onCancel: () => engine.cancel(active.id))),
                    filters,
                    ...rows(false),
                  ]),
                ),
              ]),
            ),
          );
        }),
      );
    });
  }
}

/// Nothing is moving and nothing went through yet: the right side of the wide Files screen says what goes there.
class _Idle extends StatelessWidget {
  const _Idle({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return SizedBox(width: double.infinity, child: Raised(
      face: c.surface,
      edge: c.edge,
      radius: 32,
      raise: 6,
      padding: const EdgeInsets.all(26),
      child: Column(children: [
        Icon24(Ico.Down, size: 30, color: c.muted),
        const SizedBox(height: 12),
        Text('Nothing moving right now', textAlign: TextAlign.center, style: Txt.item.copyWith(color: c.text)),
        const SizedBox(height: 4),
        Text('What you send or receive shows here while it moves.', textAlign: TextAlign.center, style: Txt.small.copyWith(color: c.muted)),
      ]),
    ));
  }
}

/// The last transfer went through: a tick that draws itself, and what it was.
class _DoneCard extends StatelessWidget {
  const _DoneCard({super.key, required this.t});
  final Transfer t;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return SizedBox(width: double.infinity, child: Raised(
      face: c.surface,
      edge: c.edge,
      radius: 32,
      raise: 6,
      padding: const EdgeInsets.fromLTRB(22, 26, 22, 26),
      child: Column(children: [
        Container(
          width: 120,
          height: 120,
          decoration: BoxDecoration(color: c.ok.withValues(alpha: 0.14), shape: BoxShape.circle),
          alignment: Alignment.center,
          child: FilesTick(size: 60, color: c.ok),
        ),
        const SizedBox(height: 16),
        Text(t.incoming ? 'Received from ${t.peerName}' : 'Sent to ${t.peerName}', textAlign: TextAlign.center, maxLines: 2, style: Txt.heading.copyWith(color: c.text)),
        const SizedBox(height: 3),
        Text(t.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.body.copyWith(color: c.muted)),
      ]),
    ));
  }
}

/// The transfer that is running, big.
class _ActiveCard extends StatelessWidget {
  const _ActiveCard({super.key, required this.t, required this.onCancel, this.size = 148});
  final Transfer t;
  final double size;
  final VoidCallback onCancel;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Raised(
      face: c.surface,
      edge: c.edge,
      radius: 32,
      raise: 6,
      padding: const EdgeInsets.all(22),
      child: Column(children: [
        Stack(clipBehavior: Clip.none, children: [
          Liquid(progress: t.progress, size: size, style: Txt.title.copyWith(fontSize: size * 34.5 / 148), empty: c.line, dry: c.text, full: violet, wet: Colors.white),
          Positioned(
            right: 0,
            bottom: 0,
            child: Container(padding: const EdgeInsets.all(3), decoration: BoxDecoration(color: c.surface, shape: BoxShape.circle), child: WayBadge(t.incoming, size: 42)),
          ),
        ]),
        const SizedBox(height: 16),
        Text('${t.incoming ? 'Receiving from' : 'Sending to'} ${t.peerName}', textAlign: TextAlign.center, style: Txt.heading.copyWith(color: c.text)),
        const SizedBox(height: 3),
        Text(t.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.body.copyWith(color: c.muted)),
        Text(_status(t), textAlign: TextAlign.center, style: Txt.small.copyWith(color: c.muted)),
        const SizedBox(height: 16),
        Pill('Cancel', look: Look.soft, height: 48, expand: true, onTap: onCancel),
      ]),
    );
  }
}

String _mimeOf(String name, [String fallback = '']) {
  final ext = name.contains('.') ? name.split('.').last.toLowerCase() : '';
  const known = {
    'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'gif': 'image/gif', 'webp': 'image/webp', 'heic': 'image/heic', 'bmp': 'image/bmp',
    'mp4': 'video/mp4', 'mkv': 'video/x-matroska', 'webm': 'video/webm', 'mov': 'video/quicktime', '3gp': 'video/3gpp', 'avi': 'video/x-msvideo', 'm4v': 'video/mp4',
    'mp3': 'audio/mpeg', 'm4a': 'audio/mp4', 'aac': 'audio/aac', 'wav': 'audio/wav', 'ogg': 'audio/ogg', 'flac': 'audio/flac', 'opus': 'audio/opus',
    'zip': 'application/zip', 'rar': 'application/x-rar', 'tar': 'application/x-tar', 'gz': 'application/gzip', '7z': 'application/x-7z-compressed',
    'apk': 'application/vnd.android.package-archive', 'pdf': 'application/pdf', 'txt': 'text/plain',
  };
  return known[ext] ?? (fallback.isEmpty ? 'application/octet-stream' : fallback);
}

/// What kind of thing it is, as an icon.
Glyph _kind(Transfer t) {
  final text = t.text;
  if (text != null) return isUrl(text) ? Ico.Link : Ico.Type;
  if (t.files.length != 1) return Ico.Folder;
  final mime = _mimeOf(t.files.first.name, t.files.first.mime);
  if (mime.startsWith('image/')) return Ico.Image;
  if (mime.startsWith('video/')) return Ico.Video;
  if (mime.startsWith('audio/')) return Ico.Music;
  if (RegExp('zip|rar|tar|7z|gzip').hasMatch(mime)) return Ico.Archive;
  if (mime.contains('android.package')) return Ico.Package;
  return Ico.Text;
}

/// Small previews of pictures and videos, kept while the app runs.
final _previews = <String, Uint8List?>{};

/// The picture itself where there is one, with the direction on its corner; else the direction alone.
class _Face extends StatefulWidget {
  const _Face({required this.t, required this.f, required this.size});
  final Transfer t;
  final TransferFile? f;
  final double size;
  @override
  State<_Face> createState() => _FaceState();
}

class _FaceState extends State<_Face> {
  Uint8List? _picture;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(_Face old) {
    super.didUpdateWidget(old);
    if (old.f?.saved != widget.f?.saved) _load();
  }

  Future<void> _load() async {
    final f = widget.f;
    final path = f?.saved;
    _picture = null;
    if (path == null || io.isWebBuild) return;
    final mime = _mimeOf(f!.name);
    if (!mime.startsWith('image/') && !mime.startsWith('video/')) return;
    if (_previews.containsKey(path)) {
      _picture = _previews[path];
      return;
    }
    final got = await Native.thumb(path);
    _previews[path] = got;
    while (_previews.length > 80) {
      _previews.remove(_previews.keys.first);
    }
    if (mounted && widget.f?.saved == path) setState(() => _picture = got);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final s = widget.size;
    final picture = _picture;
    if (picture == null) return WayBadge(widget.t.incoming, size: s);
    return SizedBox.square(
      dimension: s,
      child: Stack(clipBehavior: Clip.none, children: [
        ClipRRect(borderRadius: BorderRadius.circular(s * 0.34), child: Image.memory(picture, width: s, height: s, fit: BoxFit.cover, gaplessPlayback: true)),
        Positioned(
          right: -5,
          bottom: -4,
          child: Container(padding: const EdgeInsets.all(2), decoration: BoxDecoration(color: c.surface, shape: BoxShape.circle), child: WayBadge(widget.t.incoming, size: s * 0.46)),
        ),
      ]),
    );
  }
}

/// Room for the cards that show below a stack.
const _under = 17.0;

/// The edges of two more cards underneath.
class _StackPainter extends CustomPainter {
  _StackPainter(this.face, this.edge);
  final Color face, edge;
  @override
  void paint(Canvas canvas, Size size) {
    for (var i = 2; i >= 1; i--) {
      final inset = 14.0 * i;
      final bottom = size.height - _under + 8.5 * i;
      final w = size.width - 2 * inset;
      const r = Radius.circular(26);
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(inset, bottom - 60, w, 60), r), Paint()..color = edge);
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(inset + 1, bottom - 64, w - 2, 60), r), Paint()..color = face);
    }
  }

  @override
  bool shouldRepaint(_StackPainter o) => o.face != face || o.edge != edge;
}

/// One transfer as a raised pill. Several files at once are one stack; tapping it shows them all.
class _TransferRow extends StatelessWidget {
  const _TransferRow({required this.t, required this.engine, required this.onTap});
  final Transfer t;
  final Engine engine;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final many = t.files.length > 1;
    final who = '${t.status == Status.done ? (t.incoming ? 'Received from' : 'Sent to') : (t.incoming ? 'From' : 'To')} ${t.peerName}';
    Widget? end;
    if (!t.finished && t.status != Status.requested) {
      end = RoundButton(Ico.Close, 'Cancel', tint: c.muted, onTap: () => engine.cancel(t.id));
    } else if (engine.canRetry(t.id) && t.status != Status.done) {
      end = RoundButton(Ico.Retry, 'Try again', tint: c.accent, onTap: () => engine.retry(t.id));
    } else if (t.status == Status.done) {
      end = Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: Icon24(_kind(t), size: 20, color: c.muted));
    }
    final row = Raised(
      face: c.surface,
      edge: c.edge,
      label: many ? 'Show all files' : 'Details',
      onTap: onTap,
      padding: const EdgeInsets.fromLTRB(12, 11, 8, 11),
      child: Column(children: [
        Row(children: [
          _Face(t: t, f: t.files.length == 1 ? t.files.first : null, size: 48),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(color: c.text)),
              Text(who, maxLines: 1, overflow: TextOverflow.ellipsis, style: withWeight(Txt.small, 700).copyWith(color: t.incoming ? c.ok : c.accent)),
              Text(_status(t), maxLines: 2, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: t.status == Status.failed ? c.bad : c.muted)),
            ]),
          ),
          const SizedBox(width: 6),
          ?end,
        ]),
        if (t.status == Status.paused || t.status == Status.active)
          Padding(padding: const EdgeInsets.only(top: 12, right: 6), child: Bar(t.progress, paused: t.status == Status.paused)),
      ]),
    );
    if (!many) return row;
    return CustomPaint(painter: _StackPainter(c.surface, c.edge), child: Padding(padding: const EdgeInsets.only(bottom: _under), child: row));
  }
}

String _status(Transfer t) {
  switch (t.status) {
    case Status.queued:
      return 'Waiting for ${t.peerName}';
    case Status.offered:
      return 'Waiting for ${t.peerName} to accept';
    case Status.requested:
      return 'Waiting for you';
    case Status.active:
      final speed = t.speed > 0 ? ', ${formatBytes(t.speed)}/s' : '';
      final eta = formatEta(t.total - t.done, t.speed);
      return '${formatBytes(t.done)} of ${formatBytes(t.total)}$speed${eta.isEmpty ? '' : ', $eta'}';
    case Status.paused:
      return t.error ?? 'Paused';
    case Status.done:
      return '${formatAgo(t.createdAt)}${t.text == null ? ', ${formatBytes(t.total)}' : ''}';
    case Status.failed || Status.cancelled || Status.declined:
      return t.error ?? (t.status == Status.failed ? 'Failed' : (t.status == Status.declined ? 'Declined' : 'Cancelled'));
  }
}

/// Favourite devices, kept at hand: a tap opens the Send drawer for that one device.
class _Favourites extends StatelessWidget {
  const _Favourites({required this.devices});
  final List<Device> devices;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.only(left: 4, bottom: 6), child: Text('Send to a favourite', style: withWeight(Txt.small, 700).copyWith(color: c.muted))),
        SizedBox(
          height: 108,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: devices.length,
            separatorBuilder: (_, _) => const SizedBox(width: 4),
            itemBuilder: (context, i) {
              final d = devices[i];
              return DeviceBubble(
                device: d,
                picked: false,
                onTap: () => d.asked ? toast(context, 'Waiting for ${d.label} to say yes') : openSendDrawer(context, codes: [d.code], toggle: (_) {}, only: d.code),
                onHold: () => openDeviceMenu(context, d),
              );
            },
          ),
        ),
      ]),
    );
  }
}

/// Apps that came in: their files grouped as each was sent (one "Name.apk", or a folder "Name (app)" with its parts).
List<(String, List<String>)> _receivedApps(Transfer t) {
  if (!t.incoming || !Native.android) return const [];
  final groups = <String, List<String>>{};
  for (final f in t.files) {
    final path = f.saved;
    if (path == null || !f.name.toLowerCase().endsWith('.apk')) continue;
    final key = f.dir.isEmpty ? f.name.replaceFirst(RegExp(r'\.apk$', caseSensitive: false), '') : f.dir.split('/').first.replaceFirst(RegExp(r' \(app\)$'), '');
    groups.putIfAbsent(key, () => []).add(path);
  }
  return [for (final e in groups.entries) (e.key, e.value)];
}

Future<void> _install(BuildContext context, List<String> paths) async {
  if (!await Native.askInstall()) {
    if (context.mounted) toast(context, 'Allow DropKiwi to install apps, then tap Install again', long: true);
    return;
  }
  final problem = await Native.install(paths);
  if (problem != null && context.mounted) toast(context, problem, long: true);
}

Future<void> _openTransfer(BuildContext context, String id) => openSheet<void>(context, (_) => _TransferSheet(id: id));

class _TransferSheet extends StatelessWidget {
  const _TransferSheet({required this.id});
  final String id;

  Future<void> _say(BuildContext context, Future<String?> work) async {
    final problem = await work;
    if (problem != null && context.mounted) toast(context, problem);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return EngineBuilder(builder: (context, engine) {
      final t = engine.transfers[id];
      if (t == null) return const SizedBox.shrink();
      final text = t.text;
      final got = t.files.where((f) => f.saved != null).toList();
      return SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: Row(children: [
              _Face(t: t, f: t.files.length == 1 ? t.files.first : null, size: 56),
              const SizedBox(width: 16),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(text != null ? (t.incoming ? 'Text from ${t.peerName}' : 'Text to ${t.peerName}') : t.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: Txt.heading.copyWith(color: c.text)),
                  if (text == null) Text('${t.incoming ? 'From' : 'To'} ${t.peerName}', style: withWeight(Txt.small, 700).copyWith(color: t.incoming ? c.ok : c.accent)),
                  Text(_status(t), style: Txt.small.copyWith(color: t.status == Status.failed ? c.bad : c.muted)),
                ]),
              ),
            ]),
          ),
          if (text != null) ...[
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 320),
              child: Raised(
                face: c.surface,
                edge: c.edge,
                child: SingleChildScrollView(padding: const EdgeInsets.all(18), child: SelectableText(text, style: Txt.body.copyWith(color: c.text))),
              ),
            ),
            const SizedBox(height: 16),
            Row(children: [
              Expanded(
                child: Pill('Copy', icon: Ico.Copy, look: isUrl(text) ? Look.soft : Look.strong, expand: true, onTap: () async {
                  await Clipboard.setData(ClipboardData(text: text));
                  if (context.mounted) {
                    toast(context, 'Copied');
                    Navigator.pop(context);
                  }
                }),
              ),
              if (isUrl(text)) ...[
                const SizedBox(width: 12),
                Expanded(
                  child: Pill('Open', icon: Ico.Open, expand: true, onTap: () async {
                    final ok = await launchUrl(Uri.parse(text.trim()), mode: LaunchMode.externalApplication).catchError((_) => false);
                    if (!ok && context.mounted) toast(context, 'No app on this phone can open it');
                  }),
                ),
              ],
            ]),
          ] else ...[
            if (t.files.length > 1)
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 380),
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: t.files.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (context, i) {
                    final f = t.files[i];
                    return Raised(
                      face: c.surface,
                      edge: c.edge,
                      radius: 24,
                      raise: 4,
                      label: f.name,
                      onTap: f.saved == null || io.isWebBuild ? null : () => openFile(context, f.saved!),
                      padding: const EdgeInsets.fromLTRB(10, 8, 16, 8),
                      child: Row(children: [
                        _Face(t: t, f: f, size: 38),
                        const SizedBox(width: 14),
                        Expanded(child: Text(f.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(color: c.text))),
                        const SizedBox(width: 12),
                        Text(formatBytes(f.size), style: Txt.small.copyWith(color: c.muted)),
                      ]),
                    );
                  },
                ),
              ),
            for (final (name, paths) in _receivedApps(t)) ...[
              const SizedBox(height: 12),
              Pill('Install $name', icon: Ico.Package, expand: true, onTap: () => _install(context, paths)),
            ],
            if (got.isNotEmpty && !io.isWebBuild) ...[
              const SizedBox(height: 16),
              Row(children: [
                Expanded(child: Pill('Share', icon: Ico.Share, look: Look.soft, expand: true, onTap: () => _say(context, io.shareReceived([for (final f in got.take(100)) f.saved!])))),
                const SizedBox(width: 12),
                Expanded(
                  child: Pill('Open', icon: Ico.Open, expand: true, onTap: () async {
                    if (got.length == 1) return openFile(context, got.first.saved!);
                    await _openFolder(context);
                  }),
                ),
              ]),
            ],
          ],
          const SizedBox(height: 8),
          Center(
            child: LinkText(t.finished ? 'Remove from the list' : 'Cancel', color: c.bad, onTap: () {
              if (t.finished) {
                engine.removeTransfer(t.id);
              } else {
                engine.cancel(t.id);
              }
              Navigator.pop(context);
            }),
          ),
        ]),
      );
    });
  }
}

/// Shows the received files: the system's Downloads on a phone, DropKiwi's own browser on a TV, or wherever the files
/// go when a folder other than Downloads was chosen.
Future<void> _openFolder(BuildContext context) async {
  final hop = HopScope.of(context);
  if (hop.kind != DeviceKind.tv && hop.engine.settings.saveTo.isEmpty && await Native.openDownloads()) return;
  if (context.mounted) await browseReceived(context, hop.engine);
}
