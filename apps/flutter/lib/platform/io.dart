import 'dart:async';
import 'dart:io';

import 'package:open_filex/open_filex.dart';
import 'package:share_plus/share_plus.dart';

import '../core/ports.dart';
import '../net/hybrid.dart';
import '../net/lan.dart';
import 'files_io.dart';
import 'native.dart';

/// Phones, tablets, TVs and watches: real files on disk. (The web build uses io_web.dart instead.)
const isWebBuild = false;
bool get isAndroid => Platform.isAndroid;
bool get isIOS => Platform.isIOS;

Future<FileStore> openFileStore([String Function()? chosen]) => IoFileStore.create(chosen);

/// Clears what an earlier run left half-received.
Future<void> cleanUpFiles(FileStore files) async {
  if (files is IoFileStore) await files.cleanUp();
}

LanNetwork? _lan;

/// Adds the local link (same Wi-Fi or hotspot, no internet needed) to [internet]. Android only for now: iOS needs
/// Apple's multicast permission and a local-network prompt first.
Network withLocal(Network internet, KeyValue store, LanMe Function() me, LinkKeys Function(String code) keys) {
  if (!Platform.isAndroid) return internet;
  final lan = _lan = LanNetwork(store: store, me: me, keys: keys, sealer: NativeSealer());
  unawaited(Native.multicast(true));
  return HybridNetwork(internet, lan);
}

/// Whether this build has the local link.
bool get hasLocal => _lan != null;

/// The port other devices reach this one's local link on, for a hotspot QR code (0 when off).
int get localPort => _lan?.discovery ?? 0;

/// This device's addresses on local networks.
Future<List<String>> localAddresses() => LanNetwork.addresses();

/// A device reached outside discovery (from a hotspot QR code).
Future<void> reachLocal(List<String> addresses, int port) async {
  await _lan?.refresh();
  _lan?.reach(addresses, port);
}

/// After leaving a hotspot: discovery goes back over the usual network.
Future<void> refreshLocal() async => _lan?.refresh();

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
