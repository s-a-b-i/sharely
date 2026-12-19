import 'package:flutter/material.dart';

import '../app.dart';
import '../core/engine.dart';
import '../core/models.dart';
import '../core/safe.dart';
import 'common.dart';
import 'theme.dart';

/// The transfer that matters most right now in one [direction]: one that is moving, else one waiting, else the
/// newest finished in the last minute.
Transfer? focusTransfer(Engine engine, Direction direction) {
  final list = engine.transfers.values.where((t) => t.direction == direction && t.kind == Kind.files).toList()..sort((a, b) => b.createdAt.compareTo(a.createdAt));
  for (final s in [Status.active, Status.paused, Status.offered, Status.requested, Status.queued]) {
    for (final t in list) {
      if (t.status == s) return t;
    }
  }
  final recent = list.where((t) => t.status == Status.done && (t.finishedAt ?? 0) > engine.now() - 60000);
  return recent.isEmpty ? null : recent.first;
}

String _left(Transfer t) {
  if (t.speed <= 0 || t.status != Status.active) return '';
  final s = ((t.total - t.done) / t.speed).ceil();
  if (s < 60) return '${s}s left';
  if (s < 3600) return '${s ~/ 60} min left';
  return '${s ~/ 3600} h ${(s % 3600) ~/ 60} min left';
}

/// The big violet card: who to whom, the speed in large figures, how much is done and how long is left.
class LiveTransferCard extends StatelessWidget {
  const LiveTransferCard(this.t, {super.key});
  final Transfer t;

  @override
  Widget build(BuildContext context) {
    final engine = AppScope.engineOf(context);
    final out = t.direction == Direction.outgoing;
    final done = t.status == Status.done;
    final moving = t.status == Status.active;
    final speed = formatBytes(t.speed.round()).split(' ');
    final (from, to) = out ? (engine.deviceName, t.peerName) : (t.peerName, engine.deviceName);
    final current = t.files.where((f) => f.done < f.size).firstOrNull ?? t.files.lastOrNull;
    return Semantics(
      liveRegion: true,
      label: done ? '${out ? 'Sent' : 'Received'} ${formatBytes(t.total)}' : '${formatBytes(t.done)} of ${formatBytes(t.total)}',
      child: Container(
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(28),
          gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF7A5CFF), K.violetDeep]),
          boxShadow: const [BoxShadow(color: Color(0x4D4A2BD0), blurRadius: 34, offset: Offset(0, 16), spreadRadius: -12)],
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            _Who(from),
            Expanded(child: _Flow(active: moving)),
            _Who(to),
          ]),
          const SizedBox(height: 18),
          if (done)
            Row(children: [
              Container(
                width: 40,
                height: 40,
                decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
                child: const Icon(Icons.check_rounded, color: K.violetDeep),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text('${out ? 'Sent' : 'Received'} ${formatBytes(t.total)}',
                    style: geist(26, weight: FontWeight.w600, color: Colors.white, tracking: -0.8)),
              ),
            ])
          else
            Row(crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
              Text(moving ? speed.first : formatBytes(t.done).split(' ').first,
                  style: geist(46, weight: FontWeight.w600, color: Colors.white, tracking: -1.8, height: 1).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
              const SizedBox(width: 6),
              Text(moving ? '${speed.last}/s' : formatBytes(t.done).split(' ').last, style: geist(17, weight: FontWeight.w600, color: Colors.white.withValues(alpha: 0.75))),
              const Spacer(),
              Text(_left(t), style: geist(14, weight: FontWeight.w500, color: Colors.white.withValues(alpha: 0.8))),
            ]),
          const SizedBox(height: 14),
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: TweenAnimationBuilder<double>(
              tween: Tween(end: t.progress),
              duration: const Duration(milliseconds: 400),
              curve: Curves.easeOutCubic,
              builder: (_, v, _) => LinearProgressIndicator(value: v, minHeight: 6, color: Colors.white, backgroundColor: Colors.white.withValues(alpha: 0.22)),
            ),
          ),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(
              child: Text(
                done ? (t.files.length == 1 ? t.files.first.name : '${t.files.length} files') : (moving ? (current?.name ?? '') : statusLine(t)),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: geist(13.5, color: Colors.white.withValues(alpha: 0.85)),
              ),
            ),
            const SizedBox(width: 12),
            Text(done ? (out ? 'to ${t.peerName}' : 'in Downloads') : '${formatBytes(t.done)} of ${formatBytes(t.total)}',
                style: geist(13.5, weight: FontWeight.w600, color: Colors.white)),
          ]),
        ]),
      ),
    );
  }
}

class _Who extends StatelessWidget {
  const _Who(this.name);
  final String name;
  @override
  Widget build(BuildContext context) => SizedBox(
        width: 84,
        child: Column(children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), shape: BoxShape.circle, border: Border.all(color: Colors.white.withValues(alpha: 0.5))),
            alignment: Alignment.center,
            child: Text(name.trim().isEmpty ? '?' : name.trim().characters.first.toUpperCase(), style: geist(18, weight: FontWeight.w700, color: Colors.white)),
          ),
          const SizedBox(height: 6),
          Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: geist(12.5, weight: FontWeight.w500, color: Colors.white.withValues(alpha: 0.9))),
        ]),
      );
}

/// Dots that travel from sender to receiver while bytes move. Still when reduced motion is on or nothing moves.
class _Flow extends StatefulWidget {
  const _Flow({required this.active});
  final bool active;
  @override
  State<_Flow> createState() => _FlowState();
}

class _FlowState extends State<_Flow> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(_Flow old) {
    super.didUpdateWidget(old);
    _sync();
  }

  void _sync() {
    final run = widget.active && !MediaQuery.disableAnimationsOf(context);
    if (run && !_c.isAnimating) _c.repeat();
    if (!run && _c.isAnimating) _c.stop();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 22),
        child: SizedBox(height: 10, child: CustomPaint(painter: _DotsPainter(_c, widget.active))),
      );
}

class _DotsPainter extends CustomPainter {
  _DotsPainter(this.anim, this.active) : super(repaint: anim);
  final Animation<double> anim;
  final bool active;
  @override
  void paint(Canvas canvas, Size size) {
    const n = 7;
    final y = size.height / 2;
    for (var i = 0; i < n; i++) {
      final x = size.width * (i + 0.5) / n;
      // A brighter wave runs left to right.
      final phase = ((i / n) - anim.value) % 1.0;
      final lit = active ? (1 - (phase * 3).clamp(0.0, 1.0)) : 0.0;
      canvas.drawCircle(Offset(x, y), 2.2 + lit * 1.4, Paint()..color = Colors.white.withValues(alpha: 0.28 + lit * 0.7));
    }
  }

  @override
  bool shouldRepaint(_DotsPainter old) => old.active != active;
}
