import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import '../core/models.dart';
import '../core/ports.dart';
import 'native.dart';

/// Received files on a phone, tablet, TV or watch: Android writes to Download/DropKiwi (visible in Files and, after a
/// media scan, in the gallery) or to the folder chosen in Settings, such as one on a memory card; iOS writes to the
/// app's Documents/DropKiwi (visible in the Files app).
class IoFileStore implements FileStore {
  IoFileStore._(this.root, this.chosen);

  /// For tests: a store at [root], without asking Android where Download is.
  @visibleForTesting
  IoFileStore.at(Directory root, String Function() chosen) : this._(root, chosen);

  /// The default place, always there.
  final Directory root;

  /// The folder chosen in Settings, read at every file so a change applies at once. Empty: [root].
  final String Function() chosen;

  static Future<IoFileStore> create([String Function()? chosen]) async {
    Directory? base;
    if (Platform.isAndroid) {
      final downloads = await Native.downloadsDir();
      if (downloads != null) base = Directory('$downloads/DropKiwi');
      // Without access to Download (some Android 10 devices), fall back to the app's own visible folder.
      if (base != null && !await _writable(base)) base = null;
      base ??= Directory('${(await getExternalStorageDirectory() ?? await getApplicationDocumentsDirectory()).path}/DropKiwi');
    } else {
      base = Directory('${(await getApplicationDocumentsDirectory()).path}/DropKiwi');
    }
    await base.create(recursive: true);
    return IoFileStore._(base, chosen ?? () => '');
  }

  static Future<bool> _writable(Directory d) async {
    try {
      await d.create(recursive: true);
      final probe = File('${d.path}/.dropkiwi-probe');
      await probe.writeAsString('ok');
      await probe.delete();
      return true;
    } catch (_) {
      return false;
    }
  }

  String? _checked;
  bool _ok = false;
  DateTime _at = DateTime.fromMillisecondsSinceEpoch(0);
  String? _told;

  /// Where files go now: the chosen folder when it can be written to (checked at most every 20 seconds), otherwise
  /// [root], and the person is told once that the chosen place was not there.
  Future<Directory> _target() async {
    final want = chosen().trim();
    if (want.isEmpty) return root;
    if (want != _checked || DateTime.now().difference(_at) > const Duration(seconds: 20)) {
      _ok = await _writable(Directory(want));
      _checked = want;
      _at = DateTime.now();
    }
    if (_ok) {
      _told = null;
      return Directory(want);
    }
    if (_told != want) {
      _told = want;
      storageNotice.value = 'The folder chosen for received files is not there (was a memory card taken out?), so they go to Downloads, in the DropKiwi folder.';
    }
    return root;
  }

  /// Which folder holds each transfer's partial files, so all of a transfer's files stay together.
  final _partials = <String, Directory>{};

  File _part(Directory dir, String id, int index) => File('${dir.path}/.partial/$id-$index.part');

  /// The partial file of one incoming file: where it already is (a resume, even after the folder was changed or the
  /// app restarted), otherwise next to where it will be saved, so that saving it is a quick rename.
  Future<File> _partFor(String id, int index) async {
    final known = _partials[id];
    if (known != null) return _part(known, id, index);
    final target = await _target();
    for (final d in {target.path: target, root.path: root, if (chosen().trim().isNotEmpty) chosen().trim(): Directory(chosen().trim())}.values) {
      if (await _part(d, id, index).exists()) return _part(_partials[id] = d, id, index);
    }
    return _part(_partials[id] = target, id, index);
  }

  @override
  Future<FileSink> open(String transferId, int index, String name, int offset) async {
    final f = await _partFor(transferId, index);
    await f.parent.create(recursive: true);
    final raf = await f.open(mode: FileMode.append);
    // Resume: keep exactly what was acknowledged, drop anything after it.
    final len = await raf.length();
    if (len > offset) await raf.truncate(offset);
    await raf.setPosition(await raf.length());
    return _IoSink(raf, await raf.length());
  }

  /// Removes half-received files of a run that was closed: they cannot be continued. Called once at start.
  Future<void> cleanUp() async {
    for (final d in {root.path, if (chosen().trim().isNotEmpty) chosen().trim()}) {
      try {
        final parts = Directory('$d/.partial');
        if (await parts.exists()) await parts.delete(recursive: true);
      } catch (_) {}
    }
  }

  Future<void> _saving = Future.value();

  /// One at a time: two devices sending the same name would both find it free, and one file would replace the other.
  @override
  Future<String> save(Transfer t, int index, List<String> path) {
    final saved = _saving.then((_) => _save(t, index, path));
    _saving = saved.then((_) {}, onError: (_) {});
    return saved;
  }

  Future<String> _save(Transfer t, int index, List<String> path) async {
    final from = await _partFor(t.id, index);
    if (index == t.files.length - 1) _partials.remove(t.id);
    final base = await _target();
    final dir = Directory([base.path, ...path.sublist(0, path.length - 1)].join('/'));
    await dir.create(recursive: true);
    final target = await _free(dir, path.last);
    try {
      await from.rename(target.path);
    } on FileSystemException {
      // Another volume (the folder was changed while this file came in): copy it over.
      await from.copy(target.path);
      await from.delete();
    }
    await Native.scanFile(target.path);
    return target.path;
  }

  /// "photo.jpg", then "photo (1).jpg" and so on, so nothing already there is overwritten.
  Future<File> _free(Directory dir, String name) async {
    final dot = name.lastIndexOf('.');
    final stem = dot > 0 ? name.substring(0, dot) : name;
    final ext = dot > 0 ? name.substring(dot) : '';
    var f = File('${dir.path}/$name');
    for (var i = 1; await f.exists(); i++) {
      f = File('${dir.path}/$stem ($i)$ext');
    }
    return f;
  }

  @override
  Future<void> remove(String transferId, int index) async {
    final f = await _partFor(transferId, index);
    if (await f.exists()) await f.delete();
  }
}

class _IoSink implements FileSink {
  _IoSink(this._raf, this._written);
  final RandomAccessFile _raf;
  int _written;
  bool _open = true;

  @override
  int get written => _written;

  @override
  Future<void> write(Uint8List bytes) async {
    await _raf.writeFrom(bytes);
    _written += bytes.length;
  }

  @override
  Future<int> close() async {
    if (_open) {
      _open = false;
      await _raf.flush();
      await _raf.close();
    }
    return _written;
  }

  @override
  Future<void> abort() => close();
}
