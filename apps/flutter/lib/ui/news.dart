// What happens between this device and other devices, shown the same way as on the website (src/ui/Connection.tsx)
// and in the Android app (ui/Connect.kt). The first time a device connects: the stage. Reconnects, drops, and files
// sent or received: the dark island.
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../core/engine.dart';
import '../platform/chime.dart';
import 'design.dart';
import 'icons.dart';
import 'thread.dart';

enum _Kind {
  first('Connected'),
  on('Connected'),
  off('Disconnected'),
  sent('Sent'),
  received('Received');

  const _Kind(this.text);
  final String text;
}

class _News {
  _News(this.key, this.kind, this.name, this.platform, [this.detail]);
  final int key;
  final _Kind kind;
  final String name, platform;
  final String? detail;
}

/// A drop shorter than this is a network hiccup: the device coming back is not news.
const _hiccup = 20000;

/// How long a device must be gone before the drop is shown.
const _gone = 4000;

class _Seen {
  bool linked = false, shown = false, met = false;
  int lostAt = 0;
}

/// What the app has already shown, for as long as it runs: turning the phone must not replay it.
final _watch = <String, _Seen>{};
var _next = 0;

class ConnectNews extends StatefulWidget {
  const ConnectNews({super.key, required this.engine});
  final Engine engine;

  @override
  State<ConnectNews> createState() => _ConnectNewsState();
}

class _ConnectNewsState extends State<ConnectNews> {
  final _queue = <_News>[];
  StreamSubscription<void>? _changes;
  StreamSubscription<EngineEvent>? _events;
  Timer? _tick;

  Engine get e => widget.engine;

  @override
  void initState() {
    super.initState();
    _changes = e.changes.listen((_) => _look());
    _events = e.events.listen((ev) {
      final t = ev.transfer;
      if (t == null || (ev.type != 'sent' && ev.type != 'received')) return;
      final d = e.devices[t.peer];
      _add(ev.type == 'sent' ? _Kind.sent : _Kind.received, d?.label ?? t.peerName, d?.platform ?? '', t.title);
    });
    _tick = Timer.periodic(const Duration(milliseconds: 500), (_) {
      final now = DateTime.now().millisecondsSinceEpoch;
      for (final d in e.paired) {
        final w = _watch[d.code];
        if (w == null) continue;
        if (w.shown && !w.linked && w.lostAt > 0 && now - w.lostAt > _gone) {
          w.shown = false;
          _add(_Kind.off, d.label, d.platform);
        }
      }
    });
    _look();
  }

  void _look() {
    final now = DateTime.now().millisecondsSinceEpoch;
    for (final d in e.devices.values) {
      final w = _watch.putIfAbsent(d.code, _Seen.new);
      if (d.linked && !w.linked) {
        if (!w.shown || now - w.lostAt > _hiccup) _add(w.met ? _Kind.on : _Kind.first, d.label, d.platform);
        w.shown = true;
        w.met = true;
        w.lostAt = 0;
      } else if (!d.linked && w.linked) {
        w.lostAt = now;
      }
      w.linked = d.linked;
    }
    _watch.removeWhere((k, _) => !e.devices.containsKey(k));
  }

  void _add(_Kind kind, String name, String platform, [String? detail]) {
    if (!mounted) return;
    setState(() {
      _queue.add(_News(_next++, kind, name, platform, detail));
      while (_queue.length > 3) {
        _queue.removeAt(1);
      }
    });
    if ((kind == _Kind.on || kind == _Kind.first) && e.settings.sounds) Chime.connected.play();
  }

  void _done(_News n) {
    if (mounted) setState(() => _queue.remove(n));
  }

  @override
  void dispose() {
    _changes?.cancel();
    _events?.cancel();
    _tick?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final news = _queue.firstOrNull;
    if (news == null) return const SizedBox.shrink();
    if (news.kind == _Kind.first) return _Stage(key: ValueKey(news.key), news: news, mine: deviceIcon(e.platform), done: () => _done(news));
    return Align(
      alignment: Alignment.topCenter,
      child: Padding(
        padding: EdgeInsets.only(top: MediaQuery.paddingOf(context).top + 8, left: 12, right: 12),
        // On a watch it shrinks to fit.
        child: FittedBox(fit: BoxFit.scaleDown, child: _Island(key: ValueKey(news.key), news: news, mine: deviceIcon(e.platform), done: () => _done(news))),
      ),
    );
  }
}

/// One clock for a scene, in seconds. With animations turned off it shows the result, still.
mixin _Clock<T extends StatefulWidget> on State<T>, SingleTickerProviderStateMixin<T> {
  late final AnimationController clock;
  Timer? _hold, _feel;

  void startClock(double length, double mark, bool reject, VoidCallback done) {
    clock = AnimationController(vsync: this, lowerBound: 0, upperBound: length, duration: Duration(milliseconds: (length * 1000).toInt()));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final still = context.still;
      _feel = Timer(Duration(milliseconds: still ? 0 : (mark * 1000).toInt()), () => reject ? HapticFeedback.heavyImpact() : HapticFeedback.mediumImpact());
      if (still) {
        clock.value = length - 0.5;
        _hold = Timer(const Duration(milliseconds: 1800), done);
      } else {
        clock.forward().whenComplete(() {
          if (mounted) done();
        });
      }
    });
  }

  @override
  void dispose() {
    _hold?.cancel();
    _feel?.cancel();
    clock.dispose();
    super.dispose();
  }
}

/// Full screen: the plain page colour, then violet that spreads from the check. Touches go through to the app.
class _Stage extends StatefulWidget {
  const _Stage({super.key, required this.news, required this.mine, required this.done});
  final Glyph mine;
  final _News news;
  final VoidCallback done;
  @override
  State<_Stage> createState() => _StageState();
}

class _StageState extends State<_Stage> with SingleTickerProviderStateMixin, _Clock {
  @override
  void initState() {
    super.initState();
    startClock(Times.end, Times.check, false, widget.done);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return IgnorePointer(
      child: Semantics(
        liveRegion: true,
        label: '${widget.news.kind.text} ${widget.news.name}',
        child: ExcludeSemantics(
          child: AnimatedBuilder(
            animation: clock,
            builder: (context, _) {
              final t = clock.value;
              final out = ((t - Times.out) / 0.45).clamp(0.0, 1.0);
              final p = ((t - Times.check) / 0.75).clamp(0.0, 1.0);
              final textP = ((t - Times.text) / 0.8).clamp(0.0, 1.0);
              final textOut = 1 - math.pow(1 - textP, 4).toDouble();
              return Opacity(
                opacity: ((t / 0.4).clamp(0.0, 1.0) * (1 - out)),
                child: Transform.scale(
                  scale: 1 + 0.03 * out,
                  child: CustomPaint(
                    painter: _WashPainter(c.page, p),
                    child: SizedBox.expand(
                      child: Stack(alignment: Alignment.center, children: [
                        Transform.translate(
                          offset: const Offset(0, -50),
                          child: FittedBox(fit: BoxFit.scaleDown, child: ThreadScene(time: clock, look: Scene.stage, other: deviceIcon(widget.news.platform), mine: widget.mine, wash: true, accent: c.accent)),
                        ),
                        Transform.translate(
                          offset: Offset(0, 96 + (1 - textOut) * 24),
                          child: Opacity(
                            opacity: textOut,
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 28),
                              child: Column(mainAxisSize: MainAxisSize.min, children: [
                                Text(widget.news.kind.text, style: Txt.title.copyWith(fontSize: 34, height: 40 / 34, color: Colors.white)),
                                const SizedBox(height: 4),
                                Text(widget.news.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(fontSize: 18, height: 24 / 18, color: Colors.white.withValues(alpha: 0.85))),
                              ]),
                            ),
                          ),
                        ),
                      ]),
                    ),
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class _WashPainter extends CustomPainter {
  _WashPainter(this.page, this.p);
  final Color page;
  final double p;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = page);
    if (p > 0) {
      final r = math.sqrt(size.width * size.width + size.height * size.height) * 0.62 * (1 - math.pow(1 - p, 3));
      canvas.drawCircle(size.center(const Offset(0, -50)), r, Paint()..color = violet);
    }
  }

  @override
  bool shouldRepaint(_WashPainter o) => o.p != p || o.page != page;
}

class _Island extends StatefulWidget {
  const _Island({super.key, required this.news, required this.mine, required this.done});
  final Glyph mine;
  final _News news;
  final VoidCallback done;
  @override
  State<_Island> createState() => _IslandState();
}

class _IslandState extends State<_Island> with SingleTickerProviderStateMixin, _Clock {
  bool get _off => widget.news.kind == _Kind.off;
  double get _length => _off ? 2.7 : 3.6;

  @override
  void initState() {
    super.initState();
    startClock(_length, _off ? 0.75 : Times.check, _off, widget.done);
  }

  @override
  Widget build(BuildContext context) {
    final n = widget.news;
    final file = n.kind == _Kind.sent || n.kind == _Kind.received;
    return IgnorePointer(
      child: Semantics(
        liveRegion: true,
        label: '${n.name}, ${n.detail != null ? '${n.kind.text} ${n.detail}' : n.kind.text}',
        child: ExcludeSemantics(
          child: AnimatedBuilder(
            animation: clock,
            builder: (context, child) {
              final t = clock.value;
              final open = math.max(0.0, 1 - settle(t, 7, 8));
              final out = math.pow(((t - _length + 0.4) / 0.4).clamp(0.0, 1.0), 2).toDouble();
              final s = (0.5 + 0.5 * open) * (1 - 0.3 * out);
              return Opacity(
                opacity: ((t / 0.2).clamp(0.0, 1.0) * (1 - out)),
                child: Transform.translate(
                  offset: Offset(0, (open - 1) * 40 - 36 * out),
                  child: Transform.scale(scale: s, alignment: Alignment.topCenter, child: child),
                ),
              );
            },
            child: Container(
              padding: const EdgeInsets.fromLTRB(12, 11, 22, 11),
              decoration: BoxDecoration(color: ink, borderRadius: BorderRadius.circular(99), border: Border.all(color: Colors.white.withValues(alpha: 0.14))),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                ThreadScene(time: clock, look: Scene.island, other: deviceIcon(n.platform), mine: widget.mine, file: file, back: n.kind == _Kind.received, broken: _off),
                const SizedBox(width: 13),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 138),
                  child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(n.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(fontSize: 15, height: 20 / 15, color: Colors.white)),
                    Text(n.detail != null ? '${n.kind.text} ${n.detail}' : n.kind.text,
                        maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: _off ? const Color(0xFFBDBDC4) : mint)),
                  ]),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
