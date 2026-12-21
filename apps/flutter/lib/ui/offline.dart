import 'dart:async';

import 'package:flutter/material.dart';

import '../app.dart';
import '../core/models.dart';
import 'design.dart';
import 'icons.dart';
import 'sheets.dart';

/// "Share without Wi-Fi": this phone makes a hotspot only DropKiwi uses, and shows a QR code. DropKiwi on the other
/// phone scans it, joins the hotspot and connects; files then go straight between the two, no internet needed.
Future<void> openHotspotSheet(BuildContext context) => openSheet<void>(context, (_) => const _HotspotSheet());

class _HotspotSheet extends StatefulWidget {
  const _HotspotSheet();
  @override
  State<_HotspotSheet> createState() => _HotspotSheetState();
}

class _HotspotSheetState extends State<_HotspotSheet> {
  String? _problem;
  bool _starting = false;
  bool _asked = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_asked) return;
    _asked = true;
    if (HopScope.of(context).hotspot.value == null) unawaited(_start());
  }

  Future<void> _start() async {
    setState(() {
      _starting = true;
      _problem = null;
    });
    final problem = await HopScope.of(context).startHotspot();
    if (!mounted) return;
    setState(() {
      _starting = false;
      _problem = problem;
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final hop = HopScope.of(context);
    return ValueListenableBuilder<String?>(
      valueListenable: hop.hotspot,
      builder: (context, link, _) => SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Share without Wi-Fi', textAlign: TextAlign.center, style: Txt.heading.copyWith(color: c.text)),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 18),
            child: Text(
              link != null
                  ? 'On the other phone, open DropKiwi and scan this. It joins this phone and connects, no internet needed.'
                  : _problem != null
                      ? 'This phone could not start sharing.'
                      : 'Starting a hotspot only DropKiwi uses…',
              textAlign: TextAlign.center,
              style: Txt.small.copyWith(color: c.muted),
            ),
          ),
          if (_problem != null && link == null)
            // What went wrong, in place of the QR code, with the way out below.
            Column(children: [
              Container(
                width: 72,
                height: 72,
                decoration: BoxDecoration(color: c.bad.withValues(alpha: 0.1), shape: BoxShape.circle),
                child: Center(child: Icon24(Ico.Wifi, size: 30, color: c.bad)),
              ),
              Padding(padding: const EdgeInsets.only(top: 12), child: Text(_problem!, textAlign: TextAlign.center, style: Txt.body.copyWith(color: c.text))),
            ])
          else
            // The same card while it starts as when the code is ready, so nothing jumps.
            Raised(
              face: Colors.white,
              edge: c.dark ? const Color(0xFF9A9AA4) : c.edge,
              radius: 36,
              raise: 7,
              padding: const EdgeInsets.all(22),
              child: SizedBox.square(
                dimension: 208,
                child: link != null
                    ? Qr(engine: hop.engine, size: 208, data: link, label: 'QR code to join this phone without Wi-Fi')
                    : const Center(child: SizedBox.square(dimension: 30, child: CircularProgressIndicator(strokeWidth: 3, color: violet))),
              ),
            ),
          const SizedBox(height: 18),
          if (link != null)
            Row(children: [
              Expanded(
                child: Pill('Stop', look: Look.soft, expand: true, onTap: () {
                  unawaited(hop.stopHotspot());
                  Navigator.pop(context);
                }),
              ),
              const SizedBox(width: 10),
              Expanded(child: Pill('Done', expand: true, autofocus: true, onTap: () => Navigator.pop(context))),
            ])
          else if (_problem != null && !_starting)
            Pill('Try again', icon: Ico.Retry, expand: true, autofocus: true, onTap: _start),
        ]),
      ),
    );
  }
}

/// A slim line under the top bar while sharing works without internet: this phone's hotspot, the one it joined, or
/// no internet at all. Says it once, with the one action that matters.
class LocalBar extends StatelessWidget {
  const LocalBar({super.key, required this.me});
  final Me me;

  @override
  Widget build(BuildContext context) {
    final hop = HopScope.of(context);
    return ValueListenableBuilder<String?>(
      valueListenable: hop.hotspot,
      builder: (context, hotspot, _) => ValueListenableBuilder<String?>(
        valueListenable: hop.joined,
        builder: (context, joined, _) {
          final (String text, String? action, VoidCallback? onTap) = hotspot != null
              ? ('Your hotspot is on', 'Show', () => openHotspotSheet(context))
              : joined != null
                  ? ('Joined the other phone, no internet needed', 'Leave', () => hop.leaveHotspot())
                  : me.status == MeStatus.online && me.localOnly
                      ? ('No internet. Devices on this Wi-Fi still work.', null, null)
                      : ('', null, null);
          return AnimatedSize(
            duration: context.still ? Duration.zero : const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
            alignment: Alignment.topCenter,
            child: text.isEmpty ? const SizedBox(width: double.infinity) : _Line(text: text, action: action, onTap: onTap),
          );
        },
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line({required this.text, this.action, this.onTap});
  final String text;
  final String? action;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 6),
      child: Container(
        constraints: const BoxConstraints(minHeight: 44),
        padding: EdgeInsets.fromLTRB(14, 4, action == null ? 14 : 4, 4),
        decoration: BoxDecoration(color: violet.withValues(alpha: c.dark ? 0.16 : 0.08), borderRadius: BorderRadius.circular(22)),
        child: Row(children: [
          Icon24(Ico.Wifi, size: 18, color: violet),
          const SizedBox(width: 10),
          Expanded(child: Text(text, maxLines: 2, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: c.text))),
          if (action != null)
            Press(
              onTap: onTap!,
              circle: false,
              label: action,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 40, minWidth: 48),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  child: Center(widthFactor: 1, child: Text(action!, style: withWeight(Txt.small, 700).copyWith(color: c.accent))),
                ),
              ),
            ),
        ]),
      ),
    );
  }
}
