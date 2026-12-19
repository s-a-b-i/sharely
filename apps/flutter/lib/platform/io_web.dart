import 'dart:convert';
import 'dart:js_interop';
import 'dart:js_interop_unsafe';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';

import '../core/models.dart';
import '../core/ports.dart';

/// The web build exists to test the app's engine against the website in a browser. Received files stay in memory;
/// each one's name, size and SHA-256 is published on `window.dropkiwiReceived` for the test to check.
const isWebBuild = true;
bool get isAndroid => false;
bool get isIOS => false;

Future<FileStore> openFileStore() async => _MemFileStore();

OutItem pathItem(String path, {String? name, String dir = '', String mime = ''}) => throw UnsupportedError('No file paths on the web');

String? storageRoot() => null;

class FsEntry {
  const FsEntry({required this.path, required this.name, required this.isDir, required this.size, required this.modified});
  final String path;
  final String name;
  final bool isDir;
  final int size;
  final DateTime modified;
}

Future<List<FsEntry>> listDir(String path) async => const [];
Future<List<OutItem>> folderItems(String path) async => const [];
Future<String?> openReceived(String path) async => 'Not available in the browser';

final _log = <Map<String, Object>>[];

class _MemFileStore implements FileStore {
  final _parts = <String, BytesBuilder>{};

  @override
  Future<FileSink> open(String transferId, int index, String name, int offset) async {
    final b = _parts['$transferId/$index'] ??= BytesBuilder(copy: false);
    if (b.length > offset) {
      final keep = b.toBytes().sublist(0, offset);
      b
        ..clear()
        ..add(keep);
    }
    return _MemSink(b);
  }

  @override
  Future<String> save(Transfer t, int index, List<String> path) async {
    final bytes = _parts.remove('${t.id}/$index')?.toBytes() ?? Uint8List(0);
    final p = path.join('/');
    _log.add({'path': p, 'size': bytes.length, 'sha256': sha256.convert(bytes).toString()});
    globalContext.setProperty('dropkiwiReceived'.toJS, jsonEncode(_log).toJS);
    return p;
  }

  @override
  Future<void> remove(String transferId, int index) async => _parts.remove('$transferId/$index');
}

class _MemSink implements FileSink {
  _MemSink(this._b);
  final BytesBuilder _b;
  @override
  int get written => _b.length;
  @override
  Future<void> write(Uint8List bytes) async => _b.add(bytes);
  @override
  Future<int> close() async => _b.length;
  @override
  Future<void> abort() async {}
}

void exposeForTests(String key, String value) => globalContext.setProperty(key.toJS, value.toJS);

Map<String, String> testParams() => Uri.base.queryParameters;
