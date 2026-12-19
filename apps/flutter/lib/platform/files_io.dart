import 'dart:io';
import 'dart:typed_data';

import 'package:path_provider/path_provider.dart';

import '../core/models.dart';
import '../core/ports.dart';
import 'native.dart';

/// Received files on a phone, tablet, TV or watch: Android writes to Download/DropKiwi (visible in Files and, after a
/// media scan, in the gallery); iOS writes to the app's Documents/DropKiwi (visible in the Files app).
class IoFileStore implements FileStore {
  IoFileStore._(this.root);
  final Directory root;

  static Future<IoFileStore> create() async {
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
    return IoFileStore._(base);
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

  Directory get _partial => Directory('${root.path}/.partial');
  File _part(String id, int index) => File('${_partial.path}/$id-$index.part');

  @override
  Future<FileSink> open(String transferId, int index, String name, int offset) async {
    await _partial.create(recursive: true);
    final f = _part(transferId, index);
    final raf = await f.open(mode: FileMode.append);
    // Resume: keep exactly what was acknowledged, drop anything after it.
    final len = await raf.length();
    if (len > offset) await raf.truncate(offset);
    await raf.setPosition(await raf.length());
    return _IoSink(raf, await raf.length());
  }

  @override
  Future<String> save(Transfer t, int index, List<String> path) async {
    final from = _part(t.id, index);
    final dir = Directory([root.path, ...path.sublist(0, path.length - 1)].join('/'));
    await dir.create(recursive: true);
    final target = await _free(dir, path.last);
    try {
      await from.rename(target.path);
    } on FileSystemException {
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
    final f = _part(transferId, index);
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

/// A file on this device to send, read in blocks so any size works.
class FileItem implements OutItem {
  FileItem(this.file, {String? name, this.dir = '', this.mime = '', int? size})
      : name = name ?? file.uri.pathSegments.last,
        size = size ?? file.lengthSync();
  final File file;
  @override
  final String name;
  @override
  final String dir;
  @override
  final String mime;
  @override
  final int size;

  @override
  Future<List<int>> read(int offset, int length) async {
    final raf = await file.open();
    try {
      await raf.setPosition(offset);
      return await raf.read(length);
    } finally {
      await raf.close();
    }
  }
}
