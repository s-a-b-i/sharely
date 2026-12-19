import 'dart:async';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:photo_manager/photo_manager.dart';

import '../app.dart';
import '../core/models.dart';
import '../core/safe.dart';
import '../platform/io.dart' if (dart.library.js_interop) '../platform/io_web.dart' as io;
import '../platform/native.dart';
import 'common.dart';
import 'live.dart';
import 'target.dart';
import 'theme.dart';

/// One thing the user ticked: a photo, an app, a folder… It turns into one or more files when sent.
class Pick {
  const Pick({required this.key, required this.label, required this.size, required this.items, this.icon = Icons.insert_drive_file_outlined});
  final String key;
  final String label;
  final int size;
  final IconData icon;
  final Future<List<OutItem>> Function() items;
}

/// Shared selection for every page of the Send screen.
class Picked extends ChangeNotifier {
  final Map<String, Pick> _map = {};
  bool has(String key) => _map.containsKey(key);
  int get count => _map.length;
  int get size => _map.values.fold(0, (a, p) => a + p.size);
  Iterable<Pick> get all => _map.values;
  void toggle(Pick p) {
    if (_map.remove(p.key) == null) _map[p.key] = p;
    notifyListeners();
  }

  void clear() {
    _map.clear();
    notifyListeners();
  }
}

/// The Storage tab needs Android's "All files access", which Google Play allows only for some apps. Build with
/// `--dart-define=ALL_FILES=false` for Play, and remove MANAGE_EXTERNAL_STORAGE from AndroidManifest.xml.
const allFilesAccess = bool.fromEnvironment('ALL_FILES', defaultValue: true);

enum _Page { apps, photos, videos, music, files, storage }

/// Send: pick apps, photos, videos, music or any file, then the device to send to. Shows only what you send.
class SendScreen extends StatefulWidget {
  const SendScreen({super.key, this.target});

  /// Set when the device is already chosen (from Home's device row or an opened invite link).
  final String? target;
  @override
  State<SendScreen> createState() => _SendScreenState();
}

class _SendScreenState extends State<SendScreen> {
  final picked = Picked();
  bool _sending = false;

  List<_Page> get _pages {
    if (io.isWebBuild) return const [_Page.files];
    if (io.isIOS) return const [_Page.photos, _Page.videos, _Page.files];
    return [for (final p in _Page.values) if (p != _Page.storage || allFilesAccess) p];
  }

  String _label(_Page p) => switch (p) {
        _Page.apps => 'Apps',
        _Page.photos => 'Photos',
        _Page.videos => 'Videos',
        _Page.music => 'Music',
        _Page.files => 'Files',
        _Page.storage => 'Storage',
      };

  IconData _icon(_Page p) => switch (p) {
        _Page.apps => Icons.apps_rounded,
        _Page.photos => Icons.photo_outlined,
        _Page.videos => Icons.play_circle_outline_rounded,
        _Page.music => Icons.music_note_outlined,
        _Page.files => Icons.description_outlined,
        _Page.storage => Icons.folder_open_rounded,
      };

  Future<void> _send() async {
    if (_sending || picked.count == 0) return;
    final engine = AppScope.engineOf(context);
    final code = widget.target ?? await pickTarget(context);
    if (code == null || !mounted) return;
    setState(() => _sending = true);
    try {
      final items = <OutItem>[];
      for (final p in picked.all) {
        items.addAll(await p.items());
      }
      if (items.isEmpty) throw StateError('Those files are no longer there');
      engine.sendFiles(code, items);
      picked.clear();
      if (!mounted) return;
      await Navigator.pushReplacement(context, MaterialPageRoute<void>(builder: (_) => const SendingScreen()));
    } catch (e) {
      toast(e is StateError ? e.message : 'Could not read the files you picked');
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final engine = AppScope.engineOf(context);
    final targetName = widget.target == null ? null : (engine.devices[widget.target]?.name ?? 'this device');
    final pages = _pages;
    return DefaultTabController(
      length: pages.length,
      child: Scaffold(
        appBar: AppBar(
          title: Text(targetName == null ? 'Send' : 'Send to $targetName'),
          bottom: pages.length < 2
              ? null
              : TabBar(
                  isScrollable: true,
                  tabAlignment: TabAlignment.start,
                  dividerColor: K.line,
                  indicatorColor: K.violet,
                  labelColor: K.ink,
                  unselectedLabelColor: K.muted,
                  labelStyle: geist(15, weight: FontWeight.w600),
                  unselectedLabelStyle: geist(15, weight: FontWeight.w500),
                  tabs: [for (final p in pages) Tab(height: 64, iconMargin: const EdgeInsets.only(bottom: 4), icon: Icon(_icon(p), size: 22), text: _label(p))],
                ),
        ),
        body: Stack(children: [
          TabBarView(children: [
            for (final p in pages)
              switch (p) {
                _Page.apps => _AppsPage(picked),
                _Page.photos => _MediaPage(picked, RequestType.image),
                _Page.videos => _MediaPage(picked, RequestType.video),
                _Page.music => _MediaPage(picked, RequestType.audio),
                _Page.files => _FilesPage(picked),
                _Page.storage => _StoragePage(picked),
              },
          ]),
          // The send bar floats over the bottom of every page once something is ticked.
          Positioned(
            left: 16,
            right: 16,
            bottom: 16,
            child: SafeArea(
              top: false,
              child: ListenableBuilder(
                listenable: picked,
                builder: (context, _) => AnimatedSlide(
                  offset: picked.count == 0 ? const Offset(0, 1.6) : Offset.zero,
                  duration: const Duration(milliseconds: 260),
                  curve: Curves.easeOutCubic,
                  child: _SendBar(count: picked.count, size: picked.size, busy: _sending, onSend: _send, onClear: picked.clear),
                ),
              ),
            ),
          ),
        ]),
      ),
    );
  }
}

class _SendBar extends StatelessWidget {
  const _SendBar({required this.count, required this.size, required this.busy, required this.onSend, required this.onClear});
  final int count, size;
  final bool busy;
  final VoidCallback onSend, onClear;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
        decoration: BoxDecoration(color: K.ink, borderRadius: BorderRadius.circular(40), boxShadow: const [BoxShadow(color: Color(0x40150F2E), blurRadius: 28, offset: Offset(0, 12), spreadRadius: -6)]),
        child: Row(children: [
          IconButton(tooltip: 'Clear', onPressed: onClear, icon: const Icon(Icons.close_rounded, color: Colors.white70)),
          Expanded(
            child: Text('$count selected · ${formatBytes(size)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(15, weight: FontWeight.w600, color: Colors.white)),
          ),
          FilledButton.icon(
            onPressed: busy ? null : onSend,
            icon: busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.arrow_upward_rounded, size: 18),
            label: const Text('Send'),
          ),
        ]),
      );
}

/// Bottom space so the last row is not hidden under the send bar.
const _barSpace = SizedBox(height: 110);

// ---------- Apps (Android) ----------

class _AppsPage extends StatefulWidget {
  const _AppsPage(this.picked);
  final Picked picked;
  @override
  State<_AppsPage> createState() => _AppsPageState();
}

class _AppsPageState extends State<_AppsPage> with AutomaticKeepAliveClientMixin {
  late final Future<List<InstalledApp>> _apps = Native.apps();
  @override
  bool get wantKeepAlive => true;

  Pick _pick(InstalledApp a) => Pick(
        key: 'app:${a.package}',
        label: a.name,
        size: a.size,
        icon: Icons.android,
        items: () async => a.apks.length == 1
            ? [io.pathItem(a.apks.first, name: '${safeSegment(a.name)}.apk', mime: 'application/vnd.android.package-archive')]
            // An app bundle: the base and its split APKs travel together in one folder named after the app.
            : [for (final p in a.apks) io.pathItem(p, dir: safeSegment(a.name), mime: 'application/vnd.android.package-archive')],
      );

  @override
  Widget build(BuildContext context) {
    super.build(context);
    return FutureBuilder<List<InstalledApp>>(
      future: _apps,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) return const _Loading();
        final apps = snap.data ?? const [];
        if (snap.hasError || apps.isEmpty) return const EmptyNote(icon: Icons.apps_rounded, title: 'No apps to send', body: 'Apps you installed yourself appear here.');
        return ListenableBuilder(
          listenable: widget.picked,
          builder: (context, _) => GridView.builder(
            padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 96, mainAxisExtent: 118, crossAxisSpacing: 4, mainAxisSpacing: 4),
            itemCount: apps.length + 1,
            itemBuilder: (context, i) {
              if (i == apps.length) return _barSpace;
              final a = apps[i];
              final p = _pick(a);
              final on = widget.picked.has(p.key);
              return InkWell(
                key: ValueKey(p.key),
                borderRadius: BorderRadius.circular(18),
                onTap: () => widget.picked.toggle(p),
                child: Padding(
                  padding: const EdgeInsets.all(6),
                  child: Column(children: [
                    Stack(clipBehavior: Clip.none, children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: a.icon == null ? const Icon(Icons.android, size: 52, color: K.muted) : Image.memory(a.icon!, width: 52, height: 52, gaplessPlayback: true),
                      ),
                      Positioned(right: -6, top: -6, child: _Check(on)),
                    ]),
                    const SizedBox(height: 6),
                    Text(a.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(12.5, weight: FontWeight.w500)),
                    Text(formatBytes(a.size), style: geist(11.5, color: K.muted)),
                  ]),
                ),
              );
            },
          ),
        );
      },
    );
  }
}

// ---------- Photos, videos, music ----------

class _MediaPage extends StatefulWidget {
  const _MediaPage(this.picked, this.type);
  final Picked picked;
  final RequestType type;
  @override
  State<_MediaPage> createState() => _MediaPageState();
}

class _MediaPageState extends State<_MediaPage> with AutomaticKeepAliveClientMixin {
  final _assets = <AssetEntity>[];
  AssetPathEntity? _all;
  bool _loading = true, _denied = false, _end = false;
  int _page = 0;
  final _thumbs = <String, Future<Uint8List?>>{};

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final perm = await PhotoManager.requestPermissionExtend(requestOption: PermissionRequestOption(androidPermission: AndroidPermission(type: widget.type, mediaLocation: false)));
    if (!perm.hasAccess) {
      setState(() {
        _denied = true;
        _loading = false;
      });
      return;
    }
    final paths = await PhotoManager.getAssetPathList(type: widget.type, onlyAll: true);
    _all = paths.isEmpty ? null : paths.first;
    await _more();
  }

  Future<void> _more() async {
    final all = _all;
    if (all == null || _end) {
      setState(() => _loading = false);
      return;
    }
    final next = await all.getAssetListPaged(page: _page++, size: 120);
    if (!mounted) return;
    setState(() {
      _assets.addAll(next);
      _end = next.length < 120;
      _loading = false;
    });
  }

  Pick _pick(AssetEntity a, int size) => Pick(
        key: 'asset:${a.id}',
        label: a.title ?? 'file',
        size: size,
        icon: widget.type == RequestType.video ? Icons.movie_outlined : (widget.type == RequestType.audio ? Icons.music_note_outlined : Icons.image_outlined),
        items: () async {
          final f = await a.originFile;
          if (f == null) throw StateError('${a.title ?? 'A file'} is not on this device (still in the cloud?)');
          return [io.pathItem(f.path, name: (await a.titleAsync).isNotEmpty ? await a.titleAsync : null, mime: await a.mimeTypeAsync ?? '')];
        },
      );

  Future<void> _toggle(AssetEntity a) async {
    if (widget.picked.has('asset:${a.id}')) {
      widget.picked.toggle(Pick(key: 'asset:${a.id}', label: '', size: 0, items: () async => const []));
      return;
    }
    final f = await a.originFile;
    widget.picked.toggle(_pick(a, f == null ? 0 : await f.length()));
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (_loading && _assets.isEmpty) return const _Loading();
    final what = switch (widget.type) { RequestType.video => 'videos', RequestType.audio => 'music', _ => 'photos' };
    if (_denied) {
      return EmptyNote(icon: Icons.lock_outline_rounded, title: 'Allow access to your $what', body: 'DropKiwi needs it to show your $what here. Allow it in Settings, or use Files.');
    }
    if (_assets.isEmpty) return EmptyNote(icon: Icons.photo_library_outlined, title: 'No $what on this device', body: 'Pick any file from Files instead.');
    final audio = widget.type == RequestType.audio;
    return NotificationListener<ScrollNotification>(
      onNotification: (n) {
        if (!_end && !_loading && n.metrics.extentAfter < 600) {
          _loading = true;
          _more();
        }
        return false;
      },
      child: ListenableBuilder(
        listenable: widget.picked,
        builder: (context, _) => audio
            ? ListView.builder(
                padding: const EdgeInsets.only(top: 8),
                itemCount: _assets.length + 1,
                itemBuilder: (context, i) {
                  if (i == _assets.length) return _barSpace;
                  final a = _assets[i];
                  final on = widget.picked.has('asset:${a.id}');
                  return ListTile(
                    key: ValueKey(a.id),
                    onTap: () => _toggle(a),
                    leading: Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(color: K.violetSoft, borderRadius: BorderRadius.circular(12)),
                      child: const Icon(Icons.music_note_rounded, color: K.violetDeep),
                    ),
                    title: Text(a.title ?? 'Song', maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(15, weight: FontWeight.w500)),
                    subtitle: Text(_duration(a.videoDuration), style: geist(13, color: K.muted)),
                    trailing: _Check(on),
                  );
                },
              )
            : GridView.builder(
                padding: const EdgeInsets.fromLTRB(2, 2, 2, 0),
                gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 130, crossAxisSpacing: 2, mainAxisSpacing: 2),
                itemCount: _assets.length + 3,
                itemBuilder: (context, i) {
                  if (i >= _assets.length) return const SizedBox(height: 110);
                  final a = _assets[i];
                  final on = widget.picked.has('asset:${a.id}');
                  final thumb = _thumbs[a.id] ??= a.thumbnailDataWithSize(const ThumbnailSize.square(240));
                  return GestureDetector(
                    key: ValueKey(a.id),
                    onTap: () => _toggle(a),
                    child: Stack(fit: StackFit.expand, children: [
                      FutureBuilder<Uint8List?>(
                        future: thumb,
                        builder: (_, s) => s.data == null ? const ColoredBox(color: K.line) : Image.memory(s.data!, fit: BoxFit.cover, gaplessPlayback: true),
                      ),
                      if (a.type == AssetType.video)
                        Positioned(
                          left: 6,
                          bottom: 6,
                          child: Text(_duration(a.videoDuration), style: geist(12, weight: FontWeight.w600, color: Colors.white).copyWith(shadows: const [Shadow(blurRadius: 6)])),
                        ),
                      AnimatedContainer(
                        duration: const Duration(milliseconds: 150),
                        decoration: BoxDecoration(border: Border.all(color: on ? K.violet : Colors.transparent, width: 3), color: on ? K.violet.withValues(alpha: 0.18) : null),
                      ),
                      Positioned(right: 6, top: 6, child: _Check(on, onImage: true)),
                    ]),
                  );
                },
              ),
      ),
    );
  }
}

String _duration(Duration d) {
  final s = d.inSeconds;
  return s >= 3600 ? '${s ~/ 3600}:${(s % 3600 ~/ 60).toString().padLeft(2, '0')}:${(s % 60).toString().padLeft(2, '0')}' : '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
}

// ---------- Files (system picker) ----------

class _FilesPage extends StatefulWidget {
  const _FilesPage(this.picked);
  final Picked picked;
  @override
  State<_FilesPage> createState() => _FilesPageState();
}

class _FilesPageState extends State<_FilesPage> with AutomaticKeepAliveClientMixin {
  final _chosen = <Pick>[];
  bool _busy = false;
  @override
  bool get wantKeepAlive => true;

  Future<void> _choose() async {
    setState(() => _busy = true);
    try {
      final res = await FilePicker.pickFiles();
      for (final f in res) {
        final path = f.path;
        final size = f.lengthSync() ?? await f.length() ?? 0;
        final p = Pick(
          key: 'file:${f.uri}:$size',
          label: f.name,
          size: size,
          // Android and iOS hand back a local copy with a path; the web build reads the bytes.
          items: () async => [if (path != null && !kIsWeb) io.pathItem(path, name: f.name) else BytesItem(f.name, await f.readAsBytes())],
        );
        if (!widget.picked.has(p.key)) {
          widget.picked.toggle(p);
          _chosen.add(p);
        }
      }
    } catch (_) {
      toast('Could not open the file picker');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    return ListenableBuilder(
      listenable: widget.picked,
      builder: (context, _) {
        final shown = _chosen.where((p) => widget.picked.has(p.key)).toList();
        return ListView(padding: const EdgeInsets.fromLTRB(20, 20, 20, 0), children: [
          Panel(
            child: Column(children: [
              const Icon(Icons.folder_open_rounded, size: 34, color: K.violet),
              const SizedBox(height: 10),
              Text('Any file, any size', style: geist(17, weight: FontWeight.w600)),
              const SizedBox(height: 4),
              Text('Documents, archives, anything in Files or Downloads.', textAlign: TextAlign.center, style: geist(14, color: K.muted)),
              const SizedBox(height: 16),
              FilledButton.icon(onPressed: _busy ? null : _choose, icon: const Icon(Icons.add_rounded), label: const Text('Choose files')),
            ]),
          ),
          const SizedBox(height: 12),
          for (final p in shown)
            ListTile(
              key: ValueKey(p.key),
              contentPadding: EdgeInsets.zero,
              leading: Icon(fileIcon(p.label, ''), color: K.violetDeep),
              title: Text(p.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(15, weight: FontWeight.w500)),
              subtitle: Text(formatBytes(p.size), style: geist(13, color: K.muted)),
              trailing: IconButton(tooltip: 'Remove', onPressed: () => widget.picked.toggle(p), icon: const Icon(Icons.close_rounded, color: K.muted)),
            ),
          _barSpace,
        ]);
      },
    );
  }
}

// ---------- Storage browser (Android, "All files access") ----------

class _StoragePage extends StatefulWidget {
  const _StoragePage(this.picked);
  final Picked picked;
  @override
  State<_StoragePage> createState() => _StoragePageState();
}

class _StoragePageState extends State<_StoragePage> with AutomaticKeepAliveClientMixin {
  String? _path;
  Future<List<io.FsEntry>>? _list;
  bool? _allowed;
  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _check();
  }

  Future<void> _check() async {
    final ok = await Permission.manageExternalStorage.isGranted || await Permission.storage.isGranted;
    if (!mounted) return;
    setState(() => _allowed = ok);
    if (ok) _open(io.storageRoot()!);
  }

  Future<void> _ask() async {
    // Android 11+: the system's "All files access" page; older versions: the storage permission.
    var st = await Permission.manageExternalStorage.request();
    if (!st.isGranted) st = await Permission.storage.request();
    await _check();
  }

  void _open(String path) => setState(() {
        _path = path;
        _list = io.listDir(path);
      });

  Pick _pick(io.FsEntry e) => Pick(
        key: 'fs:${e.path}',
        label: e.name,
        size: e.isDir ? 0 : e.size,
        icon: e.isDir ? Icons.folder_rounded : fileIcon(e.name, ''),
        items: () async => e.isDir ? await io.folderItems(e.path) : [io.pathItem(e.path)],
      );

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (_allowed == null) return const _Loading();
    if (_allowed == false) {
      return ListView(padding: const EdgeInsets.all(20), children: [
        Panel(
          child: Column(children: [
            const Icon(Icons.sd_storage_outlined, size: 34, color: K.violet),
            const SizedBox(height: 10),
            Text('Browse all your storage', style: geist(17, weight: FontWeight.w600)),
            const SizedBox(height: 6),
            Text('To show every folder, Android asks you to allow "All files access" for DropKiwi. Files are only read when you send them.',
                textAlign: TextAlign.center, style: geist(14, color: K.muted, height: 1.45)),
            const SizedBox(height: 16),
            FilledButton(onPressed: _ask, child: const Text('Allow access')),
          ]),
        ),
      ]);
    }
    final root = io.storageRoot()!;
    final path = _path ?? root;
    final rel = path == root ? <String>[] : path.substring(root.length + 1).split('/');
    return Column(children: [
      // Where you are: tap a step to go back up.
      SizedBox(
        height: 48,
        child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
          TextButton(onPressed: () => _open(root), child: const Text('Phone')),
          for (var i = 0; i < rel.length; i++) ...[
            const Icon(Icons.chevron_right_rounded, size: 18, color: K.muted),
            TextButton(onPressed: () => _open([root, ...rel.take(i + 1)].join('/')), child: Text(rel[i])),
          ],
        ]),
      ),
      const Divider(),
      Expanded(
        child: FutureBuilder<List<io.FsEntry>>(
          future: _list,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const _Loading();
            final list = snap.data ?? const [];
            if (snap.hasError) return const EmptyNote(icon: Icons.block_rounded, title: 'This folder cannot be opened', body: 'Android keeps some folders private to their apps.');
            if (list.isEmpty) return const EmptyNote(icon: Icons.folder_off_outlined, title: 'Empty folder', body: 'Nothing to send here.');
            return ListenableBuilder(
              listenable: widget.picked,
              builder: (context, _) => ListView.builder(
                itemCount: list.length + 1,
                itemBuilder: (context, i) {
                  if (i == list.length) return _barSpace;
                  final e = list[i];
                  final p = _pick(e);
                  final on = widget.picked.has(p.key);
                  return ListTile(
                    key: ValueKey(e.path),
                    onTap: () => e.isDir ? _open(e.path) : widget.picked.toggle(p),
                    leading: Icon(p.icon, color: e.isDir ? K.violet : K.violetDeep),
                    title: Text(e.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(15, weight: FontWeight.w500)),
                    subtitle: e.isDir ? null : Text(formatBytes(e.size), style: geist(13, color: K.muted)),
                    // A folder can be sent whole with its checkbox; tapping its name opens it.
                    trailing: InkResponse(onTap: () => widget.picked.toggle(p), radius: 24, child: Padding(padding: const EdgeInsets.all(8), child: _Check(on))),
                  );
                },
              ),
            );
          },
        ),
      ),
    ]);
  }
}

class _Check extends StatelessWidget {
  const _Check(this.on, {this.onImage = false});
  final bool on;
  final bool onImage;
  @override
  Widget build(BuildContext context) => AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        width: 24,
        height: 24,
        decoration: BoxDecoration(
          color: on ? K.violet : (onImage ? Colors.black26 : K.surface),
          shape: BoxShape.circle,
          border: Border.all(color: on ? K.violet : (onImage ? Colors.white : K.line), width: 2),
        ),
        child: on ? const Icon(Icons.check_rounded, size: 15, color: Colors.white) : null,
      );
}

class _Loading extends StatelessWidget {
  const _Loading();
  @override
  Widget build(BuildContext context) => const Center(child: Padding(padding: EdgeInsets.all(40), child: CircularProgressIndicator()));
}

/// After pressing Send: only outgoing transfers, newest first.
class SendingScreen extends StatelessWidget {
  const SendingScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Sending')),
      body: EngineBuilder(builder: (context, engine) {
        final out = engine.transfers.values.where((t) => t.direction == Direction.outgoing).toList()..sort((a, b) => b.createdAt.compareTo(a.createdAt));
        final live = focusTransfer(engine, Direction.outgoing);
        return ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 32), children: [
          if (live != null) ...[LiveTransferCard(live), const SizedBox(height: 20)],
          if (out.isEmpty) const EmptyNote(icon: Icons.upload_rounded, title: 'Nothing is being sent', body: 'Pick files on the Send screen.'),
          for (final t in out)
            if (t.id != live?.id) TransferTile(t, key: ValueKey(t.id)),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: () => Navigator.pushReplacement(context, MaterialPageRoute<void>(builder: (_) => const SendScreen())),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Send more'),
          ),
        ]);
      }),
    );
  }
}
