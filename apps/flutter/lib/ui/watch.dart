// Wear OS: the phone app's colours and type on a small round screen, for receiving. The QR code and code to connect,
// the dark island when something connects or arrives, a liquid circle while files arrive, and Accept or Decline
// for requests.
import 'package:flutter/material.dart';

import '../app.dart';
import '../core/codes.dart';
import '../core/engine.dart';
import '../core/models.dart';
import '../core/safe.dart';
import 'design.dart';
import 'icons.dart';
import 'news.dart';
import 'sheets.dart';
import 'thread.dart';

class WatchMain extends StatefulWidget {
  const WatchMain({super.key});
  @override
  State<WatchMain> createState() => _WatchMainState();
}

class _WatchMainState extends State<WatchMain> {
  final _later = <String>{};

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Material(
      color: c.page,
      child: EngineBuilder(builder: (context, engine) {
        final t = engine.requests.where((t) => !_later.contains(t.id)).lastOrNull;
        final d = engine.asking.where((d) => !_later.contains(d.code)).firstOrNull;
        final Widget body;
        if (t != null) {
          body = _Ask(
            key: ValueKey('t${t.id}'),
            icon: t.text != null ? Ico.Text : Ico.Down,
            title: '${t.peerName} wants to send ${t.text != null ? 'a text' : t.title}',
            text: t.text != null ? null : formatBytes(t.total),
            onNo: () => engine.respond(t.id, false),
            onYes: () => engine.respond(t.id, true),
            later: () => setState(() => _later.add(t.id)),
          );
        } else if (d != null) {
          body = _Ask(
            key: ValueKey('d${d.code}'),
            icon: deviceIcon(d.platform),
            title: '${d.label} wants to connect',
            text: d.platform,
            onNo: () => engine.removeDevice(d.code),
            onYes: () => engine.addDevice(d.code),
            later: () => setState(() => _later.add(d.code)),
          );
        } else {
          body = _Home(key: const ValueKey('home'), engine: engine);
        }
        return Stack(children: [
          Positioned.fill(child: AnimatedSwitcher(duration: context.still ? Duration.zero : const Duration(milliseconds: 220), child: body)),
          Positioned.fill(child: ConnectNews(engine: engine)),
        ]);
      }),
    );
  }
}

class _Home extends StatelessWidget {
  const _Home({super.key, required this.engine});
  final Engine engine;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final me = engine.me;
    final active = engine.transfers.values.where((t) => t.status == Status.active).firstOrNull;
    return LayoutBuilder(builder: (context, box) {
      // A round screen loses its corners: keep everything inside the circle.
      final side = box.biggest.shortestSide;
      final pad = side * 0.13;
      return SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(pad, pad, pad, pad),
        child: Column(children: [
          if (active != null) ...[
            Liquid(progress: active.progress, size: side * 0.5, style: Txt.heading.copyWith(fontSize: 22), empty: c.line, dry: c.text, full: violet, wet: Colors.white),
            const SizedBox(height: 8),
            Text(active.incoming ? 'From ${active.peerName}' : 'To ${active.peerName}', textAlign: TextAlign.center, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: c.text)),
            Text(active.title, textAlign: TextAlign.center, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: c.muted)),
          ] else ...[
            Container(
              padding: EdgeInsets.all(side * 0.04),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(side * 0.08)),
              child: Qr(engine: engine, size: side * 0.42),
            ),
            const SizedBox(height: 8),
            Text(formatCode(me.code), style: Txt.code.copyWith(fontSize: 15, height: 20 / 15, color: c.text)),
            Text(
              me.status == MeStatus.online ? me.name : (me.status == MeStatus.starting ? 'Connecting…' : 'Offline'),
              textAlign: TextAlign.center,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Txt.small.copyWith(fontSize: 12, color: me.status == MeStatus.online ? c.muted : (me.status == MeStatus.starting ? c.warn : c.bad)),
            ),
          ],
        ]),
      );
    });
  }
}

class _Ask extends StatelessWidget {
  const _Ask({super.key, required this.icon, required this.title, this.text, required this.onNo, required this.onYes, required this.later});
  final Glyph icon;
  final String title;
  final String? text;
  final VoidCallback onNo, onYes, later;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return LayoutBuilder(builder: (context, box) {
      final side = box.biggest.shortestSide;
      return Semantics(
        label: title,
        explicitChildNodes: true,
        // Small round watches are under 200 points: the text takes two lines there, and if it still does not fit the
        // question scrolls with the bezel instead of running off the screen.
        child: SingleChildScrollView(
          padding: EdgeInsets.all(side * 0.12),
          child: ConstrainedBox(
           constraints: BoxConstraints(minHeight: side * 0.76),
           child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            Icon24(icon, size: 26, color: c.text),
            const SizedBox(height: 6),
            Text(title, textAlign: TextAlign.center, maxLines: side < 210 ? 2 : 3, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(fontSize: 14, height: 18 / 14, color: c.text)),
            if (text != null && text!.isNotEmpty) Text(text!, textAlign: TextAlign.center, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(fontSize: 12, color: c.muted)),
            const SizedBox(height: 10),
            Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              RoundButton(Ico.Close, 'Decline', tint: c.text, back: c.surface, size: 48, edge: c.edge, onTap: onNo),
              const SizedBox(width: 14),
              _Yes(onTap: onYes),
            ]),
           ]),
          ),
        ),
      );
    });
  }
}

class _Yes extends StatelessWidget {
  const _Yes({required this.onTap});
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => SizedBox(
        width: 48,
        height: 51,
        child: Raised(
          face: violet,
          edge: violetEdge,
          rim: false,
          radius: 48,
          raise: 3,
          autofocus: true,
          label: 'Accept',
          onTap: onTap,
          child: const SizedBox.square(dimension: 48, child: Center(child: Icon24(Ico.Check, size: 22, color: Colors.white))),
        ),
      );
}
