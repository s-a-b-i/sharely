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
            child: ListView(padding: EdgeInsets.fromLTRB(18, 10, 18, barSpace + 28 + MediaQuery.paddingOf(context).bottom), children: [
              Padding(
                padding: const EdgeInsets.only(left: 4),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 48),
                  child: Row(children: [
                    Expanded(child: Semantics(header: true, child: Text('Settings', style: Txt.title.copyWith(color: c.text)))),
                    // The help form (FormSubmit) is for early testers only: builds for Google Play leave it out
                    // (flutter build appbundle --dart-define=STORE=play).
                    if (!playStore) RoundButton(Ico.Help, 'Ask for help', back: c.surface, size: 42, edge: c.edge, onTap: () => openSheet<void>(context, (_) => const _HelpSheet())),
                  ]),
                ),
              ),
              const SizedBox(height: 16),
              _Profile(engine: engine),
              const SizedBox(height: 22),
              const _Heading('Notifications'),
              _Alerts(engine: engine),
              const SizedBox(height: 22),
              const _Heading('Receiving and nearby'),
              _Tiles(children: [
                _Tile(
                  icon: Ico.Shield,
                  title: 'Auto-accept',
                  hint: 'Files from your devices start at once. New devices always ask.',
                  on: s.autoAccept,
                  change: (v) => engine.updateSettings((s) => s.autoAccept = v),
                ),
                if (Native.android)
                  _Tile(
                    icon: Ico.Inbox,
                    title: 'Receive when closed',
                    hint: s.allDay ? 'All day, until you turn it off.' : 'For 10 minutes after you leave, longer while files move.',
                    on: s.background,
                    change: (v) => engine.updateSettings((s) {
                      s.background = v;
                      if (!v) s.allDay = false;
                    }),
                  ),
                if (Native.android)
                  _Tile(
                    icon: Ico.Globe,
                    title: 'Reachable all day',
                    hint: 'No 10-minute limit. Uses more battery.',
                    on: s.background && s.allDay,
                    change: (v) => engine.updateSettings((s) {
                      s.allDay = v;
                      if (v) s.background = true;
                    }),
                  ),
                _Tile(
                  icon: Ico.Radio,
                  title: 'Visible nearby',
                  hint: 'Devices on this Wi-Fi or hotspot can find you.',
                  on: s.discoverable,
                  change: (v) => engine.updateSettings((s) => s.discoverable = v),
                ),
                _Tile(
                  icon: Ico.Place,
                  title: 'Distances',
                  hint: 'How far your devices are, on the map. Never sent to a server.',
                  on: s.location,
                  change: (v) async {
                    if (v) {
                      if (!await turnOnDistances(engine) && context.mounted) toast(context, "Allow your location in the app's settings to see distances", long: true);
                    } else {
                      await engine.updateSettings((s) => s.location = false);
                    }
                  },
                ),
              ]),
              if (Native.android) ...[
                const SizedBox(height: 16),
                _Group(children: [_Choice('Save received files to', s.saveLabel, Ico.FolderDown, () => chooseSaveFolder(context, engine))]),
              ],
              const SizedBox(height: 26),
              Center(child: Text('DropKiwi $appVersion', style: withWeight(Txt.small, 600).copyWith(color: c.muted))),
            ]),
          ),
        ),
      );
    });
  }
}

class _Heading extends StatelessWidget {
  const _Heading(this.text);
  final String text;
  @override
  Widget build(BuildContext context) =>
      Padding(padding: const EdgeInsets.only(left: 6, bottom: 10), child: Semantics(header: true, child: Text(text, style: withWeight(Txt.body, 700).copyWith(color: context.c.text))));
}

/// This device: its picture, its name (tap to change it, right there) and its code. Share the invite in the corner.
class _Profile extends StatefulWidget {
  const _Profile({required this.engine});
  final Engine engine;
  @override
  State<_Profile> createState() => _ProfileState();
}

class _ProfileState extends State<_Profile> {
  bool _editing = false;
  late final _name = TextEditingController();
  final _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _focus.addListener(() {
      if (!_focus.hasFocus && _editing) _save();
    });
  }

  @override
  void dispose() {
    _name.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _edit() {
    _name.text = widget.engine.typedName.isEmpty ? widget.engine.me.name : widget.engine.typedName;
    _name.selection = TextSelection(baseOffset: 0, extentOffset: _name.text.length);
    setState(() => _editing = true);
    WidgetsBinding.instance.addPostFrameCallback((_) => _focus.requestFocus());
  }

  void _save() {
    final n = _name.text.trim();
    unawaited(widget.engine.setName(n.length > 60 ? n.substring(0, 60) : n));
    setState(() => _editing = false);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final engine = widget.engine;
    return Raised(
      face: c.surface,
      edge: c.edge,
      radius: 32,
      raise: 6,
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 18),
      child: Stack(children: [
        Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const SizedBox(height: 6),
          Center(
            child: SizedBox.square(
              dimension: 76,
              child: CustomPaint(
                painter: _PuckPainter(),
                child: Center(child: Icon24(deviceIcon(engine.platform), size: 32, color: Colors.white)),
              ),
            ),
          ),
          const SizedBox(height: 14),
          SizedBox(
            height: 40,
            child: _editing
                ? TextField(
                    controller: _name,
                    focusNode: _focus,
                    textAlign: TextAlign.center,
                    maxLength: 60,
                    textInputAction: TextInputAction.done,
                    onSubmitted: (_) => _save(),
                    style: Txt.heading.copyWith(color: c.text),
                    decoration: InputDecoration(
                      counterText: '',
                      isDense: true,
                      border: InputBorder.none,
                      hintText: engine.me.name,
                      contentPadding: const EdgeInsets.symmetric(vertical: 6),
                    ),
                  )
                : Semantics(
                    button: true,
                    label: 'Name ${engine.me.name}, tap to change it',
                    excludeSemantics: true,
                    child: GestureDetector(
                      onTap: _edit,
                      child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                        Flexible(child: Text(engine.me.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.heading.copyWith(color: c.text))),
                        const SizedBox(width: 8),
                        Icon24(Ico.Edit, size: 17, color: c.muted),
                      ]),
                    ),
                  ),
          ),
          // A line under the name while it is typed, so it reads as a field.
          AnimatedContainer(
            duration: context.still ? Duration.zero : const Duration(milliseconds: 160),
            height: 2,
            margin: const EdgeInsets.symmetric(horizontal: 60),
            color: _editing ? violet : Colors.transparent,
          ),
          const SizedBox(height: 6),
          CodeRow(engine: engine, size: 18, color: c.muted, share: false),
        ]),
        Positioned(
          top: 0,
          right: 0,
          child: RoundButton(Ico.Share, 'Share the invite link', back: c.page, size: 40, tint: c.text, onTap: () => shareInvite(context, engine)),
        ),
      ]),
    );
  }
}

/// How DropKiwi tells you something arrived: silent, a buzz, or a chime. And a way to turn notifications on.
class _Alerts extends StatefulWidget {
  const _Alerts({required this.engine});
  final Engine engine;
  @override
  State<_Alerts> createState() => _AlertsState();
}

class _AlertsState extends State<_Alerts> with WidgetsBindingObserver {
  bool _allowed = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(_check());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // Back from the system settings: notifications may have been turned on there.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(_check());
  }

  Future<void> _check() async {
    final on = await Native.notificationsOn();
    if (mounted && on != _allowed) setState(() => _allowed = on);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final s = widget.engine.settings;
    // A TV cannot vibrate, so it only offers Silent and Sound.
    final tv = HopScope.of(context).kind == DeviceKind.tv;
    final modes = [(Ico.BellOff, 'Silent'), if (!tv) (Ico.Vibrate, 'Vibrate'), (Ico.Bell, 'Sound')];
    final mode = s.sounds ? 'Sound' : (s.vibrate && !tv ? 'Vibrate' : 'Silent');
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (!_allowed && Native.android)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Raised(
            face: c.surface,
            edge: c.edge,
            radius: 26,
            raise: 5,
            padding: const EdgeInsets.fromLTRB(18, 14, 14, 14),
            child: Row(children: [
              Icon24(Ico.BellOff, size: 22, color: c.warn),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Notifications are off', style: Txt.item.copyWith(color: c.text)),
                  Text('Turn them on to see files arrive and accept them.', style: Txt.small.copyWith(color: c.muted)),
                ]),
              ),
              const SizedBox(width: 10),
              Pill('Turn on', height: 42, onTap: () async {
                await Native.askNotifications();
                await _check();
              }),
            ]),
          ),
        ),
      Row(children: [
        for (var i = 0; i < modes.length; i++) ...[
          if (i > 0) const SizedBox(width: 10),
          Expanded(
            child: Raised(
              face: mode == modes[i].$2 ? violet : c.surface,
              edge: mode == modes[i].$2 ? violetEdge : c.edge,
              rim: mode != modes[i].$2,
              radius: 24,
              raise: 5,
              selected: mode == modes[i].$2,
              label: modes[i].$2,
              onTap: () {
                HapticFeedback.selectionClick();
                widget.engine.updateSettings((s) {
                  s.sounds = modes[i].$2 == 'Sound';
                  s.vibrate = modes[i].$2 == 'Vibrate';
                });
                if (modes[i].$2 == 'Vibrate') unawaited(Native.buzz());
              },
              padding: const EdgeInsets.symmetric(vertical: 14),
              child: Column(children: [
                Icon24(modes[i].$1, size: 24, color: mode == modes[i].$2 ? Colors.white : c.text),
                const SizedBox(height: 6),
                Text(modes[i].$2, style: withWeight(Txt.small, 700).copyWith(color: mode == modes[i].$2 ? Colors.white : c.text)),
              ]),
            ),
          ),
        ],
      ]),
    ]);
  }
}

/// On-off settings as tiles, two to a row: tap anywhere on one to switch it.
class _Tiles extends StatelessWidget {
  const _Tiles({required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        final w = (box.maxWidth - 10) / 2;
        return Wrap(spacing: 10, runSpacing: 10, children: [for (final t in children) SizedBox(width: w, child: t)]);
      });
}

class _Tile extends StatelessWidget {
  const _Tile({required this.icon, required this.title, required this.hint, required this.on, required this.change});
  final Glyph icon;
  final String title, hint;
  final bool on;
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
      child: Raised(
        face: c.surface,
        edge: on ? violetEdge : c.edge,
        radius: 24,
        raise: 5,
        onTap: () {
          HapticFeedback.selectionClick();
          change(!on);
        },
        padding: const EdgeInsets.fromLTRB(14, 14, 12, 14),
        child: SizedBox(
          height: 118,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              AnimatedContainer(
                duration: context.still ? Duration.zero : const Duration(milliseconds: 160),
                width: 38,
                height: 38,
                decoration: BoxDecoration(shape: BoxShape.circle, color: on ? violet : c.page),
                alignment: Alignment.center,
                child: Icon24(icon, size: 19, color: on ? Colors.white : c.muted),
              ),
              const Spacer(),
              _Knob(on: on),
            ]),
            const SizedBox(height: 10),
            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(color: c.text, fontSize: 14.5)),
            const SizedBox(height: 2),
            Expanded(child: Text(hint, maxLines: 3, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: c.muted, fontSize: 12, height: 16 / 12))),
          ]),
        ),
      ),
    );
  }
}

/// A small switch that only shows the state; the whole tile is what is tapped.
class _Knob extends StatelessWidget {
  const _Knob({required this.on});
  final bool on;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final d = context.still ? Duration.zero : const Duration(milliseconds: 160);
    return AnimatedContainer(
      duration: d,
      width: 38,
      height: 22,
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: on ? violet : c.line, borderRadius: BorderRadius.circular(11)),
      child: AnimatedAlign(
        duration: d,
        curve: Curves.easeOut,
        alignment: on ? Alignment.centerRight : Alignment.centerLeft,
        child: Container(width: 16, height: 16, decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle)),
      ),
    );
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


// ---------- help ----------

/// Where help messages go, for now (the early test builds). FormSubmit passes a form on to this address by email; the
/// first message asks the address's owner to confirm once.
const _helpTo = 'mycomputer2214@gmail.com';

/// Write to the people making DropKiwi: what happened, a way to answer, and a file if it helps (a screenshot).
/// Built for Google Play (--dart-define=STORE=play).
const playStore = String.fromEnvironment('STORE') == 'play';

class _HelpSheet extends StatefulWidget {
  const _HelpSheet();
  @override
  State<_HelpSheet> createState() => _HelpSheetState();
}

class _HelpSheetState extends State<_HelpSheet> {
  final _text = TextEditingController();
  final _reply = TextEditingController();
  OutItem? _file;
  bool _sending = false;
  String? _problem;

  static const _maxFile = 5 * 1024 * 1024;

  @override
  void dispose() {
    _text.dispose();
    _reply.dispose();
    super.dispose();
  }

  Future<void> _attach() async {
    try {
      final list = await Native.pick('files');
      if (list.isEmpty || !mounted) return;
      final f = list.first;
      if (f.size > _maxFile) {
        setState(() => _problem = 'That file is too big. Attach one under 5 MB, like a screenshot.');
        return;
      }
      setState(() {
        _file = f;
        _problem = null;
      });
    } catch (_) {
      if (mounted) setState(() => _problem = 'The file could not be opened');
    }
  }

  Future<void> _send(Engine engine) async {
    setState(() {
      _sending = true;
      _problem = null;
    });
    try {
      final r = http.MultipartRequest('POST', Uri.parse('https://formsubmit.co/$_helpTo'))
        ..headers['Referer'] = 'https://dropkiwi.app/'
        ..fields.addAll({
          '_subject': 'DropKiwi help: ${engine.me.name}',
          '_captcha': 'false',
          '_template': 'table',
          'message': _text.text.trim(),
          if (_reply.text.trim().isNotEmpty) 'email': _reply.text.trim(),
          'device': '${engine.me.name}, ${engine.platform}',
          'app': 'DropKiwi $appVersion',
        });
      final f = _file;
      if (f != null) {
        final bytes = await f.read(0, f.size);
        r.files.add(http.MultipartFile.fromBytes('attachment', bytes, filename: f.name));
      }
      final res = await r.send().timeout(const Duration(seconds: 40));
      if (res.statusCode >= 400) throw Exception('status ${res.statusCode}');
      if (!mounted) return;
      Navigator.pop(context);
      toast(context, 'Sent. Thank you, we will look into it.', long: true);
    } catch (_) {
      if (mounted) {
        setState(() {
          _sending = false;
          _problem = 'It could not be sent. Check the internet connection and try again.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final engine = HopScope.of(context).engine;
    final reply = _reply.text.trim();
    final replyOk = reply.isEmpty || RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(reply);
    return SingleChildScrollView(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Text('Ask for help', style: Txt.heading.copyWith(color: c.text)),
        Padding(
          padding: const EdgeInsets.only(top: 2, bottom: 16),
          child: Text('Tell us what happened. A screenshot helps.', style: Txt.small.copyWith(color: c.muted)),
        ),
        Field(controller: _text, hint: 'What happened, and what did you expect?', lines: 5, autofocus: true, onChanged: (_) => setState(() {})),
        const SizedBox(height: 10),
        Field(controller: _reply, hint: 'Your email, to get an answer (optional)', keyboard: TextInputType.emailAddress, onChanged: (_) => setState(() {})),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(
            child: _file == null
                ? LinkText('Attach a file (optional)', onTap: _attach)
                : Row(children: [
                    Icon24(Ico.Clip, size: 18, color: c.muted),
                    const SizedBox(width: 8),
                    Expanded(child: Text(_file!.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: c.text))),
                    RoundButton(Ico.Close, 'Remove the file', size: 34, tint: c.muted, onTap: () => setState(() => _file = null)),
                  ]),
          ),
        ]),
        if (_problem != null || !replyOk)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(_problem ?? 'That email address looks incomplete', style: Txt.small.copyWith(color: c.bad)),
          ),
        const SizedBox(height: 14),
        Pill(_sending ? 'Sending…' : 'Send', icon: Ico.Send, expand: true, enabled: !_sending && replyOk && _text.text.trim().length >= 3, onTap: () => _send(engine)),
      ]),
    );
  }
}
