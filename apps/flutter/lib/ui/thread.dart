// DropKiwi's one animation, with the same numbers as on the website (src/ui/Thread.tsx) and in the Android app
// (ui/Thread.kt): a thread leaves a device, loops and tangles through the air, reaches the other one and is pulled
// tight like soft elastic, drawing the two together; then a check settles on it, the devices hop and bits of paper fly.
// An arrow leads the thread when devices connect, a sheet of paper for a file. When a device drops, it snaps.
import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'design.dart';
import 'icons.dart';

abstract final class Times {
  static const draw = 0.35;
  static const drawFor = 1.05;
  static const pull = 1.4;
  static const check = 1.78;
  static const text = 2.0;
  static const out = 3.5;
  static const end = 3.95;
}

class Scene {
  const Scene(this.dev, this.from, this.to, this.loop, this.line, this.mark, this.bits);
  final double dev, from, to, loop, line, mark, bits;
  static const stage = Scene(84, 122, 92, 104, 7, 54, 230);
  static const island = Scene(42, 54, 54, 17, 3.5, 26, 0);
}

/// From 1 to 0 like a soft spring: starts gently, swings a little past 0 and settles.
double settle(double t, [double speed = 5, double swing = 8]) => t <= 0 ? 1 : math.exp(-speed * t) * (math.cos(swing * t) + speed / swing * math.sin(swing * t));
double _glide(double p) => p < 0.5 ? 4 * p * p * p : 1 - math.pow(-2 * p + 2, 3) / 2;

/// A point of the thread, [s] from 0 (first device) to 1. [tangle] 1 = two loops, 0 = a straight line.
Offset _point(double s, double tangle, double gap, double loop) {
  final a = 4 * math.pi * s;
  return Offset(-gap + 2 * gap * s + tangle * 0.36 * gap * math.sin(a), -tangle * loop * (1 - math.cos(a)) * (s < 0.5 ? 1 : -0.82) / 2);
}

class _Bit {
  const _Bit(this.turn, this.far, this.size, this.color);
  final double turn, far, size;
  final Color color;
}

final _bits = List.generate(18, (i) => _Bit(i / 18 + ((i * 7) % 5) * 0.011, 0.5 + ((i * 11) % 10) / 20, 0.7 + ((i * 5) % 4) * 0.2, const [Colors.white, Color(0xFFB9A9FF), Color(0xFFFFD166)][i % 3]));

/// A device as a solid raised disc.
void puck(Canvas canvas, Offset center, double r, Color face, Color edge, Color rim, [double alpha = 1]) {
  final w = math.max(r * 0.07, 1.5);
  canvas.drawCircle(center + Offset(0, r * 0.2), r, Paint()..color = edge.withValues(alpha: alpha));
  canvas.drawCircle(center, r, Paint()..color = rim.withValues(alpha: alpha));
  canvas.drawCircle(center, r - w, Paint()..color = face.withValues(alpha: alpha));
}

/// The two devices, the thread between them and the check. [time] in seconds. [back]: the other device sends.
/// [broken]: the connection was lost. [wash]: on the violet stage.
class ThreadScene extends StatelessWidget {
  const ThreadScene({super.key, required this.time, required this.look, required this.other, this.mine = Ico.Smartphone, this.file = false, this.back = false, this.broken = false, this.wash = false, this.accent = violet});
  final Animation<double> time;
  final Scene look;
  final Glyph other;

  /// This device: a phone, or a TV or watch.
  final Glyph mine;
  final bool file, back, broken, wash;
  final Color accent;

  @override
  Widget build(BuildContext context) => SizedBox(
        width: look.from * 2 + look.dev,
        height: look.dev,
        child: CustomPaint(painter: _ThreadPainter(time, look, other, mine, file, back, broken, wash, accent)),
      );
}

class _ThreadPainter extends CustomPainter {
  _ThreadPainter(this.time, this.look, this.other, this.self, this.file, this.back, this.broken, this.wash, this.accent) : super(repaint: time);
  final Animation<double> time;
  final Scene look;
  final Glyph other, self;
  final bool file, back, broken, wash;
  final Color accent;

  double _gap(double t) => broken ? look.to : look.to + (look.from - look.to) * settle(t - Times.pull, 5.5, 7);

  @override
  void paint(Canvas canvas, Size size) {
    final t = time.value;
    final center = size.center(Offset.zero);
    final base = broken ? const Color(0xFF77777F) : (wash ? accent : const Color(0xFFA594FF));
    // White once the violet is behind it.
    final inkColor = wash && t - Times.check > 0.07 ? Colors.white : base;
    final g = _gap(t);
    final loop = look.loop;
    final dir = back ? -1.0 : 1.0;
    final path = Path();
    Offset? tip;
    var angle = 0.0;
    var tipSize = 0.0;
    if (broken) {
      final cut = t < 0.5 ? 0.0 : 1 - math.exp(-6 * (t - 0.5));
      for (final side in const [-1.0, 1.0]) {
        for (var i = 0; i <= 15; i++) {
          final u = i / 15;
          final x = center.dx + side * g * (1 - u * (1 - cut * 0.62));
          final y = center.dy + cut * loop * 0.7 * u * u;
          i == 0 ? path.moveTo(x, y) : path.lineTo(x, y);
        }
      }
    } else {
      final reach = _glide(((t - Times.draw) / Times.drawFor).clamp(0.0, 1.0)).toDouble();
      final tangle = settle(t - Times.pull);
      final n = math.max(2, (96 * reach).ceil());
      for (var i = 0; i <= n; i++) {
        final p = _point(i / n * reach, tangle, g, loop);
        i == 0 ? path.moveTo(center.dx + p.dx * dir, center.dy + p.dy) : path.lineTo(center.dx + p.dx * dir, center.dy + p.dy);
      }
      final p = _point(reach, tangle, g, loop);
      final q = _point(math.max(0, reach - 0.012), tangle, g, loop);
      tip = Offset(center.dx + p.dx * dir, center.dy + p.dy);
      angle = math.atan2(p.dy - q.dy, (p.dx - q.dx) * dir);
      tipSize = (reach * 9).clamp(0.0, 1.0) * ((1 - reach) * 12).clamp(0.0, 1.0) * look.dev / 84;
      if (file) angle = math.sin(reach * 12) * 14 * math.pi / 180;
    }
    canvas.drawPath(
        path,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = look.line
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round
          ..color = inkColor);
    // The check sends out one soft ring.
    final bloom = broken ? 0.0 : ((t - Times.check) / 1.1).clamp(0.0, 1.0);
    if (bloom > 0 && bloom < 1) {
      final out = 1 - math.pow(1 - bloom, 3);
      canvas.drawCircle(center, look.dev * 0.75 * (0.5 + 1.5 * out), Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..color = inkColor.withValues(alpha: 0.7 * (1 - bloom)));
    }
    final since = t - Times.check;
    if (look.bits > 0 && !broken && since > 0 && since < 1.25) {
      final p = since / 1.25;
      final fall = look.bits * 0.35 * p * p;
      for (final b in _bits) {
        final r = look.dev * 0.3 + look.bits * b.far * (1 - math.pow(1 - p, 3));
        final a = b.turn * 2 * math.pi;
        final s = math.min(1.0, since * 12) * (1 - math.pow(p, 3)) * b.size * look.dev / 84;
        canvas.save();
        canvas.translate(center.dx + math.cos(a) * r, center.dy + math.sin(a) * r * 0.85 + fall);
        canvas.rotate((b.turn * 720 + p * 260) * math.pi / 180);
        canvas.scale(s, s);
        canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-8, -5, 16, 10), const Radius.circular(4)), Paint()..color = b.color);
        canvas.restore();
      }
    }
    if (tip != null && tipSize > 0.01) {
      canvas.save();
      canvas.translate(tip.dx, tip.dy);
      canvas.rotate(angle);
      canvas.scale(tipSize, tipSize);
      if (file) {
        _paper(canvas);
      } else {
        canvas.drawPath(
            Path()
              ..moveTo(-13, -13)
              ..lineTo(6, 0)
              ..lineTo(-13, 13),
            Paint()
              ..style = PaintingStyle.stroke
              ..strokeWidth = 8
              ..strokeCap = StrokeCap.round
              ..strokeJoin = StrokeJoin.round
              ..color = inkColor);
      }
      canvas.restore();
    }

    // The devices: they swell in, get knocked by the thread, and hop for joy one after the other.
    double swell(double from) => broken ? 1 : math.max(0, 1 - settle(t - from, 7, 9));
    double knock() {
      final x = t - Times.pull;
      return x > 0 && !broken ? 1 + 0.13 * math.exp(-6 * x) * math.sin(15 * x) : 1;
    }

    double hop(double late) => broken ? 0 : -look.dev * (look.bits > 0 ? 0.24 : 0.07) * math.sin(math.pi * ((t - Times.check - late) / 0.42).clamp(0.0, 1.0));
    for (var side = 0; side <= 1; side++) {
      final mine = side == 0;
      final s = swell(mine ? 0.04 : 0.16) * (mine == back ? knock() : 1);
      final at = center + Offset((mine ? -1 : 1) * g, hop(mine ? 0.05 : 0.16));
      canvas.save();
      canvas.translate(at.dx, at.dy);
      canvas.scale(s, s);
      final r = look.dev / 2;
      final alpha = broken && !mine ? 0.5 : 1.0;
      puck(canvas, Offset.zero, r, mine ? violet : Colors.white, mine ? violetEdge : const Color(0xFFC9C9D2), mine ? Colors.white : const Color(0xFFC9C9D2), alpha);
      paintGlyph(canvas, mine ? self : other, Offset.zero, look.dev * 0.44, mine ? Colors.white : ink, opacity: alpha);
      canvas.restore();
    }
    // The check, or a cross when it broke.
    final markSince = t - (broken ? 0.75 : Times.check);
    final ms = markSince <= 0 ? 0.0 : 1 - settle(markSince, 8, 12);
    if (ms > 0.001) {
      canvas.save();
      canvas.translate(center.dx, center.dy);
      canvas.scale(ms, ms);
      final r = look.mark / 2;
      if (wash) canvas.drawCircle(const Offset(0, 5), r, Paint()..color = violetEdge);
      canvas.drawCircle(Offset.zero, r, Paint()..color = broken ? const Color(0xFF77777F) : (wash ? Colors.white : green));
      paintGlyph(canvas, broken ? Ico.Close : Ico.Check, Offset.zero, look.mark * 0.56, wash ? violet : Colors.white);
      canvas.restore();
    }
  }

  void _paper(Canvas canvas) {
    const w = 32.0, h = 40.0;
    const rect = Rect.fromLTWH(-w / 2, -h / 2, w, h);
    canvas.drawRRect(RRect.fromRectAndRadius(rect, const Radius.circular(8)), Paint()..color = Colors.white);
    canvas.drawRRect(RRect.fromRectAndRadius(rect, const Radius.circular(8)), Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.5
      ..color = violet);
    final line = Paint()
      ..strokeWidth = 3
      ..strokeCap = StrokeCap.round
      ..color = violet;
    for (final (y, to) in const [(-7.0, 8.0), (1.0, 8.0), (9.0, 2.0)]) {
      canvas.drawLine(Offset(-8, y), Offset(to, y), line);
    }
  }

  @override
  bool shouldRepaint(_ThreadPainter o) => o.look != look || o.other != other || o.self != self || o.broken != broken || o.back != back || o.file != file || o.wash != wash;
}

// ---------- progress as a liquid ----------

/// A circle that fills up like a glass. The text is light where the liquid covers it and [dry] above.
class Liquid extends StatefulWidget {
  const Liquid({super.key, required this.progress, required this.size, required this.style, required this.empty, required this.dry, required this.full, required this.wet});
  final double progress, size;
  final TextStyle style;
  final Color empty, dry, full, wet;

  @override
  State<Liquid> createState() => _LiquidState();
}

class _LiquidState extends State<Liquid> with TickerProviderStateMixin {
  late final _level = AnimationController.unbounded(vsync: this, value: widget.progress);
  late final _wave = AnimationController(vsync: this, duration: const Duration(milliseconds: 2600))..repeat();

  @override
  void didUpdateWidget(Liquid old) {
    super.didUpdateWidget(old);
    if (old.progress != widget.progress) {
      if (context.still) {
        _level.value = widget.progress;
      } else {
        springTo(_level, widget.progress, 0.75, 45);
      }
    }
  }

  @override
  void dispose() {
    _level.dispose();
    _wave.dispose();
    super.dispose();
  }

  Path _surface(Size s, double shift, double height) {
    final level = _level.value.clamp(0.0, 1.0);
    final w = s.width, h = s.height;
    // Calm when empty or full, so it never spills over the edge.
    final swell = h * height * (4 * level * (1 - level)).clamp(0.15, 1.0);
    final top = h * (1 - level);
    final wave = context.still ? 0.0 : _wave.value;
    final p = Path()..moveTo(0, h);
    for (var i = 0; i <= 24; i++) {
      final x = w * i / 24;
      p.lineTo(x, top + swell * math.sin(2 * math.pi * (i / 24 * 1.1 + wave + shift)));
    }
    p
      ..lineTo(w, h)
      ..close();
    return p;
  }

  @override
  Widget build(BuildContext context) {
    final text = '${(widget.progress * 100).toInt()}%';
    final size = Size.square(widget.size);
    return Semantics(
      label: '$text done',
      child: ExcludeSemantics(
        child: ClipOval(
          child: SizedBox.fromSize(
            size: size,
            child: AnimatedBuilder(
              animation: Listenable.merge([_level, _wave]),
              builder: (context, _) {
                final back = _surface(size, 0.45, 0.055);
                final front = _surface(size, 0, 0.045);
                return Stack(alignment: Alignment.center, children: [
                  Container(color: widget.empty),
                  Text(text, style: widget.style.copyWith(color: widget.dry)),
                  CustomPaint(size: size, painter: _FillPainter(back, widget.full.withValues(alpha: 0.35))),
                  ClipPath(
                    clipper: _PathClip(front),
                    child: Container(color: widget.full, alignment: Alignment.center, child: Text(text, style: widget.style.copyWith(color: widget.wet))),
                  ),
                ]);
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _FillPainter extends CustomPainter {
  _FillPainter(this.path, this.color);
  final Path path;
  final Color color;
  @override
  void paint(Canvas canvas, Size size) => canvas.drawPath(path, Paint()..color = color);
  @override
  bool shouldRepaint(_FillPainter o) => true;
}

class _PathClip extends CustomClipper<Path> {
  _PathClip(this.path);
  final Path path;
  @override
  Path getClip(Size size) => path;
  @override
  bool shouldReclip(_PathClip o) => true;
}
