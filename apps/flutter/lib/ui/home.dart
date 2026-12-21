// The phone app, the same as the Android app's ui/Home.kt: three screens (Home, Files, Settings) under a floating
// dark bar with Send in the middle and a QR scanner beside it. Home is the city of devices with this phone's QR card.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../app.dart';
import '../core/codes.dart';
import '../core/engine.dart';
import '../core/models.dart';
import '../core/safe.dart';
import '../platform/native.dart';
import '../platform/where.dart';
import 'city.dart';
import 'design.dart';
import 'files.dart';
import 'icons.dart';
import 'offline.dart';
import 'news.dart';
import 'settings.dart';
import 'sheets.dart';
import 'tv.dart';
import 'welcome.dart';

enum Screen { home, files, settings }

/// Room the floating bar takes at the bottom of every screen.
const barSpace = 100.0;

const _barFace = Color(0xFF232327);
const _haze = Color(0xFFBDBDC4);

class Main extends StatefulWidget {
  const Main({super.key});
  @override
  State<Main> createState() => _MainState();
}

class _MainState extends State<Main> {
  Screen _screen = Screen.home;
  Screen _from = Screen.home;

  /// Null: nobody has chosen yet, so a device that is alone is chosen.
  List<String>? _picks;
  StreamSubscription<void>? _changes;
  StreamSubscription<EngineEvent>? _news;
  String? _declined;
  Hop? _hop;

  Engine get engine => _hop!.engine;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_hop != null) return;
    final hop = _hop = HopScope.of(context);
    _changes = engine.changes.listen((_) => _watchDecline());
    _news = engine.events.listen((e) {
      final text = identityNews(e);
      if (text != null && mounted) toast(context, text, long: true);
    });
    hop.shared.addListener(_onShared);
    hop.linkProblem.addListener(_onLinkProblem);
    storageNotice.addListener(_onStorage);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _onLinkProblem();
      if (mounted) welcomeOnce(context, hop);
    });
  }

  void _onStorage() {
    final text = storageNotice.value;
    if (text != null && mounted) toast(context, text, long: true);
  }

  @override
  void dispose() {
    _changes?.cancel();
    _news?.cancel();
    _hop?.shared.removeListener(_onShared);
    _hop?.linkProblem.removeListener(_onLinkProblem);
    storageNotice.removeListener(_onStorage);
    super.dispose();
  }

  void _onShared() {
    if (_hop!.shared.value != null) _go(Screen.home);
  }

  void _onLinkProblem() {
    final hop = _hop!;
    final p = hop.linkProblem.value;
    if (p == null || !mounted) return;
    hop.linkProblem.value = null;
    if (p.contains('could not')) {
      toast(context, p, long: true);
    } else {
      unawaited(openConnectSheet(context, problem: p));
    }
  }

  void _watchDecline() {
    final d = engine.devices.values.where((d) => d.declined).firstOrNull;
    if (d == null || d.code == _declined || !mounted) return;
    _declined = d.code;
    toast(context, '${d.label} declined', long: true);
    engine.seenDecline(d.code);
  }

  void _go(Screen s) {
    if (s == _screen || !mounted) return;
    setState(() {
      _from = _screen;
      _screen = s;
    });
  }

  List<String> _codes() {
    final paired = engine.paired;
    final linked = paired.where((d) => d.linked).toList();
    final only = linked.length == 1 ? linked.first : (paired.length == 1 ? paired.first : null);
    return [
      for (final d in paired)
        if (!d.asked && (_picks?.contains(d.code) ?? d.code == only?.code)) d.code,
    ];
  }

  void _toggle(String code) {
    final codes = _codes();
    setState(() => _picks = codes.contains(code) ? (codes..remove(code)) : [...codes, code]);
  }

  /// The Send buttons: what another app shared goes out, otherwise ask who and what.
  Future<void> _send() async {
    final hop = _hop!;
    final codes = _codes();
    final shared = hop.shared.value;
    if (engine.paired.isEmpty) return openConnectSheet(context);
    if (shared == null || codes.isEmpty) {
      final sent = await openSendSheet(context, codes: codes, toggle: _toggle, held: shared != null ? () {} : null);
      if (sent && mounted) setState(() => _picks = null);
      return;
    }
    final to = await followMoved(context, engine, codes);
    if (!mounted) return;
    hop.sendShared(to);
    setState(() => _picks = null);
  }

  Future<void> _locate() async {
    if (engine.settings.location) {
      await engine.updateSettings((s) => s.location = false);
    } else if (!await turnOnDistances(engine) && mounted) {
      toast(context, "Allow your location in the app's settings to see distances", long: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: (c.dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark).copyWith(statusBarColor: Colors.transparent, systemNavigationBarColor: Colors.transparent),
      child: PopScope(
        canPop: _screen == Screen.home,
        onPopInvokedWithResult: (popped, _) {
          if (!popped) _go(Screen.home);
        },
        child: Material(
          color: c.page,
          child: EngineBuilder(builder: (context, engine) {
            final codes = _codes();
            return KeepPlace(
              engine: engine,
              on: engine.settings.location,
              onOff: () => toast(context, "Turn on Location in this phone's settings to see distances", long: true),
              child: Stack(children: [
                if (_hop!.kind == DeviceKind.tv)
                  Positioned.fill(
                    child: SafeArea(
                      child: Column(children: [
                        TvBar(screen: _screen, go: _go, engine: engine),
                        Expanded(child: _screens(engine, codes)),
                      ]),
                    ),
                  )
                else ...[
                  Positioned.fill(child: _screens(engine, codes)),
                  Align(
                    alignment: Alignment.bottomCenter,
                    child: _BottomBar(
                    screen: _screen,
                    moving: movingOf(engine),
                    go: _go,
                    onSend: _send,
                      onScan: () => scanAndJoin(context),
                    ),
                  ),
                ],
                Positioned.fill(child: ConnectNews(engine: engine)),
                Positioned.fill(child: Requests(engine: engine, locate: _locate)),
              ]),
            );
          }),
        ),
      ),
    );
  }

  Widget _screens(Engine engine, List<String> codes) {
    final hop = _hop!;
    final way = _screen.index > _from.index ? 1.0 : -1.0;
    void onStar(Star s) {
      if (s.nearby) {
        engine.addDevice(s.code);
        setState(() => _picks = [...codes, s.code]);
      } else {
        _toggle(s.code);
      }
    }

    final child = switch (_screen) {
      Screen.home when hop.kind == DeviceKind.tv => TvHome(
          engine: engine,
          codes: codes,
          onStar: onStar,
          onSend: _send,
          onCentre: () => engine.moving ? _go(Screen.files) : openConnectSheet(context),
        ),
      Screen.home => ValueListenableBuilder<Shared?>(
          valueListenable: hop.shared,
          builder: (context, shared, _) => _Home(
            engine: engine,
            shared: shared,
            codes: codes,
            onStar: onStar,
            onSend: _send,
            onCentre: () => engine.moving ? _go(Screen.files) : openConnectSheet(context),
            onQr: () => openConnectSheet(context),
            onLocate: _locate,
            onDropShared: hop.dropShared,
          ),
        ),
      Screen.files => const FilesScreen(),
      Screen.settings => const SettingsScreen(),
    };
    return AnimatedSwitcher(
      duration: context.still ? Duration.zero : const Duration(milliseconds: 320),
      reverseDuration: context.still ? Duration.zero : const Duration(milliseconds: 160),
      switchInCurve: Curves.easeOutCubic,
      switchOutCurve: Curves.easeIn,
      layoutBuilder: (current, previous) => Stack(fit: StackFit.expand, children: [...previous, ?current]),
      transitionBuilder: (child, a) {
        final incoming = child.key == ValueKey(_screen);
        // Slides a little towards where the button is, and settles softly.
        final from = incoming ? Offset(way / 7, 0) : Offset(-way / 9, 0);
        return FadeTransition(
          opacity: a,
          child: SlideTransition(position: Tween(begin: from, end: Offset.zero).animate(a), child: child),
        );
      },
      child: KeyedSubtree(key: ValueKey(_screen), child: child),
    );
  }
}

// ---------- Home ----------

class _Home extends StatelessWidget {
  const _Home({
    required this.engine,
    required this.shared,
    required this.codes,
    required this.onStar,
    required this.onSend,
    required this.onCentre,
    required this.onQr,
    required this.onLocate,
    required this.onDropShared,
  });
  final Engine engine;
  final Shared? shared;
  final List<String> codes;
  final ValueChanged<Star> onStar;
  final VoidCallback onSend, onCentre, onQr, onLocate, onDropShared;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final running = engine.transfers.values.where((t) => t.status == Status.active).toList();
    final active = running.firstOrNull;
    final paired = engine.paired;
    final chosen = paired.where((d) => codes.contains(d.code)).toList();
    final me = engine.me;
    final all = [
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
    final linked = all.where((s) => s.linked).length;
    final more = all.length - maxStars;
    // Asked to connect, and it has not answered yet.
    final asked = paired.where((d) => d.asked).firstOrNull;
    final total = running.fold<int>(0, (a, t) => a + t.total);

    final heading = chosen.length > 1
            ? '${chosen.length} devices selected'
            : chosen.isNotEmpty
                ? 'Ready to send to ${chosen.first.label}'
                : linked > 0
                    ? 'Who gets it?'
                    : asked != null
                        ? 'Waiting for ${asked.label}'
                        : all.any((s) => s.nearby)
                            ? 'Tap a device to connect'
                            : all.isNotEmpty
                                ? 'Waiting for your devices'
                                : 'Connect a device';
    String sub;
    if (me.error != null) {
      sub = me.error!;
    } else if (active != null) {
      sub = sharingLine(active, running.length);
    } else if (chosen.length > 1) {
      sub = chosen.map((d) => d.label).join(', ');
    } else if (chosen.length == 1 && chosen.first.linked && me.place != null) {
      sub = chosen.first.place != null ? me.place!.to(chosen.first.place!).text : 'It has not shared its location yet';
    } else if (chosen.isNotEmpty && all.where((s) => !s.nearby).length == 1) {
      sub = 'Photos, videos, files or a link';
    } else if (linked > 0) {
      sub = 'Tap one or more devices${more > 0 ? ', $more more under the + button' : (all.any((s) => s.nearby) ? '. Dashed ones are nearby: tap to connect.' : '')}';
    } else if (asked != null) {
      sub = 'Tap Accept on it, and you are connected';
    } else if (all.isEmpty) {
      sub = 'Scan its QR code, or let it scan this one';
    } else {
      sub = 'Open DropKiwi on the other device';
    }

    return SafeArea(
      child: Column(children: [
        Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 620),
            child: SizedBox(
              height: 60,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: LayoutBuilder(builder: (context, bar) => Row(children: [
                  // The wordmark gives way on a narrow phone with large text, so nothing runs off the side.
                  const Expanded(child: Align(alignment: Alignment.centerLeft, child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Logo()))),
                  const SizedBox(width: 10),
                  // Only worth saying when it is not so.
                  if (me.status != MeStatus.online)
                    Text(me.status == MeStatus.starting ? 'Connecting…' : 'Offline', style: Txt.small.copyWith(color: me.status == MeStatus.starting ? c.warn : c.bad))
                  else
                    // One icon: a pin while distances show, a crossed-out pin while they are hidden.
                    Raised(
                      face: engine.settings.location ? violet : c.surface,
                      edge: engine.settings.location ? violetEdge : c.edge,
                      rim: !engine.settings.location,
                      radius: 20,
                      raise: 3,
                      onTap: onLocate,
                      selected: engine.settings.location,
                      label: engine.settings.location ? 'Hide distances' : 'Show distances',
                      padding: const EdgeInsets.all(9),
                      child: AnimatedSwitcher(
                        duration: context.still ? Duration.zero : const Duration(milliseconds: 180),
                        transitionBuilder: (child, a) => FadeTransition(opacity: a, child: ScaleTransition(scale: Tween(begin: 0.6, end: 1.0).animate(a), child: child)),
                        child: engine.settings.location
                            ? const Icon24(Ico.Place, key: ValueKey('on'), size: 20, color: Colors.white)
                            : Icon24(Ico.PlaceOff, key: const ValueKey('off'), size: 20, color: c.muted),
                      ),
                    ),
                ])),
              ),
            ),
          ),
        ),
        LocalBar(me: me),
        Expanded(
          child: CityMap(
            stars: all.take(maxStars).toList(),
            chosen: codes,
            progress: running.isEmpty ? null : running.fold<int>(0, (a, t) => a + t.done) / (total < 1 ? 1 : total),
            onTap: onStar,
            onCentre: onCentre,
            centreIcon: deviceIcon(engine.platform),
          ),
        ),
        if (shared != null)
          _SharedCard(shared: shared!, onDrop: onDropShared)
        else
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 28),
            child: Column(children: [
              // While something moves, one quiet line says who shares what; the map and the Files icon show the rest.
              if (active == null || me.error != null) ...[
                Text(heading, textAlign: TextAlign.center, style: Txt.heading.copyWith(color: c.text)),
                const SizedBox(height: 2),
              ],
              Text.rich(
                (active != null && me.error == null) ? sharingSpan(context, active, running.length) : TextSpan(text: sub),
                semanticsLabel: sub,
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Txt.small.copyWith(color: c.muted),
              ),
            ]),
          ),
        // Once somebody is chosen, the way on is right below.
        AnimatedSize(
          duration: context.still ? Duration.zero : const Duration(milliseconds: 260),
          curve: Curves.easeOutCubic,
          child: AnimatedSwitcher(
            duration: context.still ? Duration.zero : const Duration(milliseconds: 220),
            transitionBuilder: (child, a) => FadeTransition(opacity: a, child: ScaleTransition(scale: Tween(begin: 0.8, end: 1.0).animate(a), child: child)),
            child: codes.isEmpty
                ? const SizedBox(width: double.infinity)
                : Padding(
                    key: const ValueKey('send'),
                    padding: const EdgeInsets.only(top: 12),
                    child: Pill(codes.length > 1 ? 'Send to ${codes.length} devices' : 'Send files', icon: Ico.Send, height: 46, onTap: onSend),
                  ),
          ),
        ),
        _ThisPhone(engine: engine, onQr: onQr),
        const SizedBox(height: barSpace),
      ]),
    );
  }
}

/// The kiwi and the name, with a violet drop for the dot of the first i, as on the website.
class Logo extends StatelessWidget {
  const Logo({super.key, this.size = 25});
  final double size;

  @override
  Widget build(BuildContext context) {
    final style = Txt.heading.copyWith(fontSize: size, height: 30 / 25, color: context.c.text);
    return Semantics(
      label: 'DropKiwi',
      child: ExcludeSemantics(
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Kiwi(width: 38 * size / 25),
          SizedBox(width: 9 * size / 25),
          CustomPaint(foregroundPainter: _DropPainter(style, size), child: Text('dropk\u0131wi', style: style)),
        ]),
      ),
    );
  }
}

class _DropPainter extends CustomPainter {
  _DropPainter(this.style, this.size);
  final TextStyle style;
  final double size;

  @override
  void paint(Canvas canvas, Size box) {
    final tp = TextPainter(text: TextSpan(text: 'dropk\u0131wi', style: style), textDirection: TextDirection.ltr)..layout();
    final boxes = tp.getBoxesForSelection(const TextSelection(baseOffset: 5, extentOffset: 6));
    tp.dispose();
    if (boxes.isEmpty) return;
    final i = boxes.first.toRect();
    final w = 5.2 * size / 25;
    final top = i.top + i.height * 0.08;
    final x = i.center.dx;
    final drop = Path()
      ..moveTo(x, top)
      ..cubicTo(x + w * 0.2, top + w * 0.3, x + w / 2, top + w * 0.6, x + w / 2, top + w * 0.85)
      ..arcTo(Rect.fromLTRB(x - w / 2, top + w * 0.35, x + w / 2, top + w * 1.35), 0, 3.14159265, false)
      ..cubicTo(x - w / 2, top + w * 0.6, x - w * 0.2, top + w * 0.3, x, top);
    canvas.drawPath(drop, Paint()..color = violet);
  }

  @override
  bool shouldRepaint(_DropPainter o) => o.style != style || o.size != size;
}

/// This phone's QR code and name on a raised card, always in reach of the other device's camera.
class _ThisPhone extends StatelessWidget {
  const _ThisPhone({required this.engine, required this.onQr});
  final Engine engine;
  final VoidCallback onQr;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 14, 18, 0),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 480),
        child: Raised(
          face: c.surface,
          edge: c.edge,
          radius: 32,
          raise: 6,
          label: 'Show it larger',
          onTap: onQr,
          padding: const EdgeInsets.all(12),
          // Share sits in the top corner, so the name and the code get the whole width beside the QR code.
          child: Stack(children: [
            Row(children: [
              Container(
                padding: const EdgeInsets.all(11),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
                child: Qr(engine: engine, size: 88),
              ),
              const SizedBox(width: 15),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Padding(
                    padding: const EdgeInsets.only(right: 40),
                    child: Text(engine.me.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(fontSize: 20, height: 26 / 20, color: c.text)),
                  ),
                  const SizedBox(height: 4),
                  CodeRow(engine: engine, size: 22, color: c.muted, center: false, share: false),
                ]),
              ),
            ]),
            if (inviteLink(engine.site, engine.me.code) != null)
              Positioned(
                top: 0,
                right: 0,
                child: RoundButton(Ico.Share, 'Share invite link', size: 40, tint: c.muted, onTap: () => shareInvite(context, engine)),
              ),
          ]),
        ),
      ),
    );
  }
}

class _SharedCard extends StatelessWidget {
  const _SharedCard({required this.shared, required this.onDrop});
  final Shared shared;
  final VoidCallback onDrop;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 18),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 480),
        child: Raised(
          face: c.surface,
          edge: c.edge,
          radius: 32,
          padding: const EdgeInsets.fromLTRB(20, 11, 11, 11),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Choose who gets it', style: Txt.item.copyWith(color: c.text)),
                Text(sharedLine(shared), maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: c.muted)),
              ]),
            ),
            RoundButton(Ico.Close, "Don't send", tint: c.muted, onTap: onDrop),
          ]),
        ),
      ),
    );
  }
}

// ---------- the floating bar ----------

class _BottomBar extends StatefulWidget {
  const _BottomBar({required this.screen, required this.moving, required this.go, required this.onSend, required this.onScan});
  final Screen screen;
  final Moving moving;
  final ValueChanged<Screen> go;
  final VoidCallback onSend, onScan;
  @override
  State<_BottomBar> createState() => _BottomBarState();
}

class _BottomBarState extends State<_BottomBar> with SingleTickerProviderStateMixin {
  late final _slide = AnimationController.unbounded(vsync: this, value: _at(widget.screen));

  // The white circle slides to the chosen screen; Send sits between Files and Settings.
  static double _at(Screen s) => s == Screen.settings ? 176 : 58.0 * s.index;

  @override
  void didUpdateWidget(_BottomBar old) {
    super.didUpdateWidget(old);
    if (old.screen == widget.screen) return;
    if (context.still) {
      _slide.value = _at(widget.screen);
    } else {
      springTo(_slide, _at(widget.screen), 0.68, 380);
    }
  }

  @override
  void dispose() {
    _slide.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.only(bottom: 16),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Container(
            height: 66,
            padding: const EdgeInsets.symmetric(horizontal: 7),
            decoration: const ShapeDecoration(color: _barFace, shape: StadiumBorder()),
            child: AnimatedBuilder(
              animation: _slide,
              builder: (context, child) => CustomPaint(painter: _CirclePainter(_slide.value), child: child),
              child: FocusTraversalGroup(
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  _BarItem('Home', Ico.House, widget.screen == Screen.home, () => widget.go(Screen.home)),
                  const SizedBox(width: 6),
                  Stack(clipBehavior: Clip.none, children: [
                    _BarItem(
                      widget.moving.progress == null ? 'Files' : 'Files, ${(widget.moving.progress! * 100).floor()}% sent',
                      Ico.Folder,
                      widget.screen == Screen.files,
                      () => widget.go(Screen.files),
                      draw: (ink) => FilesGlyph(moving: widget.moving, size: 22, color: ink),
                    ),
                    if (widget.moving.progress case final p?)
                      Positioned(top: -1, right: -9, child: IgnorePointer(child: ProgressBadge(p))),
                  ]),
                  const SizedBox(width: 6),
                  Press(
                    onTap: widget.onSend,
                    label: 'Send',
                    child: Container(
                      width: 54,
                      height: 54,
                      decoration: const BoxDecoration(color: violet, shape: BoxShape.circle),
                      alignment: Alignment.center,
                      child: Transform.translate(offset: const Offset(1, -1), child: const Icon24(Ico.Send, size: 24, color: Colors.white)),
                    ),
                  ),
                  const SizedBox(width: 6),
                  _BarItem('Settings', Ico.Cog, widget.screen == Screen.settings, () => widget.go(Screen.settings)),
                ]),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Press(
            onTap: widget.onScan,
            label: 'Scan a QR code',
            child: Container(
              width: 66,
              height: 66,
              decoration: const BoxDecoration(color: _barFace, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: const Icon24(Ico.ScanQr, size: 27, color: Colors.white),
            ),
          ),
        ]),
      ),
    );
  }
}

class _CirclePainter extends CustomPainter {
  _CirclePainter(this.x);
  final double x;
  @override
  void paint(Canvas canvas, Size size) => canvas.drawCircle(Offset(x + 26, size.height / 2), 26, Paint()..color = Colors.white);
  @override
  bool shouldRepaint(_CirclePainter o) => o.x != x;
}

class _BarItem extends StatelessWidget {
  const _BarItem(this.text, this.icon, this.selected, this.onTap, {this.draw});
  final String text;
  final Glyph icon;
  final bool selected;
  final VoidCallback onTap;
  /// Draws the icon itself in the given colour, in place of [icon].
  final Widget Function(Color ink)? draw;

  @override
  Widget build(BuildContext context) => Press(
        onTap: onTap,
        label: text,
        selected: selected,
        child: SizedBox.square(
          dimension: 52,
          child: Center(
            child: TweenAnimationBuilder<Color?>(
              tween: ColorTween(end: selected ? violet : _haze),
              duration: const Duration(milliseconds: 200),
              builder: (context, ink, _) => draw?.call(ink ?? _haze) ?? Icon24(icon, size: 22, color: ink ?? _haze),
            ),
          ),
        ),
      );
}

// ---------- asking ----------

/// Devices and files waiting for a yes or no, one at a time, as a sheet over the screen.
class Requests extends StatefulWidget {
  const Requests({super.key, required this.engine, required this.locate});
  final Engine engine;
  final Future<void> Function() locate;
  @override
  State<Requests> createState() => _RequestsState();
}

class _RequestsState extends State<Requests> {
  final _later = <String>{};
  late bool _placeNo = widget.engine.store.get('place-no') == 'true';

  @override
  Widget build(BuildContext context) {
    final engine = widget.engine;
    final t = engine.requests.where((t) => !_later.contains(t.id)).lastOrNull;
    final d = engine.asking.where((d) => !_later.contains(d.code)).firstOrNull;
    _Ask? ask;
    if (t != null) {
      final known = engine.devices[t.peer]?.paired == true;
      ask = _Ask(
        key: ValueKey('t${t.id}'),
        icon: t.text != null ? Ico.Text : Ico.Down,
        title: '${t.peerName} wants to send you ${t.text != null ? 'a text' : t.title}',
        text: t.text != null ? 'It is shown once you accept.' : '${formatBytes(t.total)}, saved in Downloads in the DropKiwi folder.',
        no: 'Decline',
        yes: 'Accept',
        onNo: () => engine.respond(t.id, false),
        onYes: () => engine.respond(t.id, true),
        close: () => setState(() => _later.add(t.id)),
        extra: known ? null : ('Accept and save this device', () => engine.respond(t.id, true, pair: true)),
      );
    } else if (d != null) {
      ask = _Ask(
        key: ValueKey('d${d.code}'),
        icon: deviceIcon(d.platform),
        title: '${d.label} wants to connect',
        text: '${d.platform}. Accept it only if it is yours or someone you know: its files then arrive without asking.',
        no: 'Decline',
        yes: 'Accept',
        onNo: () => engine.removeDevice(d.code),
        onYes: () => engine.addDevice(d.code),
        close: () => setState(() => _later.add(d.code)),
      );
    } else {
      // A connected device shows how far away it is: offer to do the same, once. Both have to, or neither sees it.
      final p = engine.wantsPlace;
      void never() {
        unawaited(engine.store.set('place-no', 'true'));
        setState(() => _placeNo = true);
      }

      if (p != null && !_placeNo) {
        ask = _Ask(
          key: ValueKey('p${p.code}'),
          icon: Ico.Place,
          title: '${p.label} wants to see how far away you are',
          text: 'Your connected devices then see your distance, and you see theirs. It never goes to a server.',
          no: 'Not now',
          yes: 'Share',
          onNo: never,
          onYes: () {
            never();
            unawaited(widget.locate());
          },
          close: never,
        );
      }
    }
    return _Panel(ask: ask);
  }
}

/// A sheet that belongs to the screen rather than a route: it shows while there is something to ask.
class _Panel extends StatelessWidget {
  const _Panel({required this.ask});
  final _Ask? ask;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final ask = this.ask;
    final still = context.still;
    return Stack(children: [
      IgnorePointer(
        ignoring: ask == null,
        child: AnimatedOpacity(
          opacity: ask == null ? 0 : 1,
          duration: still ? Duration.zero : const Duration(milliseconds: 200),
          child: GestureDetector(onTap: ask?.close, child: Container(color: Colors.black.withValues(alpha: 0.32))),
        ),
      ),
      Align(
        alignment: Alignment.bottomCenter,
        child: AnimatedSwitcher(
          duration: still ? Duration.zero : const Duration(milliseconds: 300),
          reverseDuration: still ? Duration.zero : const Duration(milliseconds: 180),
          switchInCurve: Curves.easeOutCubic,
          switchOutCurve: Curves.easeInCubic,
          transitionBuilder: (child, a) => SlideTransition(position: Tween(begin: const Offset(0, 1), end: Offset.zero).animate(a), child: child),
          child: ask == null
              ? const SizedBox.shrink()
              : Container(
                  key: ask.key,
                  width: double.infinity,
                  constraints: const BoxConstraints(maxWidth: 640),
                  decoration: BoxDecoration(color: c.page, borderRadius: const BorderRadius.vertical(top: Radius.circular(36))),
                  child: SafeArea(
                    top: false,
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(20, 10, 20, 24),
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        Container(width: 36, height: 4, margin: const EdgeInsets.only(bottom: 18), decoration: BoxDecoration(color: c.edge, borderRadius: BorderRadius.circular(2))),
                        ask,
                      ]),
                    ),
                  ),
                ),
        ),
      ),
    ]);
  }
}

class _Ask extends StatelessWidget {
  const _Ask({
    super.key,
    required this.icon,
    required this.title,
    required this.text,
    required this.no,
    required this.yes,
    required this.onNo,
    required this.onYes,
    required this.close,
    this.extra,
  });
  final Glyph icon;
  final String title, text, no, yes;
  final VoidCallback onNo, onYes, close;
  final (String, VoidCallback)? extra;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Semantics(
      scopesRoute: true,
      namesRoute: true,
      explicitChildNodes: true,
      label: title,
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Icon24(icon, size: 40, color: c.text),
        const SizedBox(height: 16),
        Text(title, textAlign: TextAlign.center, style: Txt.heading.copyWith(color: c.text)),
        Padding(padding: const EdgeInsets.only(top: 6, bottom: 22), child: Text(text, textAlign: TextAlign.center, style: Txt.body.copyWith(color: c.muted))),
        Row(children: [
          Expanded(child: Pill(no, look: Look.soft, expand: true, onTap: onNo)),
          const SizedBox(width: 12),
          Expanded(child: Pill(yes, expand: true, autofocus: true, onTap: onYes)),
        ]),
        if (extra != null) Padding(padding: const EdgeInsets.only(top: 6), child: LinkText(extra!.$1, onTap: extra!.$2)),
      ]),
    );
  }
}

/// One quiet line about what is moving: "MacBook Air is sharing Holiday in Lisbon, 2m 10s left".
String sharingLine(Transfer t, [int running = 1]) {
  final eta = formatEta(t.total - t.done, t.speed);
  final what = t.incoming ? '${t.peerName} is sharing ${t.title}' : 'Sharing ${t.title} with ${t.peerName}';
  return what + (running > 1 ? ' and ${running - 1} more' : '') + (eta.isEmpty ? '' : ', $eta');
}

/// The same line with the parts that matter standing out: who, what, and the time left.
TextSpan sharingSpan(BuildContext context, Transfer t, [int running = 1]) {
  final c = context.c;
  final eta = formatEta(t.total - t.done, t.speed);
  final who = TextSpan(text: t.peerName, style: TextStyle(color: c.text, fontWeight: FontWeight.w700));
  final what = TextSpan(text: t.title, style: TextStyle(color: c.text, fontWeight: FontWeight.w600));
  return TextSpan(children: [
    if (t.incoming) ...[who, const TextSpan(text: ' is sharing '), what] else ...[const TextSpan(text: 'Sharing '), what, const TextSpan(text: ' with '), who],
    if (running > 1) TextSpan(text: ' and ${running - 1} more'),
    if (eta.isNotEmpty) ...[const TextSpan(text: ', '), TextSpan(text: eta, style: TextStyle(color: c.accent, fontWeight: FontWeight.w700, fontFeatures: const [FontFeature.tabularFigures()]))],
  ]);
}

/// How far everything that is moving has got ([progress] is null when nothing moves), and whether the last one
/// that finished went through.
typedef Moving = ({double? progress, bool ok});

Moving movingOf(Engine engine) {
  final running = engine.transfers.values.where((t) => t.status == Status.active).toList();
  final total = running.fold<int>(0, (a, t) => a + t.total);
  final done = running.fold<int>(0, (a, t) => a + t.done);
  return (
    progress: running.isEmpty ? null : (total < 1 ? 0.0 : (done / total).clamp(0.0, 1.0)),
    ok: engine.history.firstOrNull?.status == Status.done,
  );
}

/// The Files icon: a folder, and when what was moving has all gone through, a tick that draws itself for a moment
/// before the folder comes back.
class FilesGlyph extends StatefulWidget {
  const FilesGlyph({super.key, required this.moving, required this.color, this.size = 22, this.tick});
  final Moving moving;
  final Color color;
  final Color? tick;
  final double size;
  @override
  State<FilesGlyph> createState() => _FilesGlyphState();
}

class _FilesGlyphState extends State<FilesGlyph> {
  bool _done = false;
  Timer? _back;

  @override
  void didUpdateWidget(FilesGlyph old) {
    super.didUpdateWidget(old);
    if (old.moving.progress != null && widget.moving.progress == null && widget.moving.ok) {
      _back?.cancel();
      setState(() => _done = true);
      _back = Timer(const Duration(milliseconds: 1800), () {
        if (mounted) setState(() => _done = false);
      });
    } else if (widget.moving.progress != null && _done) {
      _back?.cancel();
      setState(() => _done = false);
    }
  }

  @override
  void dispose() {
    _back?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final still = context.still;
    return SizedBox.square(
      dimension: widget.size,
      child: AnimatedSwitcher(
        duration: still ? Duration.zero : const Duration(milliseconds: 200),
        transitionBuilder: (child, a) => FadeTransition(opacity: a, child: ScaleTransition(scale: Tween(begin: 0.7, end: 1.0).animate(a), child: child)),
        child: _done
            ? FilesTick(key: const ValueKey('tick'), size: widget.size, color: widget.tick ?? context.c.ok)
            : Icon24(Ico.Folder, key: const ValueKey('folder'), size: widget.size, color: widget.color),
      ),
    );
  }
}

class _TickPainter extends CustomPainter {
  _TickPainter(this.t, this.color);
  final double t;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final path = Path()
      ..moveTo(4 * k, 12.5 * k)
      ..lineTo(9 * k, 17.5 * k)
      ..lineTo(20 * k, 6.5 * k);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.6 * k
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    for (final m in path.computeMetrics()) {
      canvas.drawPath(m.extractPath(0, m.length * t), paint);
    }
  }

  @override
  bool shouldRepaint(_TickPainter o) => o.t != t || o.color != color;
}

/// "42%" in a small violet pill, on the Files icon while something moves.
class ProgressBadge extends StatelessWidget {
  const ProgressBadge(this.progress, {super.key});
  final double progress;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
        constraints: const BoxConstraints(minWidth: 26),
        decoration: const ShapeDecoration(color: violet, shape: StadiumBorder(side: BorderSide(color: _barFace, width: 2))),
        child: Text(
          '${(progress * 100).floor()}%',
          textAlign: TextAlign.center,
          textScaler: TextScaler.noScaling,
          style: const TextStyle(fontSize: 10, height: 1.3, fontWeight: FontWeight.w700, color: Colors.white, fontFeatures: [FontFeature.tabularFigures()]),
        ),
      );
}

/// A tick that draws itself once.
class FilesTick extends StatelessWidget {
  const FilesTick({super.key, required this.size, required this.color});
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
        tween: Tween(begin: context.still ? 1 : 0, end: 1),
        duration: const Duration(milliseconds: 460),
        curve: Curves.easeOutCubic,
        builder: (context, t, _) => CustomPaint(size: Size.square(size), painter: _TickPainter(t, color)),
      );
}
