// DropKiwi's own file browser, for what the system's pickers do on a phone: choosing where received files go
// (this device, a memory card, a USB drive), picking files to send on a TV, where there is no system picker, and
// looking through received files on a TV. It works with touch and with a TV remote. It asks for Android's photo,
// video and music permission first, after saying why (no "All files access": Google Play does not allow it here).
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../app.dart';
import '../core/engine.dart';
import '../core/models.dart';
import '../core/safe.dart';
import '../platform/io.dart' if (dart.library.js_interop) '../platform/io_web.dart' as io;
import '../platform/native.dart';
import 'design.dart';
import 'icons.dart';

// ---------- permission ----------

/// True when DropKiwi's browser may show files (Native.filesAccess). Otherwise says why, then asks Android.
Future<bool> ensureAllFiles(BuildContext context, String why) async {
  if (await Native.filesAccess()) return true;
  if (!context.mounted) return false;
  return await openSheet<bool>(context, (_) => _AccessSheet(why: why)) == true;
}

class _AccessSheet extends StatefulWidget {
  const _AccessSheet({required this.why});
  final String why;
  @override
  State<_AccessSheet> createState() => _AccessSheetState();
}

class _AccessSheetState extends State<_AccessSheet> {
  bool _refused = false;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return SingleChildScrollView(
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Center(child: _Badge(icon: Ico.Folder)),
        const SizedBox(height: 14),
        Text('Allow access to files', textAlign: TextAlign.center, style: Txt.heading.copyWith(color: c.text)),
        const SizedBox(height: 6),
        Text(widget.why, textAlign: TextAlign.center, style: Txt.body.copyWith(color: c.muted)),
        const SizedBox(height: 6),
        Text(
          _refused
              ? 'Access is still off. Turn it on in this device\'s settings, under Apps, DropKiwi, Permissions.'
              : 'Android asks next: allow photos, videos and music. DropKiwi only opens what you choose.',
          textAlign: TextAlign.center,
          style: Txt.small.copyWith(color: _refused ? c.bad : c.muted),
        ),
        const SizedBox(height: 20),
        Pill('Allow access', icon: Ico.Shield, expand: true, autofocus: true, onTap: () async {
          final ok = await Native.askAllFiles();
          if (!context.mounted) return;
          if (ok) return Navigator.pop(context, true);
          setState(() => _refused = true);
        }),
        const SizedBox(height: 6),
        Center(child: LinkText('Not now', color: c.muted, onTap: () => Navigator.pop(context, false))),
      ]),
    );
  }
}

class _Badge extends StatelessWidget {
  const _Badge({required this.icon});
  final Glyph icon;
  @override
  Widget build(BuildContext context) => Container(
        width: 64,
        height: 64,
        decoration: BoxDecoration(color: context.c.accent.withValues(alpha: 0.12), shape: BoxShape.circle),
        alignment: Alignment.center,
        child: Icon24(icon, size: 28, color: context.c.accent),
      );
}

// ---------- where received files go ----------

/// The choice in Settings: Downloads, a memory card or USB drive, or any folder. Saves it in the settings.
Future<void> chooseSaveFolder(BuildContext context, Engine engine) async {
  final vols = await Native.volumes();
  final anywhere = await Native.anywhere();
  if (!context.mounted) return;
  await openSheet<void>(context, (_) => _SaveSheet(engine: engine, volumes: vols, anywhere: anywhere));
}

class _SaveSheet extends StatelessWidget {
  const _SaveSheet({required this.engine, required this.volumes, required this.anywhere});
  final Engine engine;
  final List<Volume> volumes;
  /// Any folder may be chosen (Native.anywhere); otherwise Downloads or DropKiwi's own folder on a card.
  final bool anywhere;

  Future<void> _use(BuildContext context, String path, String name) async {
    // A card's path is DropKiwi's own folder there (App.volumes), which needs no permission; a chosen folder was asked
    // for before the browser opened.
    if (path.isNotEmpty) {
      try {
        await Directory(path).create(recursive: true);
      } catch (_) {
        if (context.mounted) toast(context, 'DropKiwi cannot write there. Choose another folder.', long: true);
        return;
      }
    }
    await engine.updateSettings((s) {
      s.saveTo = path;
      s.saveName = name;
    });
    storageNotice.value = null;
    if (context.mounted) {
      Navigator.pop(context);
      toast(context, 'Received files go to ${engine.settings.saveLabel}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final now = engine.settings.saveTo;
    final cards = volumes.where((v) => v.removable).toList();
    Widget row(Glyph icon, String title, String hint, bool on, VoidCallback tap, {bool first = false}) => _Row(
          icon: icon,
          title: title,
          hint: hint,
          trailing: on ? Icon24(Ico.Check, size: 22, color: c.accent) : null,
          autofocus: first,
          onTap: tap,
        );
    return SingleChildScrollView(
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Save received files to', textAlign: TextAlign.center, style: Txt.heading.copyWith(color: c.text)),
        const SizedBox(height: 14),
        _Card(children: [
          row(Ico.Down, 'Downloads', 'In the DropKiwi folder on this device', now.isEmpty, () => _use(context, '', ''), first: true),
          for (final v in cards)
            row(Ico.SdCard, v.label, anywhere ? '${formatBytes(v.free)} free, in a DropKiwi folder' : '${formatBytes(v.free)} free. Removed if DropKiwi is uninstalled', now == '${v.path}/DropKiwi', () => _use(context, '${v.path}/DropKiwi', '${v.label}, in the DropKiwi folder')),
          if (anywhere)
            row(Ico.Folder, 'Choose a folder', now.isNotEmpty && !cards.any((v) => now == '${v.path}/DropKiwi') ? engine.settings.saveLabel : 'Anywhere on this device or a card', false, () async {
            if (!await ensureAllFiles(context, 'To save received files in a folder you choose, DropKiwi needs access to files.')) return;
            if (!context.mounted) return;
            final got = await Navigator.of(context).push<(String, String)>(MaterialPageRoute(builder: (_) => const Browser(mode: BrowseMode.folder)));
            if (got != null && context.mounted) await _use(context, got.$1, got.$2);
          }),
        ]),
        if (cards.isEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(6, 12, 6, 0),
            child: Text('No memory card or USB drive is in. Once one is, it shows here.', textAlign: TextAlign.center, style: Txt.small.copyWith(color: c.muted)),
          ),
      ]),
    );
  }
}

// ---------- sending and opening ----------

/// Picks files to send with DropKiwi's own browser. [what] is image, video, audio, files or folder.
Future<List<OutItem>> browseToSend(BuildContext context, String what) async {
  if (!await ensureAllFiles(context, 'This device has no file picker of its own, so DropKiwi shows its files itself. For that it needs access to files.')) {
    return const [];
  }
  if (!context.mounted) return const [];
  return await Navigator.of(context).push<List<OutItem>>(MaterialPageRoute(builder: (_) => Browser(mode: BrowseMode.send, what: what))) ?? const [];
}

/// Looks through the folder received files go to (on a TV, where there is no Files app). DropKiwi can always see the
/// files it saved itself, so it goes on even when the photo, video and music access is refused.
Future<void> browseReceived(BuildContext context, Engine engine) async {
  await ensureAllFiles(context, 'To show the files you received, including photos and videos, DropKiwi needs access to them.');
  if (!context.mounted) return;
  final start = engine.settings.saveTo.isNotEmpty ? engine.settings.saveTo : await Native.downloadsDir().then((d) => d == null ? null : '$d/DropKiwi');
  if (!context.mounted) return;
  await Navigator.of(context).push<void>(MaterialPageRoute(builder: (_) => Browser(mode: BrowseMode.look, start: start)));
}

const _pictures = {'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'heif'};
const _videos = {'mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', '3gp', 'ts'};
const _sounds = {'mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus'};
const _texts = {'txt', 'md', 'csv', 'json', 'log', 'xml', 'srt', 'html', 'htm'};

String _ext(String name) {
  final dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.substring(dot + 1).toLowerCase();
}

String mimeOf(String name) {
  final e = _ext(name);
  if (_pictures.contains(e)) return 'image/${e == 'jpg' ? 'jpeg' : e}';
  if (_videos.contains(e)) return 'video/${e == 'mkv' ? 'x-matroska' : e}';
  if (_sounds.contains(e)) return 'audio/${e == 'mp3' ? 'mpeg' : e}';
  if (_texts.contains(e)) return 'text/plain';
  if (e == 'pdf') return 'application/pdf';
  if (e == 'apk') return 'application/vnd.android.package-archive';
  return '*/*';
}

/// Opens a received file: in the app that handles it, or here when the device has none (pictures and text on a TV).
Future<void> openFile(BuildContext context, String path) async {
  final name = path.split(RegExp(r'[\\/]')).last;
  final mime = mimeOf(name);
  if (Native.android && !await Native.canOpen(mime)) {
    if (!context.mounted) return;
    if (mime.startsWith('image/') || mime == 'text/plain') {
      await Navigator.of(context).push<void>(MaterialPageRoute(builder: (_) => Viewer(path: path)));
      return;
    }
    final kind = HopScope.of(context).kind == DeviceKind.tv ? 'TV' : 'device';
    final e = _ext(name);
    toast(context, 'No app on this $kind opens ${e.isEmpty ? 'this file' : '.$e files'}. One from Google Play can.', long: true);
    return;
  }
  final problem = await io.openReceived(path);
  if (problem != null && context.mounted) toast(context, problem);
}

/// A picture or a text file, full screen.
class Viewer extends StatelessWidget {
  const Viewer({super.key, required this.path});
  final String path;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final name = path.split(RegExp(r'[\\/]')).last;
    final picture = mimeOf(name).startsWith('image/');
    return Scaffold(
      backgroundColor: picture ? const Color(0xFF101014) : c.page,
      body: SafeArea(
        child: Column(children: [
          _Top(title: name, light: picture, onBack: () => Navigator.pop(context)),
          Expanded(
            child: picture
                ? InteractiveViewer(
                    maxScale: 5,
                    child: Center(
                      child: Image.file(File(path), fit: BoxFit.contain, errorBuilder: (_, _, _) => Text('This picture cannot be shown', style: Txt.body.copyWith(color: Colors.white70))),
                    ),
                  )
                : FutureBuilder<String>(
                    future: File(path).openRead(0, 512 * 1024).transform(const SystemEncoding().decoder).join(),
                    builder: (context, snap) => snap.hasData
                        ? Focus(
                            autofocus: true,
                            child: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(24, 8, 24, 32), child: SelectableText(snap.data!, style: Txt.body.copyWith(color: c.text))),
                          )
                        : Center(child: snap.hasError ? Text('This file cannot be read', style: Txt.body.copyWith(color: c.muted)) : const CircularProgressIndicator(color: violet)),
                  ),
          ),
        ]),
      ),
    );
  }
}

// ---------- the browser ----------

enum BrowseMode { folder, send, look }

class _Entry {
  _Entry(this.path, this.name, this.folder, this.size, this.changed);
  final String path, name;
  final bool folder;
  final int size;
  final DateTime changed;
}

/// Storage, then folders and files. [BrowseMode.folder] returns the chosen folder and how to show it;
/// [BrowseMode.send] returns the files to send; [BrowseMode.look] opens files.
class Browser extends StatefulWidget {
  const Browser({super.key, required this.mode, this.what = 'files', this.start});
  final BrowseMode mode;
  final String what;
  final String? start;
  @override
  State<Browser> createState() => _BrowserState();
}

class _BrowserState extends State<Browser> {
  List<Volume> _volumes = const [];
  Volume? _volume;
  String? _dir;
  List<_Entry>? _entries;
  String? _problem;
  final _chosen = <String>{};
  int _chosenBytes = 0;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final vols = await Native.volumes();
    if (!mounted) return;
    setState(() => _volumes = vols);
    final start = widget.start;
    if (start != null) {
      final v = vols.where((v) => start.startsWith(v.path)).firstOrNull;
      if (v != null) {
        await Directory(start).create(recursive: true).catchError((_) => Directory(start));
        await _open(v, start);
      }
    }
  }

  bool _wanted(String name) => switch (widget.what) {
        'image' => _pictures.contains(_ext(name)),
        'video' => _videos.contains(_ext(name)),
        'audio' => _sounds.contains(_ext(name)),
        _ => true,
      };

  Future<void> _open(Volume v, String dir) async {
    setState(() {
      _volume = v;
      _dir = dir;
      _entries = null;
      _problem = null;
    });
    try {
      final list = <_Entry>[];
      await for (final e in Directory(dir).list(followLinks: false)) {
        final name = e.uri.pathSegments.lastWhere((s) => s.isNotEmpty, orElse: () => e.path);
        if (name.startsWith('.')) continue;
        if (e is Directory) {
          list.add(_Entry(e.path, name, true, 0, DateTime.fromMillisecondsSinceEpoch(0)));
        } else if (e is File && widget.mode != BrowseMode.folder && _wanted(name)) {
          final st = await e.stat();
          list.add(_Entry(e.path, name, false, st.size, st.modified));
        }
        if (list.length >= 5000) break;
      }
      list.sort((a, b) => a.folder != b.folder ? (a.folder ? -1 : 1) : a.name.toLowerCase().compareTo(b.name.toLowerCase()));
      if (mounted && _dir == dir) setState(() => _entries = list);
    } catch (_) {
      if (mounted && _dir == dir) setState(() => _problem = 'DropKiwi cannot open this folder.');
    }
  }

  void _up() {
    final v = _volume, d = _dir;
    // Opened at a folder (the received files): back from there closes, rather than walking up the whole storage.
    if (v == null || d == null || d == widget.start) return Navigator.pop(context);
    if (d == v.path) {
      setState(() {
        _volume = null;
        _dir = null;
        _entries = null;
      });
      return;
    }
    _open(v, Directory(d).parent.path);
  }

  String _where() {
    final v = _volume, d = _dir;
    if (v == null || d == null) return '';
    final rest = d.substring(v.path.length).split('/').where((s) => s.isNotEmpty).join(' / ');
    return rest.isEmpty ? v.label : '${v.label} / $rest';
  }

  void _toggle(_Entry e) => setState(() {
        if (_chosen.remove(e.path)) {
          _chosenBytes -= e.size;
        } else {
          _chosen.add(e.path);
          _chosenBytes += e.size;
        }
      });

  Future<void> _newFolder() async {
    final d = _dir, v = _volume;
    if (d == null || v == null) return;
    final name = await openSheet<String>(context, (_) => const _NameFolder());
    if (name == null || name.trim().isEmpty || !mounted) return;
    final made = Directory('$d/${safeSegment(name.trim(), 'New folder')}');
    try {
      await made.create();
      await _open(v, made.path);
    } catch (_) {
      if (mounted) toast(context, 'DropKiwi cannot make a folder here');
    }
  }

  Future<void> _sendFolder() async {
    final d = _dir;
    if (d == null) return;
    setState(() => _busy = true);
    final items = await Native.folderItems(d).catchError((_) => <OutItem>[]);
    if (!mounted) return;
    setState(() => _busy = false);
    if (items.isEmpty) return toast(context, 'This folder has no files to send');
    Navigator.pop(context, items);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final tv = HopScope.of(context).kind == DeviceKind.tv;
    final title = switch (widget.mode) {
      BrowseMode.folder => 'Choose a folder',
      BrowseMode.send => switch (widget.what) { 'image' => 'Choose photos', 'video' => 'Choose videos', 'audio' => 'Choose music', 'folder' => 'Choose a folder', _ => 'Choose files' },
      BrowseMode.look => 'Received files',
    };
    final Widget body;
    if (_dir == null) {
      body = _volumes.isEmpty
          ? const Center(child: CircularProgressIndicator(color: violet))
          : ListView(padding: const EdgeInsets.fromLTRB(18, 4, 18, 24), children: [
              _Card(children: [
                for (final (i, v) in _volumes.indexed)
                  _Row(
                    icon: v.removable ? Ico.SdCard : Ico.HardDrive,
                    title: v.label,
                    hint: v.total > 0 ? '${formatBytes(v.free)} free of ${formatBytes(v.total)}' : '',
                    trailing: Icon24(Ico.ChevronRight, size: 20, color: c.muted),
                    autofocus: i == 0,
                    onTap: () => _open(v, v.path),
                  ),
              ]),
            ]);
    } else if (_problem != null) {
      body = _Empty(icon: Ico.Folder, text: _problem!);
    } else if (_entries == null) {
      body = const Center(child: CircularProgressIndicator(color: violet));
    } else if (_entries!.isEmpty) {
      body = _Empty(
        icon: Ico.Folder,
        text: widget.mode == BrowseMode.folder ? 'No folders here. You can save here, or make a new one.' : (widget.what == 'files' || widget.what == 'folder' ? 'This folder is empty' : 'Nothing of that kind here'),
      );
    } else {
      final list = _entries!;
      body = ListView.builder(
        padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
        itemCount: list.length,
        itemBuilder: (context, i) {
          final e = list[i];
          final on = _chosen.contains(e.path);
          final tile = _Row(
            icon: e.folder ? Ico.Folder : _iconFor(e.name),
            title: e.name,
            hint: e.folder ? '' : formatBytes(e.size),
            autofocus: i == 0,
            checked: widget.mode == BrowseMode.send && !e.folder ? on : null,
            trailing: e.folder ? Icon24(Ico.ChevronRight, size: 20, color: c.muted) : null,
            onTap: () {
              if (e.folder) {
                _open(_volume!, e.path);
                return;
              }
              if (widget.mode == BrowseMode.send) return _toggle(e);
              if (widget.mode == BrowseMode.look) openFile(context, e.path);
            },
          );
          return Padding(padding: const EdgeInsets.symmetric(vertical: 2), child: tile);
        },
      );
    }
    final List<Widget> actions = switch (widget.mode) {
      BrowseMode.folder when _dir != null => [
          Expanded(child: Pill('New folder', icon: Ico.Plus, look: Look.soft, expand: true, onTap: _newFolder)),
          const SizedBox(width: 12),
          Expanded(child: Pill('Save here', icon: Ico.Check, expand: true, onTap: () => Navigator.pop(context, (_dir!, _where())))),
        ],
      BrowseMode.send when _chosen.isNotEmpty => [
          Expanded(
            child: Pill(_chosen.length == 1 ? 'Send 1 file, ${formatBytes(_chosenBytes)}' : 'Send ${_chosen.length} files, ${formatBytes(_chosenBytes)}', icon: Ico.Send, expand: true, onTap: () {
              Navigator.pop(context, [for (final p in _chosen) PathItem(p, mime: mimeOf(p))]);
            }),
          ),
        ],
      BrowseMode.send when _dir != null && (widget.what == 'files' || widget.what == 'folder') => [
          Expanded(child: Pill(_busy ? 'Getting the files ready…' : 'Send this whole folder', icon: Ico.Folder, look: Look.soft, expand: true, enabled: !_busy, onTap: _sendFolder)),
        ],
      _ => const [],
    };
    return PopScope(
      canPop: _dir == null || _dir == widget.start,
      onPopInvokedWithResult: (popped, _) {
        if (!popped) _up();
      },
      child: Scaffold(
        backgroundColor: c.page,
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: tv ? 760 : 620),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                _Top(title: title, sub: _where(), onBack: _up),
                Expanded(child: FocusTraversalGroup(child: body)),
                if (actions.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(18, 8, 18, 16),
                    child: FocusTraversalGroup(child: Row(children: actions)),
                  ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

Glyph _iconFor(String name) {
  final m = mimeOf(name);
  if (m.startsWith('image/')) return Ico.Image;
  if (m.startsWith('video/')) return Ico.Video;
  if (m.startsWith('audio/')) return Ico.Music;
  if (m == 'text/plain') return Ico.Text;
  return Ico.File;
}

class _Top extends StatelessWidget {
  const _Top({required this.title, this.sub = '', this.light = false, required this.onBack});
  final String title, sub;
  final bool light;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final ink = light ? Colors.white : c.text;
    return Padding(
      padding: const EdgeInsets.fromLTRB(10, 8, 18, 10),
      child: Row(children: [
        RoundButton(Ico.Back, 'Back', tint: ink, onTap: onBack),
        const SizedBox(width: 6),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Semantics(header: true, child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.heading.copyWith(color: ink))),
            if (sub.isNotEmpty) Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: light ? Colors.white70 : c.muted)),
          ]),
        ),
      ]),
    );
  }
}

/// One raised card holding rows, with a line between them, like the Settings groups.
class _Card extends StatelessWidget {
  const _Card({required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Raised(
      face: c.surface,
      edge: c.edge,
      radius: 30,
      raise: 6,
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 5),
      child: Column(children: [
        for (var i = 0; i < children.length; i++) ...[if (i > 0) const Line(), children[i]],
      ]),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.icon, required this.title, this.hint = '', this.trailing, this.checked, this.autofocus = false, required this.onTap});
  final Glyph icon;
  final String title, hint;
  final Widget? trailing;
  final bool? checked;
  final bool autofocus;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final on = checked == true;
    return Press(
      onTap: onTap,
      circle: false,
      autofocus: autofocus,
      selected: checked,
      label: hint.isEmpty ? title : '$title, $hint',
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Row(children: [
          if (checked != null) ...[
            AnimatedContainer(
              duration: context.still ? Duration.zero : const Duration(milliseconds: 140),
              width: 24,
              height: 24,
              decoration: BoxDecoration(
                color: on ? violet : Colors.transparent,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: on ? violet : c.line, width: 2),
              ),
              alignment: Alignment.center,
              child: on ? const Icon24(Ico.Check, size: 16, color: Colors.white) : null,
            ),
            const SizedBox(width: 14),
          ],
          Icon24(icon, size: 22, color: c.muted),
          const SizedBox(width: 16),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(color: c.text)),
              if (hint.isNotEmpty) Text(hint, maxLines: 2, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: c.muted)),
            ]),
          ),
          if (trailing != null) ...[const SizedBox(width: 10), trailing!],
        ]),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  const _Empty({required this.icon, required this.text});
  final Glyph icon;
  final String text;
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            _Badge(icon: icon),
            const SizedBox(height: 14),
            Text(text, textAlign: TextAlign.center, style: Txt.body.copyWith(color: context.c.muted)),
          ]),
        ),
      );
}

class _NameFolder extends StatefulWidget {
  const _NameFolder();
  @override
  State<_NameFolder> createState() => _NameFolderState();
}

class _NameFolderState extends State<_NameFolder> {
  final _name = TextEditingController();
  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('New folder', textAlign: TextAlign.center, style: Txt.heading.copyWith(color: context.c.text)),
        const SizedBox(height: 14),
        Field(controller: _name, hint: 'Folder name', autofocus: true, formatters: [LengthLimitingTextInputFormatter(80)], onSubmitted: (v) => Navigator.pop(context, v)),
        const SizedBox(height: 14),
        Pill('Make folder', expand: true, onTap: () => Navigator.pop(context, _name.text)),
      ]);
}
