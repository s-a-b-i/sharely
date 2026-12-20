// The Settings screen, the same as the Android app's (ui/Lists.kt): this phone's name and code, the switches, the
// website, the connection server and a new code.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

import '../app.dart';
import '../core/codes.dart';
import '../core/engine.dart';
import '../core/models.dart';
import '../platform/where.dart';
import '../platform/native.dart';
import 'browse.dart';
import 'design.dart';
import 'home.dart';
import 'icons.dart';
import 'offline.dart';
import 'sheets.dart';
import 'thread.dart';

/// The app's version, shown at the bottom.
const appVersion = '1.0.0';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return EngineBuilder(builder: (context, engine) {
      final s = engine.settings;
      return SafeArea(
        bottom: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 620),
            child: ListView(padding: const EdgeInsets.fromLTRB(18, 10, 18, barSpace + 10), children: [
              Padding(
                padding: const EdgeInsets.only(left: 4),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 48),
                  child: Align(alignment: Alignment.centerLeft, child: Semantics(header: true, child: Text('Settings', style: Txt.title.copyWith(color: c.text)))),
                ),
              ),
              const SizedBox(height: 16),
              Raised(
                face: c.surface,
                edge: c.edge,
                radius: 32,
                raise: 6,
                label: 'Change the name',
                onTap: () => openSheet<void>(context, (_) => _NameSheet(engine: engine)),
                padding: const EdgeInsets.all(16),
                child: Row(children: [
                  SizedBox.square(
                    dimension: 58,
                    child: CustomPaint(
                      painter: _PuckPainter(),
                      child: Center(child: Icon24(deviceIcon(engine.platform), size: 26, color: Colors.white)),
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(engine.me.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.heading.copyWith(color: c.text)),
                      CodeRow(engine: engine, size: 16, color: c.muted, center: false),
                    ]),
                  ),
                  Padding(padding: const EdgeInsets.only(right: 6), child: Icon24(Ico.Edit, size: 20, color: c.muted)),
                ]),
              ),
              const SizedBox(height: 16),
              _Group(children: [
                Toggle('Accept from saved devices', 'Unknown devices always have to ask', s.autoAccept, icon: Ico.Shield,
                    change: (v) => engine.updateSettings((s) => s.autoAccept = v)),
                Toggle('Receive in the background', 'Stays connected for 10 minutes after you leave the app, longer while files move', s.background, icon: Ico.Down,
                    change: (v) => engine.updateSettings((s) => s.background = v)),
                Toggle('Distances on the map', 'Uses your location. Only connected devices see it, never a server', s.location, icon: Ico.Place, change: (v) async {
                  if (v) {
                    if (!await turnOnDistances(engine) && context.mounted) toast(context, "Allow your location in the app's settings to see distances", long: true);
                  } else {
                    await engine.updateSettings((s) => s.location = false);
                  }
                }),
                Toggle('Show on this Wi-Fi', 'Nearby devices can ask to connect', s.discoverable, icon: Ico.Wifi,
                    change: (v) => engine.updateSettings((s) => s.discoverable = v)),
                Toggle('Sounds', 'A chime when something connects or arrives', s.sounds, icon: Ico.Bell, change: (v) => engine.updateSettings((s) => s.sounds = v)),
              ]),
              const SizedBox(height: 16),
              _Group(children: [
                if (Native.android) _Choice('Share without Wi-Fi', 'Make a hotspot that phones scan to join', Ico.Wifi, () => openHotspotSheet(context)),
                if (Native.android) _Choice('Save received files to', s.saveLabel, Ico.Down, () => chooseSaveFolder(context, engine)),
                _Choice('DropKiwi website', s.site.replaceFirst('https://', '').trim().isEmpty ? 'Not set' : s.site.replaceFirst('https://', ''), Ico.Globe,
                    () => openSheet<void>(context, (_) => _SiteSheet(engine: engine))),
                _Choice('Connection server', s.signalHost.trim().isEmpty ? 'The public one' : s.signalHost, Ico.Server, () => openSheet<void>(context, (_) => _ServerSheet(engine: engine))),
                _Choice('New code for this phone', 'Saved devices follow it by themselves', Ico.Qr, () => openSheet<void>(context, (_) => _CodeSheet(engine: engine))),
              ]),
              const SizedBox(height: 16),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6),
                child: Text('DropKiwi $appVersion. Files go from device to device and are never stored on a server.', style: Txt.small.copyWith(color: c.muted)),
              ),
            ]),
          ),
        ),
      );
    });
  }
}

class _PuckPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) => puck(canvas, size.center(Offset.zero), size.width / 2, violet, violetEdge, Colors.white);
  @override
  bool shouldRepaint(_PuckPainter o) => false;
}

/// Settings that belong together, on one raised card, with a line between them.
class _Group extends StatelessWidget {
  const _Group({required this.children});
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

class _Choice extends StatelessWidget {
  const _Choice(this.title, this.hint, this.icon, this.onTap);
  final String title, hint;
  final Glyph icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Press(
      onTap: onTap,
      circle: false,
      label: '$title, $hint',
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 13),
        child: Row(children: [
          Icon24(icon, size: 22, color: c.muted),
          const SizedBox(width: 16),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: Txt.item.copyWith(color: c.text)),
              Text(hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: c.muted)),
            ]),
          ),
        ]),
      ),
    );
  }
}

class Toggle extends StatelessWidget {
  const Toggle(this.title, this.hint, this.on, {super.key, this.icon, required this.change});
  final String title, hint;
  final bool on;
  final Glyph? icon;
  final ValueChanged<bool> change;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Semantics(
      toggled: on,
      label: title,
      hint: hint,
      excludeSemantics: true,
      onTap: () => change(!on),
      child: Press(
        onTap: () => change(!on),
        circle: false,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Row(children: [
            if (icon != null) Icon24(icon!, size: 22, color: c.muted),
            SizedBox(width: icon != null ? 16 : 2),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: Txt.item.copyWith(color: c.text)),
                Text(hint, style: Txt.small.copyWith(color: c.muted)),
              ]),
            ),
            const SizedBox(width: 14),
            IgnorePointer(
              child: Switch(
                value: on,
                onChanged: (_) {},
                activeTrackColor: violet,
                activeThumbColor: Colors.white,
                inactiveTrackColor: c.page,
                inactiveThumbColor: c.muted,
                trackOutlineColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.transparent : c.line),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}

/// A text setting with a Save button that appears once it is changed.
class _SavedField extends StatefulWidget {
  const _SavedField({required this.label, required this.value, required this.placeholder, this.keyboard, this.hint, this.check, required this.save});
  final String label, value, placeholder;
  final TextInputType? keyboard;
  final String? hint;
  final Future<String?> Function(String)? check;
  final ValueChanged<String> save;
  @override
  State<_SavedField> createState() => _SavedFieldState();
}

class _SavedFieldState extends State<_SavedField> {
  late final _text = TextEditingController(text: widget.value);
  String? _problem;
  bool _checking = false;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _checking = true);
    final problem = await widget.check?.call(_text.text);
    if (!mounted) return;
    setState(() {
      _checking = false;
      _problem = problem;
    });
    if (problem == null) widget.save(_text.text);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final note = _problem ?? widget.hint;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      Padding(padding: const EdgeInsets.only(left: 2, bottom: 14), child: Text(widget.label, style: Txt.heading.copyWith(color: c.text))),
      Row(children: [
        Expanded(
          child: Field(
            controller: _text,
            hint: widget.placeholder,
            keyboard: widget.keyboard,
            autofocus: true,
            formatters: [LengthLimitingTextInputFormatter(200)],
            onChanged: (_) => setState(() => _problem = null),
            onSubmitted: (_) {
              if (_text.text.trim() != widget.value) _save();
            },
          ),
        ),
        if (_text.text.trim() != widget.value) ...[
          const SizedBox(width: 10),
          Pill(_checking ? 'Checking' : 'Save', enabled: !_checking, onTap: _save),
        ],
      ]),
      if (note != null)
        Padding(padding: const EdgeInsets.fromLTRB(4, 8, 4, 0), child: Text(note, style: Txt.small.copyWith(color: _problem != null ? c.bad : c.muted))),
    ]);
  }
}

class _NameSheet extends StatelessWidget {
  const _NameSheet({required this.engine});
  final Engine engine;
  @override
  Widget build(BuildContext context) => _SavedField(
        label: 'Name of this phone',
        value: engine.typedName,
        placeholder: engine.me.name,
        save: (v) {
          final name = v.trim();
          engine.setName(name.length > 60 ? name.substring(0, 60) : name);
          Navigator.pop(context);
        },
      );
}

/// Whether a DropKiwi website answers at [address]. Null when it does.
Future<String?> checkSite(String address) async {
  final site = cleanSite(address);
  if (site == null) return 'That is not a web address';
  try {
    final res = await http.get(Uri.parse(site)).timeout(const Duration(seconds: 10));
    final body = res.body.toLowerCase();
    return res.statusCode == 200 && (body.contains('dropkiwi') || body.contains('hopdrop')) ? null : 'There is no DropKiwi website at that address';
  } catch (_) {
    return 'Nothing answers at that address. Check the spelling and the internet connection.';
  }
}

class _SiteSheet extends StatelessWidget {
  const _SiteSheet({required this.engine});
  final Engine engine;
  @override
  Widget build(BuildContext context) => _SavedField(
        label: 'DropKiwi website',
        value: engine.settings.site,
        placeholder: defaultSite.replaceFirst('https://', ''),
        keyboard: TextInputType.url,
        hint: 'Lets the iPhone camera open this phone\'s QR code, and finds devices on the same Wi-Fi.',
        check: (v) async => v.trim().isEmpty ? null : checkSite(v),
        save: (v) {
          engine.updateSettings((s) => s.site = cleanSite(v) ?? defaultSite);
          Navigator.pop(context);
        },
      );
}

class _CodeSheet extends StatelessWidget {
  const _CodeSheet({required this.engine});
  final Engine engine;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      Text('Make a new code?', style: Txt.heading.copyWith(color: c.text)),
      Padding(
        padding: const EdgeInsets.only(top: 6, bottom: 20),
        child: Text('Devices that saved this phone switch to the new code by themselves the next time it reaches them. Others have to add it again.',
            style: Txt.body.copyWith(color: c.muted)),
      ),
      Row(children: [
        Expanded(child: Pill('Keep it', look: Look.soft, expand: true, onTap: () => Navigator.pop(context))),
        const SizedBox(width: 12),
        Expanded(
          child: Pill('New code', expand: true, onTap: () {
            unawaited(engine.newDeviceCode());
            Navigator.pop(context);
          }),
        ),
      ]),
    ]);
  }
}

class _ServerSheet extends StatefulWidget {
  const _ServerSheet({required this.engine});
  final Engine engine;
  @override
  State<_ServerSheet> createState() => _ServerSheetState();
}

class _ServerSheetState extends State<_ServerSheet> {
  late final Settings s = widget.engine.settings;
  late final _host = TextEditingController(text: s.signalHost);
  late final _port = TextEditingController(text: '${s.signalPort}');
  late final _path = TextEditingController(text: s.signalPath);
  late final _key = TextEditingController(text: s.signalKey);
  late final _ice = TextEditingController(text: s.iceServers);
  late bool _secure = s.signalSecure;

  @override
  void dispose() {
    for (final c in [_host, _port, _path, _key, _ice]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    const gap = SizedBox(height: 14);
    return SingleChildScrollView(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Text('Connection server', style: Txt.heading.copyWith(color: c.text)),
        gap,
        Text('Every device you connect must use the same server. Leave the address empty for the public one.', style: Txt.small.copyWith(color: c.muted)),
        gap,
        Row(children: [
          Expanded(flex: 2, child: Field(controller: _host, hint: 'Address', keyboard: TextInputType.url, autocorrect: false)),
          const SizedBox(width: 10),
          Expanded(
            child: Field(
              controller: _port,
              hint: 'Port',
              keyboard: TextInputType.number,
              formatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(5)],
            ),
          ),
        ]),
        gap,
        Row(children: [
          Expanded(child: Field(controller: _path, hint: 'Path', autocorrect: false)),
          const SizedBox(width: 10),
          Expanded(child: Field(controller: _key, hint: 'Key', autocorrect: false)),
        ]),
        gap,
        Toggle('Secure connection', 'Off only for a server on your own network', _secure, change: (v) => setState(() => _secure = v)),
        gap,
        Field(controller: _ice, hint: 'turn:host:port|user|password', lines: 2, autocorrect: false),
        gap,
        Pill('Save server', expand: true, onTap: () {
          final port = int.tryParse(_port.text);
          widget.engine.updateSettings((s) {
            s.signalHost = _host.text.trim();
            s.signalPort = port != null && port >= 1 && port <= 65535 ? port : 443;
            s.signalPath = _path.text.trim().isEmpty ? '/' : _path.text.trim();
            s.signalKey = _key.text.trim().isEmpty ? 'peerjs' : _key.text.trim();
            s.signalSecure = _secure;
            s.iceServers = _ice.text;
          });
          Navigator.pop(context);
        }),
      ]),
    );
  }
}
