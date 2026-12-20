// Android TV and Google TV: the phone app's design, laid out for a screen across the room and a remote. The city
// is on the left, this TV's QR code and what to do next on the right, and Home, Files and Settings are pills along
// the top. Everything is reached with the D-pad; requests are accepted with the remote.
import 'package:flutter/material.dart';

import '../core/engine.dart';
import '../core/models.dart';
import 'city.dart';
import 'design.dart';
import 'home.dart';
import 'icons.dart';
import 'sheets.dart';

/// The pills along the top of the TV screen.
class TvBar extends StatelessWidget {
  const TvBar({super.key, required this.screen, required this.go, required this.engine});
  final Screen screen;
  final ValueChanged<Screen> go;
  final Engine engine;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final me = engine.me;
    Widget pill(Screen s, String text, Glyph icon) {
      final on = s == screen;
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 5),
        child: Raised(
          face: on ? violet : c.surface,
          edge: on ? violetEdge : c.edge,
          rim: !on,
          radius: 26,
          raise: 4,
          selected: on,
          label: text,
          autofocus: s == Screen.home,
          onTap: () => go(s),
          padding: const EdgeInsets.fromLTRB(16, 10, 20, 10),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon24(icon, size: 19, color: on ? Colors.white : c.text),
            const SizedBox(width: 8),
            Text(text, style: Txt.item.copyWith(color: on ? Colors.white : c.text)),
          ]),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(48, 24, 48, 8),
      child: Row(children: [
        const Expanded(child: Align(alignment: Alignment.centerLeft, child: Logo())),
        FocusTraversalGroup(
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            pill(Screen.home, 'Home', Ico.House),
            pill(Screen.files, 'Files', Ico.Folder),
            pill(Screen.settings, 'Settings', Ico.Cog),
          ]),
        ),
        Expanded(
          child: Align(
            alignment: Alignment.centerRight,
            child: Text(
              switch (me.status) { MeStatus.online => 'Online', MeStatus.starting => 'Connecting…', _ => 'Offline' },
              style: Txt.small.copyWith(color: switch (me.status) { MeStatus.online => c.ok, MeStatus.starting => c.warn, _ => c.bad }),
            ),
          ),
        ),
      ]),
    );
  }
}

/// The TV's home: the city, and this TV's QR code to scan with a phone.
class TvHome extends StatelessWidget {
  const TvHome({super.key, required this.engine, required this.codes, required this.onStar, required this.onSend, required this.onCentre});
  final Engine engine;
  final List<String> codes;
  final ValueChanged<Star> onStar;
  final VoidCallback onSend, onCentre;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final me = engine.me;
    final running = engine.transfers.values.where((t) => t.status == Status.active).toList();
    final active = running.firstOrNull;
    final total = running.fold<int>(0, (a, t) => a + t.total);
    final paired = engine.paired;
    final chosen = paired.where((d) => codes.contains(d.code)).toList();
    final stars = [
      for (final d in paired)
        Star(
          code: d.code,
          name: d.label,
          platform: d.platform,
          linked: d.linked,
          nearby: false,
          moving: engine.transfers.values.where((t) => t.peer == d.code && t.status == Status.active).firstOrNull,
          way: d.place == null ? null : me.place?.to(d.place!),
          place: d.place,
          // Same building: within 150 m, or on the same Wi-Fi or hotspot (known even with no internet or location).
          here: (d.place != null && me.place != null && me.place!.to(d.place!).here) || engine.isLocal(d.code),
        ),
      for (final n in engine.nearbyNew) Star(code: n.code, name: n.name, platform: n.platform, linked: false, nearby: true, here: n.local),
    ];
    final linked = stars.where((s) => s.linked).length;
    final heading = chosen.isNotEmpty
            ? (chosen.length > 1 ? '${chosen.length} devices selected' : 'Ready to send to ${chosen.first.label}')
            : linked > 0
                ? 'Ready to receive'
                : 'Connect a phone';
    final sub = me.error ??
        (active != null
            ? sharingLine(active, running.length)
            : linked > 0
                ? 'Files you receive go to ${engine.settings.saveLabel}.'
                : 'Scan the code with the phone, or type it in DropKiwi there. You then accept it here.');

    return Padding(
      padding: const EdgeInsets.fromLTRB(48, 8, 48, 32),
      child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Expanded(
          child: FocusTraversalGroup(
            child: CityMap(
              stars: stars.take(maxStars).toList(),
              chosen: codes,
              progress: running.isEmpty ? null : running.fold<int>(0, (a, t) => a + t.done) / (total < 1 ? 1 : total),
              onTap: onStar,
              onCentre: onCentre,
              centreName: 'This TV',
              centreIcon: deviceIcon(engine.platform),
            ),
          ),
        ),
        const SizedBox(width: 32),
        SizedBox(
          width: 340,
          // A TV is only about 540 points tall. The text and the button always keep their room; the QR card takes
          // what is left and, when that is not enough (large text, a 720p TV), it scales down to fit.
          child: Column(mainAxisSize: MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Flexible(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: SizedBox(
                        width: 340,
                        child: Raised(
                          face: c.surface,
                          edge: c.edge,
                          radius: 36,
                          raise: 7,
                          padding: const EdgeInsets.all(18),
                          child: Column(children: [
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24)),
                              child: Qr(engine: engine, size: 176),
                            ),
                            const SizedBox(height: 12),
                            Text(me.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(fontSize: 18, height: 24 / 18, color: c.text)),
                            const SizedBox(height: 2),
                            CodeRow(engine: engine, size: 24),
                          ]),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),
                  // A long device name makes the line a little smaller rather than cutting the name off.
                  if (active == null || me.error != null) ...[
                    FittedBox(fit: BoxFit.scaleDown, child: Text(heading, textAlign: TextAlign.center, maxLines: 1, style: Txt.heading.copyWith(color: c.text))),
                    const SizedBox(height: 4),
                  ],
                  Text.rich(
                (active != null && me.error == null) ? sharingSpan(context, active, running.length) : TextSpan(text: sub),
                semanticsLabel: sub,
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Txt.small.copyWith(color: c.muted),
              ),
                  if (codes.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Center(child: Pill(codes.length > 1 ? 'Send to ${codes.length} devices' : 'Send files', icon: Ico.Send, height: 48, onTap: onSend)),
                  ],
          ]),
        ),
      ]),
    );
  }
}
