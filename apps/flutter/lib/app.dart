import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import 'core/codes.dart';
import 'core/engine.dart';
import 'core/models.dart';
import 'core/safe.dart';
import 'platform/io.dart' if (dart.library.js_interop) 'platform/io_web.dart' as io;
import 'platform/native.dart';
import 'ui/theme.dart';

/// Gives every screen the engine and the kind of device it runs on.
class AppScope extends InheritedWidget {
  const AppScope({super.key, required this.engine, required this.kind, required super.child});
  final Engine engine;
  final DeviceKind kind;

  static AppScope of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<AppScope>()!;
  static Engine engineOf(BuildContext context) => of(context).engine;

  @override
  bool updateShouldNotify(AppScope old) => old.engine != engine || old.kind != kind;
}

/// Rebuilds [builder] whenever the engine's state changes (at most every 50 ms).
class EngineBuilder extends StatelessWidget {
  const EngineBuilder({super.key, required this.builder});
  final Widget Function(BuildContext context, Engine engine) builder;
  @override
  Widget build(BuildContext context) {
    final engine = AppScope.engineOf(context);
    return StreamBuilder<void>(stream: engine.changes, builder: (context, _) => builder(context, engine));
  }
}

final navigatorKey = GlobalKey<NavigatorState>();
final messengerKey = GlobalKey<ScaffoldMessengerState>();

void toast(String text, {String? action, VoidCallback? onAction}) {
  messengerKey.currentState
    ?..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text), action: action == null ? null : SnackBarAction(label: action, textColor: K.violetSoft, onPressed: onAction ?? () {})));
}

/// Watches engine events for the whole app: connection requests, incoming offers from unsaved devices, finished
/// transfers. It also keeps the screen on while anything is moving, and opens invite links.
class AppEvents extends StatefulWidget {
  const AppEvents({super.key, required this.child, this.onInvite});
  final Widget child;

  /// An invite link was opened: the device with this code was added. The home screen goes to Send.
  final void Function(String code)? onInvite;
  @override
  State<AppEvents> createState() => _AppEventsState();
}

class _AppEventsState extends State<AppEvents> {
  final _subs = <StreamSubscription<Object?>>[];
  bool _awake = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_subs.isNotEmpty) return;
    final engine = AppScope.engineOf(context);
    _subs.add(engine.events.listen(_onEvent));
    _subs.add(engine.changes.listen((_) => _keepAwake(engine)));
    if (!io.isWebBuild) {
      final links = AppLinks();
      links.getInitialLink().then((u) => u == null ? null : _openLink(u));
      _subs.add(links.uriLinkStream.listen(_openLink));
    }
  }

  void _openLink(Uri uri) {
    final text = uri.toString();
    final code = normalizeCode(text);
    if (code == null) return;
    final engine = AppScope.engineOf(context);
    if (code == engine.me.code) return;
    try {
      final d = engine.addDevice(code, key: keyOf(text));
      toast('Connecting to ${d.name == 'New device' ? formatCode(code) : d.name}');
      widget.onInvite?.call(code);
    } on ArgumentError catch (e) {
      toast('${e.message}');
    }
  }

  void _keepAwake(Engine engine) {
    final busy = engine.transfers.values.any((t) => t.status == Status.active || t.status == Status.offered);
    if (busy == _awake || io.isWebBuild) return;
    _awake = busy;
    unawaited(busy ? WakelockPlus.enable() : WakelockPlus.disable());
  }

  Future<void> _onEvent(EngineEvent e) async {
    final engine = AppScope.engineOf(context);
    final nav = navigatorKey.currentContext;
    switch (e.type) {
      case 'pair':
        final d = e.device!;
        if (nav == null) return;
        final ok = await showDialog<bool>(
          context: nav,
          builder: (c) => _Ask(
            title: '${d.name} wants to connect',
            body: 'Connect only if this is your device or someone you trust. Connected devices can send you files.',
            yes: 'Connect',
            no: 'Ignore',
          ),
        );
        if (ok == true) engine.addDevice(d.code);
      case 'request':
        final t = e.transfer!;
        if (nav == null) return;
        final what = t.kind == Kind.text
            ? 'a message'
            : '${t.files.length == 1 ? t.files.first.name : '${t.files.length} files'} (${formatBytes(t.total)})';
        final ok = await showDialog<bool>(
          context: nav,
          builder: (c) => _Ask(title: '${t.peerName} wants to send you $what', body: 'Accept to save it on this device.', yes: 'Accept', no: 'Decline'),
        );
        engine.respond(t.id, ok == true);
      case 'received':
        final t = e.transfer!;
        if (t.kind == Kind.text) {
          toast('Message from ${t.peerName}');
        } else {
          final first = t.files.isNotEmpty ? t.files.first.saved : null;
          toast(
            'Saved ${t.files.length == 1 ? t.files.first.name : '${t.files.length} files'} from ${t.peerName}',
            action: first != null && !io.isWebBuild ? 'Open' : null,
            onAction: first == null ? null : () => io.openReceived(first),
          );
        }
      case 'sent':
        toast('Sent to ${e.transfer!.peerName}');
      case 'failed':
        toast(e.transfer?.error ?? 'The transfer failed');
    }
  }

  @override
  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

class _Ask extends StatelessWidget {
  const _Ask({required this.title, required this.body, required this.yes, required this.no});
  final String title, body, yes, no;
  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text(title, style: geist(20, weight: FontWeight.w600, tracking: -0.4)),
        content: Text(body, style: geist(15, color: K.muted, height: 1.45)),
        actionsPadding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        actions: [
          OutlinedButton(onPressed: () => Navigator.pop(context, false), child: Text(no)),
          FilledButton(autofocus: true, onPressed: () => Navigator.pop(context, true), child: Text(yes)),
        ],
      );
}
