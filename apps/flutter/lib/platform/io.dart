import 'dart:io';

import 'package:open_filex/open_filex.dart';

import '../core/models.dart';
import '../core/ports.dart';
import 'files_io.dart';

/// Phones, tablets, TVs and watches: real files on disk. (The web build uses io_web.dart instead.)
const isWebBuild = false;
bool get isAndroid => Platform.isAndroid;
bool get isIOS => Platform.isIOS;

Future<FileStore> openFileStore() => IoFileStore.create();

OutItem pathItem(String path, {String? name, String dir = '', String mime = ''}) => FileItem(File(path), name: name, dir: dir, mime: mime);

/// The top of shared storage for "Browse storage" (Android only).
String? storageRoot() => Platform.isAndroid ? '/storage/emulated/0' : null;

class FsEntry {
  const FsEntry({required this.path, required this.name, required this.isDir, required this.size, required this.modified});
  final String path;
  final String name;
  final bool isDir;
  final int size;
  final DateTime modified;
}

/// A folder's contents: folders first, then files, both by name. Hidden entries are left out.
Future<List<FsEntry>> listDir(String path) async {
  final out = <FsEntry>[];
  await for (final e in Directory(path).list(followLinks: false)) {
    final name = e.uri.pathSegments.where((s) => s.isNotEmpty).last;
    if (name.startsWith('.')) continue;
    try {
      final st = await e.stat();
      out.add(FsEntry(path: e.path, name: name, isDir: st.type == FileSystemEntityType.directory, size: st.size, modified: st.modified));
    } catch (_) {}
  }
  out.sort((a, b) => a.isDir != b.isDir ? (a.isDir ? -1 : 1) : a.name.toLowerCase().compareTo(b.name.toLowerCase()));
  return out;
}

/// Every file inside a folder, with its path relative to the folder's parent (so the folder name is kept).
Future<List<OutItem>> folderItems(String path) async {
  final root = Directory(path);
  final parent = root.parent.path;
  final out = <OutItem>[];
  await for (final e in root.list(recursive: true, followLinks: false)) {
    if (e is! File) continue;
    final rel = e.parent.path.substring(parent.length).replaceAll('\\', '/').replaceFirst(RegExp('^/'), '');
    out.add(FileItem(e, dir: rel));
  }
  return out;
}

/// Opens a received file in the app that handles it (an .apk opens the installer).
Future<String?> openReceived(String path) async {
  final r = await OpenFilex.open(path);
  return r.type == ResultType.done ? null : r.message;
}

/// The web test build publishes values for the browser test; on devices this does nothing.
void exposeForTests(String key, String value) {}

/// Web test build only: settings from the page address (signal server, auto-accept). Empty on devices.
Map<String, String> testParams() => const {};
