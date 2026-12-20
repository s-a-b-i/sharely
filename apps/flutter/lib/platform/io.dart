import 'dart:io';

import 'package:open_filex/open_filex.dart';
import 'package:share_plus/share_plus.dart';

import '../core/ports.dart';
import 'files_io.dart';

/// Phones, tablets, TVs and watches: real files on disk. (The web build uses io_web.dart instead.)
const isWebBuild = false;
bool get isAndroid => Platform.isAndroid;
bool get isIOS => Platform.isIOS;

Future<FileStore> openFileStore([String Function()? chosen]) => IoFileStore.create(chosen);

/// Opens a received file in the app that handles it. Returns what went wrong, or null.
Future<String?> openReceived(String path) async {
  final r = await OpenFilex.open(path);
  return r.type == ResultType.done ? null : (r.type == ResultType.noAppToOpen ? 'No app on this phone can open it' : r.message);
}

/// The system's share sheet for received files.
Future<String?> shareReceived(List<String> paths) async {
  try {
    await SharePlus.instance.share(ShareParams(files: [for (final p in paths) XFile(p)]));
    return null;
  } catch (_) {
    return 'No app on this phone can share it';
  }
}

/// The system's share sheet for a piece of text, such as this device's invite link.
Future<String?> shareText(String text) async {
  try {
    await SharePlus.instance.share(ShareParams(text: text));
    return null;
  } catch (_) {
    return 'No app on this device can share it';
  }
}

/// The web test build publishes values for the browser test; on devices this does nothing.
void exposeForTests(String key, String value) {}

/// Web test build only: settings from the page address (signal server, auto-accept). Empty on devices.
Map<String, String> testParams() => const {};
