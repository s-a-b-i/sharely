// The sheets that come up from the bottom, the same as the Android app's ui/Sheets.kt: what to send and to whom, a
// saved device's name, and connecting a device with the QR code or a typed code.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../app.dart';
import '../core/codes.dart';
import '../core/engine.dart';
import '../core/models.dart';
import '../core/safe.dart';
import '../platform/io.dart' if (dart.library.js_interop) '../platform/io_web.dart' as io;
import '../platform/native.dart';
import 'browse.dart';
import 'design.dart';
import 'icons.dart';
import 'offline.dart';
import 'send.dart';

/// This device's QR code: what the iPhone camera or another DropKiwi scans to connect.
class Qr extends StatelessWidget {
  const Qr({super.key, required this.engine, required this.size, this.data, this.label = 'QR code of this phone'});
  final Engine engine;
  final double size;

  /// What to put in it instead of this device's invite link (a hotspot QR code).
  final String? data;
  final String label;

  @override
  Widget build(BuildContext context) => Semantics(
        label: label,
        image: true,
        child: ExcludeSemantics(
          child: QrImageView(
            data: data ?? qrText(engine.site, engine.me.code),
            size: size,
            padding: EdgeInsets.zero,
            backgroundColor: Colors.white,
            gapless: true,
            eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: Color(0xFF17142B)),
            dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: Color(0xFF17142B)),
          ),
        ),
      );
}

// ---------- Send ----------

/// The saved devices as pills to switch on and off; the chosen ones fill with colour and get a check.
class _Who extends StatelessWidget {
  const _Who({required this.engine, required this.codes, required this.toggle});
  final Engine engine;
  final List<String> codes;
  final ValueChanged<String> toggle;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final chosen = engine.paired.where((d) => codes.contains(d.code)).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Wrap(spacing: 9, runSpacing: 9, children: [for (final d in engine.paired) _WhoPill(device: d, on: codes.contains(d.code), onTap: () => toggle(d.code))]),
      ),
      if (chosen.isEmpty)
        Padding(padding: const EdgeInsets.fromLTRB(4, 4, 0, 8), child: Text('Tap one or more devices.', style: Txt.body.copyWith(color: c.muted)))
      else if (chosen.any((d) => !d.linked))
        Padding(padding: const EdgeInsets.only(left: 4), child: Text('Offline devices get it as soon as they are back.', style: Txt.small.copyWith(color: c.muted))),
    ]);
  }
}

class _WhoPill extends StatefulWidget {
  const _WhoPill({required this.device, required this.on, required this.onTap});
  final Device device;
  final bool on;
  final VoidCallback onTap;
  @override
  State<_WhoPill> createState() => _WhoPillState();
}

class _WhoPillState extends State<_WhoPill> with TickerProviderStateMixin {
  late final _pop = AnimationController.unbounded(vsync: this, value: widget.on ? 1 : 0);
  late final _tint = AnimationController(vsync: this, duration: const Duration(milliseconds: 200), value: widget.on ? 1 : 0);

  @override
  void didUpdateWidget(_WhoPill old) {
    super.didUpdateWidget(old);
    if (old.on == widget.on) return;
    widget.on ? _tint.forward() : _tint.reverse();
    if (context.still) {
      _pop.value = widget.on ? 1 : 0;
    } else {
      springTo(_pop, widget.on ? 1 : 0, 0.5, 520);
    }
  }

  @override
  void dispose() {
    _pop.dispose();
    _tint.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final d = widget.device;
    return AnimatedBuilder(
      animation: Listenable.merge([_pop, _tint]),
      builder: (context, _) {
        final t = _tint.value;
        final pop = _pop.value;
        final on = widget.on;
        return Raised(
          face: Color.lerp(c.surface, violet, t)!,
          edge: Color.lerp(c.edge, violetEdge, t)!,
          radius: 26,
          raise: 4,
          rim: t < 0.5,
          checkbox: true,
          selected: on,
          label: d.label,
          onTap: widget.onTap,
          padding: const EdgeInsets.fromLTRB(7, 6, 15, 6),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Container(
              width: 32,
              height: 32,
              decoration: BoxDecoration(color: on ? Colors.white : c.page, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: pop > 0.5
                  ? Transform.rotate(angle: (pop - 1) * 60 * 3.14159 / 180, child: Transform.scale(scale: pop, child: const Icon24(Ico.Check, size: 17, color: violet)))
                  : Icon24(deviceIcon(d.platform), size: 17, color: d.linked ? c.accent : c.muted),
            ),
            const SizedBox(width: 9),
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 190),
              child: Text(d.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(color: on ? Colors.white : c.text)),
            ),
            if (!d.linked) ...[
              const SizedBox(width: 9),
              Text(d.short, style: Txt.small.copyWith(color: on ? Colors.white.withValues(alpha: 0.75) : c.muted)),
            ],
          ]),
        );
      },
    );
  }
}

/// Who and what to send. [held]: something from another app is waiting already, so only who is asked. Returns
/// whether anything was sent.
/// Before sending: a picked device that is offline but shows up nearby under a new code ([Engine.movedTo]) is offered at
/// that code. The nearby list cannot prove who is behind it, so the user decides; a device that holds a key from this
/// one still has to prove itself before anything goes there ([Engine.followDevice]). Returns the codes to send to.
Future<List<String>> followMoved(BuildContext context, Engine engine, List<String> codes) async {
  final out = <String>[];
  for (final code in codes) {
    final d = engine.devices[code];
    final to = d == null ? null : engine.movedTo(d);
    if (d == null || to == null || !context.mounted) {
      out.add(code);
      continue;
    }
    final yes = await openSheet<bool>(context, (_) => _MovedSheet(name: d.label, from: code, to: to)) ?? false;
    out.add(yes ? engine.followDevice(code) : code);
  }
  return out;
}

class _MovedSheet extends StatelessWidget {
  const _MovedSheet({required this.name, required this.from, required this.to});
  final String name, from, to;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      Text('Did $name change its code?', style: Txt.heading.copyWith(color: c.text)),
      Padding(
        padding: const EdgeInsets.only(top: 6, bottom: 20),
        child: Text('$name is offline at ${formatCode(from)}, but a device on your network says it is $name with the code ${formatCode(to)}. Send there instead?',
            style: Txt.body.copyWith(color: c.muted)),
      ),
      Row(children: [
        Expanded(child: Pill('Keep waiting', look: Look.soft, expand: true, onTap: () => Navigator.pop(context, false))),
        const SizedBox(width: 12),
        Expanded(child: Pill('Use the new code', expand: true, onTap: () => Navigator.pop(context, true))),
      ]),
    ]);
  }
}

/// What the screens say when a device's code changed (see [EngineEvent]); null for other events.
String? identityNews(EngineEvent e) {
  final d = e.device;
  return switch (e.type) {
    'moved' when d != null => '${d.label} has a new code: ${formatCode(d.code)}. Your list uses it now.',
    'notSame' when d != null && e.code != null => '${formatCode(e.code!)} could not prove it is ${d.label}, so nothing goes there.',
    'renewed' when e.code != null => 'This code was in use on another device too, so this one has a new code: ${formatCode(e.code!)}.',
    _ => null,
  };
}

Future<bool> openSendSheet(BuildContext context, {required List<String> codes, required ValueChanged<String> toggle, VoidCallback? held}) async {
  // Phones get the drawer with its own gallery; a TV keeps this list, which a remote can move through.
  if (held == null && HopScope.of(context).kind != DeviceKind.tv) return openSendDrawer(context, codes: codes, toggle: toggle);
  final sent = await openSheet<bool>(context, (_) => _SendSheet(codes: codes, toggle: toggle, held: held));
  return sent ?? false;
}

class _SendSheet extends StatefulWidget {
  const _SendSheet({required this.codes, required this.toggle, this.held});
  final List<String> codes;
  final ValueChanged<String> toggle;
  final VoidCallback? held;
  @override
  State<_SendSheet> createState() => _SendSheetState();
}

class _SendSheetState extends State<_SendSheet> {
  late List<String> _codes = [...widget.codes];
  bool _preparing = false;
  bool _writing = false;
  final _text = TextEditingController();

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _toggle(String code) {
    widget.toggle(code);
    setState(() => _codes = _codes.contains(code) ? (_codes.toList()..remove(code)) : [..._codes, code]);
  }

  Future<void> _pick(Engine engine, String what) async {
    final to = await followMoved(context, engine, [..._codes]);
    if (!mounted) return;
    setState(() => _preparing = true);
    List<OutItem> list;
    final tv = HopScope.of(context).kind == DeviceKind.tv;
    try {
      // A TV has no system file picker (and its photo picker is not made for a remote): DropKiwi shows the files.
      list = tv ? await browseToSend(context, what) : await Native.pick(what);
    } on PlatformException catch (e) {
      // A phone without a picker app for this (some Android builds): the same browser.
      list = e.code == 'none' && Native.android && mounted ? await browseToSend(context, what) : const [];
      if (e.code != 'none' && mounted) toast(context, e.message ?? 'The files could not be opened');
    } catch (_) {
      list = const [];
      if (mounted) toast(context, 'The files could not be opened');
    }
    if (!mounted) return;
    if (list.isEmpty) {
      setState(() => _preparing = false);
      return;
    }
    engine.sendFilesTo(to, list);
    Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final hop = HopScope.of(context);
    return EngineBuilder(builder: (context, engine) {
      final ones = engine.paired.where((d) => _codes.contains(d.code)).toList();
      final one = _codes.length == 1 && ones.length == 1 ? ones.first : null;
      final List<Widget> body;
      if (_preparing) {
        body = [
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 34),
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              const SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 3, color: violet)),
              const SizedBox(width: 12),
              Text('Getting the files ready…', style: Txt.body.copyWith(color: c.muted)),
            ]),
          ),
        ];
      } else if (_writing) {
        body = [
          Field(controller: _text, hint: 'Write or paste a link or text', lines: 4, autofocus: true, onChanged: (_) => setState(() {})),
          const SizedBox(height: 14),
          Pill('Send', icon: Ico.Send, expand: true, enabled: _text.text.trim().isNotEmpty && _codes.isNotEmpty, onTap: () async {
            final to = await followMoved(context, engine, _codes);
            if (!context.mounted) return;
            engine.sendTextTo(to, _text.text);
            Navigator.pop(context, true);
          }),
        ];
      } else if (_codes.isEmpty) {
        body = const [];
      } else if (widget.held != null) {
        body = [
          const SizedBox(height: 12),
          Pill(_codes.length > 1 ? 'Send to ${_codes.length} devices' : 'Send', icon: Ico.Send, expand: true, onTap: () async {
            final to = await followMoved(context, engine, _codes);
            if (!context.mounted) return;
            hop.sendShared(to);
            Navigator.pop(context, true);
          }),
        ];
      } else {
        final rows = [
          ('Photos', Ico.Image, () => _pick(engine, 'image')),
          ('Videos', Ico.Video, () => _pick(engine, 'video')),
          ('Files', Ico.Files, () => _pick(engine, 'files')),
          ('Music', Ico.Music, () => _pick(engine, 'audio')),
          ('A whole folder', Ico.Folder, () => _pick(engine, 'folder')),
          ('Text or link', Ico.Type, () => setState(() => _writing = true)),
        ];
        body = [
          const SizedBox(height: 10),
          for (var i = 0; i < rows.length; i++) ...[
            if (i > 0) const SizedBox(height: 11),
            PopIn(index: i, child: _What(text: rows[i].$1, icon: rows[i].$2, onTap: rows[i].$3)),
          ],
        ];
      }
      return SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Padding(
            padding: const EdgeInsets.only(bottom: 12, left: 4),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Row(children: [
                Expanded(child: Text('Send to', style: Txt.heading.copyWith(color: c.text))),
                if (one != null) RoundButton(Ico.More, 'Options for ${one.label}', tint: c.muted, onTap: () => openDeviceOptions(context, one)),
              ]),
            ),
          ),
          if (!_preparing) _Who(engine: engine, codes: _codes, toggle: _toggle),
          ...body,
        ]),
      );
    });
  }
}

class _What extends StatelessWidget {
  const _What({required this.text, required this.icon, required this.onTap});
  final String text;
  final Glyph icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Raised(
      face: c.surface,
      edge: c.edge,
      onTap: onTap,
      label: text,
      padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 16),
      child: Row(children: [Icon24(icon, color: c.text), const SizedBox(width: 16), Text(text, style: Txt.item.copyWith(color: c.text))]),
    );
  }
}

Future<void> openDeviceOptions(BuildContext context, Device d) => openSheet<void>(context, (_) => _DeviceOptions(d));

class _DeviceOptions extends StatefulWidget {
  const _DeviceOptions(this.d);
  final Device d;
  @override
  State<_DeviceOptions> createState() => _DeviceOptionsState();
}

class _DeviceOptionsState extends State<_DeviceOptions> {
  late final _name = TextEditingController(text: widget.d.label);
  bool _sure = false;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final d = widget.d;
    final engine = HopScope.of(context).engine;
    final seen = d.link != LinkState.offline ? d.short.toLowerCase() : (d.lastSeen > 0 ? 'last seen ${formatAgo(d.lastSeen)}' : 'not seen yet');
    return SingleChildScrollView(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Text(d.label, style: Txt.heading.copyWith(color: c.text)),
        Padding(
          padding: const EdgeInsets.only(top: 2, bottom: 18),
          child: Text('${d.platform.trim().isEmpty ? 'Device' : d.platform}, $seen', style: Txt.small.copyWith(color: c.muted)),
        ),
        Padding(padding: const EdgeInsets.only(left: 6, bottom: 8), child: Text('Its name on this phone', style: Txt.small.copyWith(color: c.muted))),
        Field(controller: _name, hint: d.name, formatters: [LengthLimitingTextInputFormatter(60)]),
        const SizedBox(height: 14),
        Pill('Save name', expand: true, onTap: () {
          engine.renameDevice(d.code, _name.text.trim() == d.name ? '' : _name.text);
          Navigator.pop(context);
        }),
        const SizedBox(height: 8),
        Center(
          child: LinkText(_sure ? 'Tap again to remove it' : 'Remove this device', color: c.bad, onTap: () {
            if (_sure) {
              engine.removeDevice(d.code);
              Navigator.pop(context);
            } else {
              setState(() => _sure = true);
            }
          }),
        ),
      ]),
    );
  }
}

// ---------- Connect ----------

/// This phone's QR code and code, and a field to type another device's code. Closes once a device connects.
Future<void> openConnectSheet(BuildContext context, {String? problem}) => openSheet<void>(context, (_) => _ConnectSheet(start: problem));

class _ConnectSheet extends StatefulWidget {
  const _ConnectSheet({this.start});
  final String? start;
  @override
  State<_ConnectSheet> createState() => _ConnectSheetState();
}

class _ConnectSheetState extends State<_ConnectSheet> {
  final _typed = TextEditingController();
  late String? _problem = widget.start;
  bool _looking = false;
  int? _linked;
  StreamSubscription<void>? _sub;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_sub != null) return;
    final engine = HopScope.of(context).engine;
    // Once something connects, the sheet with the code has done its job.
    _linked = engine.devices.values.where((d) => d.linked).length;
    _sub = engine.changes.listen((_) {
      final n = engine.devices.values.where((d) => d.linked).length;
      if (n > (_linked ?? 0) && mounted) {
        _sub?.cancel();
        Navigator.pop(context);
      }
      _linked = n;
    });
  }

  @override
  void dispose() {
    _sub?.cancel();
    _typed.dispose();
    super.dispose();
  }

  Future<void> _add() async {
    if (_looking) return;
    setState(() {
      _looking = true;
      _problem = null;
    });
    final problem = await HopScope.of(context).join(_typed.text);
    if (!mounted) return;
    setState(() {
      _looking = false;
      _problem = problem;
    });
    if (problem == null) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return EngineBuilder(builder: (context, engine) {
      return SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Connect a device', textAlign: TextAlign.center, style: Txt.heading.copyWith(color: c.text)),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 18),
            child: Text(
              'Point the iPhone camera at this, or scan it from DropKiwi on the other device. You then accept it here.',
              textAlign: TextAlign.center,
              style: Txt.small.copyWith(color: c.muted),
            ),
          ),
          Raised(
            face: Colors.white,
            edge: c.dark ? const Color(0xFF9A9AA4) : c.edge,
            radius: 36,
            raise: 7,
            padding: const EdgeInsets.all(22),
            child: Qr(engine: engine, size: 208),
          ),
          Padding(
            padding: const EdgeInsets.only(top: 10, bottom: 14),
            child: CodeRow(engine: engine, size: 27),
          ),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Field(
                controller: _typed,
                hint: 'Or type its code here',
                caps: TextCapitalization.characters,
                autocorrect: false,
                keyboard: TextInputType.visiblePassword,
                action: TextInputAction.done,
                formatters: [LengthLimitingTextInputFormatter(120), CodeInput()],
                onChanged: (_) => setState(() => _problem = null),
                onSubmitted: (_) => _add(),
              ),
            ),
            const SizedBox(width: 10),
            Pill(_looking ? 'Looking…' : 'Add', enabled: !_looking && _typed.text.trim().isNotEmpty, onTap: _add),
          ]),
          if (_looking)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Text('Looking for that device. Keep DropKiwi open on it.', textAlign: TextAlign.center, style: Txt.small.copyWith(color: c.muted)),
            ),
          if (_problem != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_problem!, textAlign: TextAlign.center, style: Txt.small.copyWith(color: c.bad))),
          if (io.hasLocal)
            Padding(
              padding: const EdgeInsets.only(top: 14),
              child: Pill('No Wi-Fi? Share without it', icon: Ico.Wifi, look: Look.soft, expand: true, onTap: () {
                // Opened from the page under this sheet, which stays once this one closes.
                final nav = Navigator.of(context)..pop();
                unawaited(openHotspotSheet(nav.context));
              }),
            ),
        ]),
      );
    });
  }
}

/// Types a code the way it is shown, "K7QM-2XPA": upper case, the dash added by itself. The cursor stays after the
/// same character it was after. A pasted link is left alone.
class CodeInput extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final text = typingCode(newValue.text);
    if (text == newValue.text) return newValue;
    bool counts(String ch) => ch != '-' && ch.trim().isNotEmpty;
    final end = newValue.selection.end.clamp(0, newValue.text.length);
    var before = 0;
    for (final ch in newValue.text.substring(0, end).split('')) {
      if (counts(ch)) before++;
    }
    var at = 0;
    for (var seen = 0; at < text.length && seen < before; at++) {
      if (counts(text[at])) seen++;
    }
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: at));
  }
}

/// This device's code, with a button that copies just the code and, where a share sheet exists, one that shares the
/// whole invite link (opening it on another device asks to connect to this one).
class CodeRow extends StatelessWidget {
  const CodeRow({super.key, required this.engine, this.size = 19, this.color, this.center = true, this.share = true});
  final Engine engine;
  final double size;
  final Color? color;
  final bool center;

  /// Whether the share button sits in the row (off where the card has it in a corner).
  final bool share;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final code = formatCode(engine.me.code);
    final tv = HopScope.of(context).kind == DeviceKind.tv;
    final link = inviteLink(engine.site, engine.me.code);
    final button = (size * 1.9).clamp(36.0, 46.0);
    return Row(mainAxisSize: MainAxisSize.min, mainAxisAlignment: center ? MainAxisAlignment.center : MainAxisAlignment.start, children: [
      Flexible(
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(code, maxLines: 1, style: Txt.code.copyWith(fontSize: size, height: 1.35, color: color ?? c.text)),
        ),
      ),
      const SizedBox(width: 6),
      RoundButton(Ico.Copy, 'Copy code', size: button, tint: c.muted, onTap: () => copyText(context, code)),
      if (share && !tv && link != null) RoundButton(Ico.Share, 'Share invite link', size: button, tint: c.muted, onTap: () => shareInvite(context, engine)),
    ]);
  }
}

/// Shares the invite link; where sharing does not work, copies it.
Future<void> shareInvite(BuildContext context, Engine engine) async {
  final link = inviteLink(engine.site, engine.me.code);
  if (link == null) return;
  final problem = await io.shareText(link);
  if (problem != null && context.mounted) await copyText(context, link);
}

/// Opens the QR scanner, then connects what it found. On iOS and the web, where there is no Google scanner, the
/// connect sheet opens instead, to type the code.
Future<void> scanAndJoin(BuildContext context) async {
  final hop = HopScope.of(context);
  if (!Native.android && !Native.ios) return openConnectSheet(context);
  String? problem;
  try {
    final found = Native.android ? await Native.scan() : await Navigator.of(context).push<String>(MaterialPageRoute(fullscreenDialog: true, builder: (_) => const _Scanner()));
    if (found == null) return;
    if (context.mounted) toast(context, 'Looking for the other device…');
    problem = await hop.join(found);
  } on ScanProblem catch (e) {
    problem = e.message;
  }
  if (problem != null && context.mounted) await openConnectSheet(context, problem: problem);
}

/// Bytes and a name for a short line about something shared.
String sharedLine(Shared s) => s.text ?? '${s.items.length == 1 ? s.items.first.name : '${s.items.length} files'}, ${formatBytes(s.items.fold<int>(0, (a, i) => a + i.size))}';

/// The camera on iOS, where Google's scanner is not available. Closes with the first QR code it sees.
class _Scanner extends StatefulWidget {
  const _Scanner();
  @override
  State<_Scanner> createState() => _ScannerState();
}

class _ScannerState extends State<_Scanner> {
  final _camera = MobileScannerController(formats: const [BarcodeFormat.qrCode]);
  bool _done = false;

  @override
  void dispose() {
    _camera.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.black,
        body: Stack(children: [
          MobileScanner(
            controller: _camera,
            onDetect: (found) {
              final text = found.barcodes.map((b) => b.rawValue).whereType<String>().firstOrNull;
              if (text == null || _done) return;
              _done = true;
              Navigator.pop(context, text);
            },
            errorBuilder: (context, error) => Center(
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: Text('The camera is not available. Allow it in Settings, or type the code instead.', textAlign: TextAlign.center, style: Txt.body.copyWith(color: Colors.white)),
              ),
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: RoundButton(Ico.Close, 'Close', tint: Colors.white, back: const Color(0x66000000), onTap: () => Navigator.pop(context)),
            ),
          ),
        ]),
      );
}
