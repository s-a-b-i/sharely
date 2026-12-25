// The first time DropKiwi opens: what it needs and why, each with its own Allow button, before any system prompt
// appears. Nothing is asked without being explained first, and everything can be skipped and allowed later.
import 'package:flutter/material.dart';

import '../app.dart';
import '../platform/native.dart';
import 'design.dart';
import 'icons.dart';

/// Shows the permissions screen once, on Android. Later starts skip it.
Future<void> welcomeOnce(BuildContext context, Hop hop) async {
  if (!Native.android || hop.engine.settings.welcomed) return;
  final notes = await Native.notificationsOn();
  final files = await Native.filesAccess();
  if (!context.mounted) return;
  // A TV has no file picker, so DropKiwi shows the files itself; phones use the system picker and need nothing.
  final tv = hop.kind == DeviceKind.tv;
  if (notes && (!tv || files)) {
    await hop.engine.updateSettings((s) => s.welcomed = true);
    return;
  }
  await openSheet<void>(context, (_) => _Welcome(notes: notes, files: files, tv: tv));
  await hop.engine.updateSettings((s) => s.welcomed = true);
}

class _Welcome extends StatefulWidget {
  const _Welcome({required this.notes, required this.files, required this.tv});
  final bool notes, files, tv;
  @override
  State<_Welcome> createState() => _WelcomeState();
}

class _WelcomeState extends State<_Welcome> {
  late bool _notes = widget.notes;
  late bool _files = widget.files;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final device = widget.tv ? 'TV' : 'phone';
    return SingleChildScrollView(
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Center(child: Kiwi(width: 52)),
        const SizedBox(height: 12),
        Text('Two things before you start', textAlign: TextAlign.center, style: Txt.heading.copyWith(color: c.text)),
        const SizedBox(height: 4),
        Text('Allow them now, or later from Settings.', textAlign: TextAlign.center, style: Txt.small.copyWith(color: c.muted)),
        const SizedBox(height: 18),
        Raised(
          face: c.surface,
          edge: c.edge,
          radius: 30,
          raise: 6,
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 6),
          child: Column(children: [
            _Ask(
              icon: Ico.Bell,
              title: 'Notifications',
              hint: 'See files arriving and accept them while DropKiwi is in the background.',
              on: _notes,
              first: !_notes,
              allow: () async {
                final ok = await Native.askNotifications();
                if (mounted) setState(() => _notes = ok);
                if (!ok && context.mounted) toast(context, "Turn them on in the $device's settings, under Apps, DropKiwi.", long: true);
              },
            ),
            if (widget.tv) ...[
              const Line(),
              _Ask(
                icon: Ico.Folder,
                title: 'Files',
                hint: 'Send photos, videos and music, and open what you receive. This TV has no file picker, so DropKiwi shows them itself.',
                on: _files,
                first: _notes && !_files,
                allow: () async {
                  final ok = await Native.askAllFiles();
                  if (mounted) setState(() => _files = ok);
                },
              ),
            ],
          ]),
        ),
        const SizedBox(height: 18),
        Pill(_notes && (!widget.tv || _files) ? 'Start' : 'Not now', look: _notes && (!widget.tv || _files) ? Look.strong : Look.soft, expand: true,
            autofocus: _notes && (!widget.tv || _files), onTap: () => Navigator.pop(context)),
      ]),
    );
  }
}

class _Ask extends StatelessWidget {
  const _Ask({required this.icon, required this.title, required this.hint, required this.on, required this.first, required this.allow});
  final Glyph icon;
  final String title, hint;
  final bool on, first;
  final VoidCallback allow;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Row(children: [
        Icon24(icon, size: 22, color: c.muted),
        const SizedBox(width: 16),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: Txt.item.copyWith(color: c.text)),
            Text(hint, style: Txt.small.copyWith(color: c.muted)),
          ]),
        ),
        const SizedBox(width: 12),
        on
            ? Semantics(label: '$title allowed', child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon24(Ico.Check, size: 20, color: c.ok),
                const SizedBox(width: 6),
                Text('Allowed', style: Txt.small.copyWith(color: c.ok)),
              ]))
            : Pill('Allow', height: 44, autofocus: first, onTap: allow),
      ]),
    );
  }
}
