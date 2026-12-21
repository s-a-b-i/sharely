// Colours, type and the raised pieces everything is built from: the same as the Android app (apps/android/.../ui/
// Design.kt) and the website. One accent, violet, for what can be tapped and for progress; everything else neutral.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';
import 'package:flutter/services.dart';

import 'icons.dart';

const violet = Color(0xFF6C4CF5);
const violetEdge = Color(0xFF4628C7);
const ink = Color(0xFF18181B);
const green = Color(0xFF16A35A);
const mint = Color(0xFF4ADE80);

class Palette {
  const Palette({
    required this.page,
    required this.surface,
    required this.edge,
    required this.line,
    required this.text,
    required this.muted,
    required this.accent,
    required this.ok,
    required this.warn,
    required this.bad,
    required this.dark,
  });
  final Color page, surface, edge, line, text, muted, accent, ok, warn, bad;
  final bool dark;

  static const light = Palette(
    page: Color(0xFFF4F4F7),
    surface: Colors.white,
    edge: Color(0xFFD2D2DA),
    line: Color(0xFFE3E3E8),
    text: ink,
    muted: Color(0xFF63636C),
    accent: Color(0xFF5B3BE0),
    ok: Color(0xFF14804A),
    warn: Color(0xFF9A6200),
    bad: Color(0xFFC92F45),
    dark: false,
  );
  static const night = Palette(
    page: Color(0xFF121213),
    surface: Color(0xFF1E1E21),
    edge: Color(0xFF3B3B42),
    line: Color(0xFF313135),
    text: Color(0xFFF4F4F5),
    muted: Color(0xFFA6A6AE),
    accent: Color(0xFFA594FF),
    ok: mint,
    warn: Color(0xFFFFC861),
    bad: Color(0xFFFF8A98),
    dark: true,
  );
}

/// The palette for the system's light or dark mode, like the Android app.
class Colorway extends InheritedWidget {
  const Colorway({super.key, required this.palette, required super.child});
  final Palette palette;

  static Palette of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<Colorway>()?.palette ?? Palette.light;

  @override
  bool updateShouldNotify(Colorway old) => old.palette != palette;
}

extension PaletteOf on BuildContext {
  Palette get c => Colorway.of(this);

  /// Animations are off on this device: show results, still.
  bool get still => MediaQuery.maybeDisableAnimationsOf(this) ?? false;
}

TextStyle _jakarta(double size, double height, int weight, double spacing) => TextStyle(
      fontFamily: 'Jakarta',
      fontSize: size,
      height: height / size,
      fontWeight: FontWeight.values[(weight ~/ 100) - 1],
      fontVariations: [FontVariation('wght', weight.toDouble())],
      letterSpacing: spacing,
      leadingDistribution: TextLeadingDistribution.even,
    );

TextStyle withWeight(TextStyle s, int weight) => s.copyWith(fontWeight: FontWeight.values[(weight ~/ 100) - 1], fontVariations: [FontVariation('wght', weight.toDouble())]);

abstract final class Txt {
  static final title = _jakarta(30, 36, 800, -1);
  static final heading = _jakarta(21, 27, 800, -0.5);
  static final item = _jakarta(15.5, 21, 700, -0.2);
  static final body = _jakarta(15, 22, 500, 0);
  static final small = _jakarta(13, 18, 500, 0);
  static const code = TextStyle(fontFamily: 'monospace', fontFamilyFallback: ['Menlo', 'Courier'], fontSize: 19, height: 26 / 19, fontWeight: FontWeight.w700, letterSpacing: 1);
}

ThemeData themeFor(Palette p) {
  final base = p.dark ? ThemeData.dark(useMaterial3: true) : ThemeData.light(useMaterial3: true);
  return base.copyWith(
    scaffoldBackgroundColor: p.page,
    colorScheme: base.colorScheme.copyWith(primary: violet, onPrimary: Colors.white, surface: p.surface, onSurface: p.text, outline: p.line, onSurfaceVariant: p.muted),
    textTheme: base.textTheme.apply(fontFamily: 'Jakarta', bodyColor: p.text, displayColor: p.text),
    textSelectionTheme: TextSelectionThemeData(cursorColor: violet, selectionColor: violet.withValues(alpha: 0.3), selectionHandleColor: violet),
    splashFactory: NoSplash.splashFactory,
    highlightColor: Colors.transparent,
    focusColor: Colors.transparent,
    hoverColor: Colors.transparent,
  );
}

// ---------- springs ----------

/// Compose's spring(dampingRatio, stiffness), the same numbers the Android app uses.
SpringDescription spring(double ratio, double stiffness) => SpringDescription.withDampingRatio(mass: 1, stiffness: stiffness, ratio: ratio);

/// Moves an unbounded controller to [to] like a spring, from where it is now and at its current speed.
TickerFuture springTo(AnimationController c, double to, double ratio, double stiffness) =>
    c.animateWith(SpringSimulation(spring(ratio, stiffness), c.value, to, c.velocity, tolerance: const Tolerance(distance: 0.001, velocity: 0.01)));

// ---------- raised pieces ----------

/// How far raised things stand out: the height of the solid edge below them.
const raiseBy = 5.0;

/// A raised pill: a flat face on a solid edge, like the cards on the website. Under the finger it sinks onto its
/// edge. No shadows or gradients. Focusable with the keyboard or a TV remote, where a violet ring shows the focus.
class Raised extends StatefulWidget {
  const Raised({
    super.key,
    required this.face,
    required this.edge,
    this.radius = 28,
    this.raise = raiseBy,
    this.rim = true,
    this.enabled = true,
    this.label,
    this.selected,
    this.checkbox = false,
    this.onTap,
    this.autofocus = false,
    this.focusNode,
    this.padding = EdgeInsets.zero,
    required this.child,
  });
  final Color face, edge;
  final double radius, raise;
  final bool rim, enabled, checkbox, autofocus;
  final String? label;
  final bool? selected;
  final VoidCallback? onTap;
  final FocusNode? focusNode;
  final EdgeInsets padding;
  final Widget child;

  @override
  State<Raised> createState() => _RaisedState();
}

class _RaisedState extends State<Raised> with SingleTickerProviderStateMixin {
  late final _sink = AnimationController.unbounded(vsync: this);
  bool _focused = false;

  void _press(bool down) {
    if (widget.onTap == null || !widget.enabled) return;
    if (context.still) {
      _sink.value = down ? 1 : 0;
    } else {
      springTo(_sink, down ? 1 : 0, 0.6, 900);
    }
  }

  @override
  void dispose() {
    _sink.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tap = widget.onTap != null && widget.enabled ? widget.onTap : null;
    Widget body = AnimatedBuilder(
      animation: _sink,
      builder: (context, child) {
        final s = _sink.value.clamp(0.0, 1.0);
        return CustomPaint(
          painter: _RaisedPainter(widget.face, widget.edge, widget.radius, widget.raise, s, widget.rim, _focused ? context.c.accent : null),
          child: Padding(
            padding: EdgeInsets.only(bottom: widget.raise),
            child: Transform.translate(offset: Offset(0, widget.raise * s), child: child),
          ),
        );
      },
      child: Padding(padding: widget.padding, child: widget.child),
    );
    if (tap != null) {
      body = GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (_) => _press(true),
        onTapUp: (_) => _press(false),
        onTapCancel: () => _press(false),
        onTap: tap,
        child: body,
      );
    }
    body = FocusableActionDetector(
      enabled: tap != null,
      autofocus: widget.autofocus,
      focusNode: widget.focusNode,
      onShowFocusHighlight: (v) => setState(() => _focused = v),
      actions: {
        ActivateIntent: CallbackAction<ActivateIntent>(onInvoke: (_) {
          tap?.call();
          return null;
        }),
      },
      child: body,
    );
    return Semantics(
      button: tap != null && !widget.checkbox,
      checked: widget.checkbox ? (widget.selected ?? false) : null,
      selected: widget.checkbox ? null : widget.selected,
      enabled: widget.enabled,
      label: widget.label,
      child: Opacity(opacity: widget.enabled ? 1 : 0.4, child: body),
    );
  }
}

class _RaisedPainter extends CustomPainter {
  _RaisedPainter(this.face, this.edge, this.radius, this.high, this.sink, this.rim, this.focus);
  final Color face, edge;
  final double radius, high, sink;
  final bool rim;
  final Color? focus;

  @override
  void paint(Canvas canvas, Size size) {
    final box = Size(size.width, size.height - high);
    final r = Radius.circular(radius.clamp(0, box.height / 2));
    final top = high * sink;
    canvas.drawRRect(RRect.fromRectAndRadius(Offset(0, high) & box, r), Paint()..color = edge);
    canvas.drawRRect(RRect.fromRectAndRadius(Offset(0, top) & box, r), Paint()..color = rim ? edge : face);
    if (rim) {
      const w = 1.0;
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(w, top + w, box.width - 2 * w, box.height - 2 * w), Radius.circular((r.x - w).clamp(0, double.infinity))),
        Paint()..color = face,
      );
    }
    if (focus != null) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(-4, top - 4, box.width + 8, box.height + 8 + high - top), Radius.circular(r.x + 4)),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 3
          ..color = focus!,
      );
    }
  }

  @override
  bool shouldRepaint(_RaisedPainter o) => o.face != face || o.edge != edge || o.sink != sink || o.focus != focus || o.radius != radius || o.high != high || o.rim != rim;
}

/// How a focused row or round button looks with a TV remote or a keyboard: a soft violet wash with a thin rounded
/// ring, reaching a little past the row's own edges so it sits inside the card like the cards themselves. It appears
/// at once, since focus follows the remote and must never lag behind it.
class _FocusPainter extends CustomPainter {
  _FocusPainter(this.color, this.circle);
  final Color color;
  final bool circle;

  @override
  void paint(Canvas canvas, Size size) {
    final wash = Paint()..color = color.withValues(alpha: 0.12);
    final ring = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..color = color;
    if (circle) {
      final c = size.center(Offset.zero);
      final r = size.shortestSide / 2 + 3;
      canvas.drawCircle(c, r, wash);
      canvas.drawCircle(c, r, ring);
      return;
    }
    final box = RRect.fromRectAndRadius(Rect.fromLTWH(-10, -2, size.width + 20, size.height + 4), const Radius.circular(18));
    canvas.drawRRect(box, wash);
    canvas.drawRRect(box.deflate(1), ring);
  }

  @override
  bool shouldRepaint(_FocusPainter o) => o.color != color || o.circle != circle;
}

/// Shrinks a little under the finger. Focusable with a ring, like [Raised].
class Press extends StatefulWidget {
  const Press({super.key, required this.onTap, required this.child, this.label, this.enabled = true, this.circle = true, this.selected, this.autofocus = false});
  final VoidCallback onTap;
  final Widget child;
  final String? label;
  final bool enabled, circle, autofocus;
  final bool? selected;

  @override
  State<Press> createState() => _PressState();
}

class _PressState extends State<Press> {
  bool _down = false;
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final child = AnimatedScale(
      scale: _down ? 0.95 : 1,
      duration: context.still ? Duration.zero : const Duration(milliseconds: 120),
      curve: Curves.easeOut,
      child: CustomPaint(
        painter: _focused ? _FocusPainter(context.c.accent, widget.circle) : null,
        child: widget.child,
      ),
    );
    return Semantics(
      button: true,
      label: widget.label,
      selected: widget.selected,
      enabled: widget.enabled,
      child: FocusableActionDetector(
        enabled: widget.enabled,
        autofocus: widget.autofocus,
        onShowFocusHighlight: (v) => setState(() => _focused = v),
        actions: {ActivateIntent: CallbackAction<ActivateIntent>(onInvoke: (_) => widget.onTap())},
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: widget.enabled ? (_) => setState(() => _down = true) : null,
          onTapUp: widget.enabled ? (_) => setState(() => _down = false) : null,
          onTapCancel: () => setState(() => _down = false),
          onTap: widget.enabled ? widget.onTap : null,
          child: ExcludeSemantics(excluding: widget.label != null, child: child),
        ),
      ),
    );
  }
}

enum Look { strong, soft }

class Pill extends StatelessWidget {
  const Pill(this.text, {super.key, this.icon, this.look = Look.strong, this.enabled = true, this.height = 54, required this.onTap, this.expand = false, this.autofocus = false});
  final String text;
  final Glyph? icon;
  final Look look;
  final bool enabled, expand, autofocus;
  final double height;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final strong = look == Look.strong;
    final ink = strong ? Colors.white : c.text;
    final row = Row(
      mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (icon != null) ...[Icon24(icon!, size: 19, color: ink), const SizedBox(width: 9)],
        Flexible(child: Text(text, style: Txt.item.copyWith(color: ink), maxLines: 1, overflow: TextOverflow.ellipsis)),
      ],
    );
    return Raised(
      face: strong ? violet : c.surface,
      edge: strong ? violetEdge : c.edge,
      radius: height,
      rim: !strong,
      enabled: enabled,
      autofocus: autofocus,
      onTap: onTap,
      label: text,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: height),
        child: Padding(padding: const EdgeInsets.symmetric(horizontal: 22), child: Center(widthFactor: 1, child: ExcludeSemantics(child: row))),
      ),
    );
  }
}

/// A round icon button: flat with a press, or raised on an edge.
class RoundButton extends StatelessWidget {
  const RoundButton(this.icon, this.label, {super.key, this.tint, this.back = Colors.transparent, this.size = 44, this.edge, required this.onTap});
  final Glyph icon;
  final String label;
  final Color? tint;
  final Color back;
  final double size;
  final Color? edge;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final glyph = Icon24(icon, size: size * 0.45, color: tint ?? context.c.text);
    if (edge != null) {
      return SizedBox(
        width: size,
        height: size + 3,
        child: Raised(face: back, edge: edge!, radius: size, raise: 3, onTap: onTap, label: label, child: SizedBox.square(dimension: size, child: Center(child: glyph))),
      );
    }
    return Press(
      onTap: onTap,
      label: label,
      child: Container(width: size, height: size, decoration: BoxDecoration(color: back, shape: BoxShape.circle), alignment: Alignment.center, child: glyph),
    );
  }
}

class LinkText extends StatelessWidget {
  const LinkText(this.text, {super.key, this.color, required this.onTap});
  final String text;
  final Color? color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Press(
        onTap: onTap,
        circle: false,
        label: text,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Text(text, style: Txt.item.copyWith(fontSize: 14.5, color: color ?? context.c.accent)),
        ),
      );
}

/// Comes up from below a moment after the one before it, and settles with a small bounce.
class PopIn extends StatefulWidget {
  const PopIn({super.key, required this.index, required this.child});
  final int index;
  final Widget child;

  @override
  State<PopIn> createState() => _PopInState();
}

class _PopInState extends State<PopIn> with SingleTickerProviderStateMixin {
  late final _up = AnimationController.unbounded(vsync: this);
  Timer? _wait;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (context.still) {
        _up.value = 1;
        return;
      }
      _wait = Timer(Duration(milliseconds: 60 + 45 * widget.index), () {
        if (mounted) springTo(_up, 1, 0.58, 320);
      });
    });
  }

  @override
  void dispose() {
    _wait?.cancel();
    _up.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: _up,
        builder: (context, child) {
          final v = _up.value;
          return Opacity(
            opacity: v.clamp(0.0, 1.0),
            child: Transform.translate(offset: Offset(0, (1 - v) * 56), child: Transform.scale(scale: 0.92 + 0.08 * v, child: child)),
          );
        },
        child: widget.child,
      );
}

/// Which way something went: green and down for what arrived, violet and up for what was sent.
class WayBadge extends StatelessWidget {
  const WayBadge(this.incoming, {super.key, this.size = 46});
  final bool incoming;
  final double size;

  @override
  Widget build(BuildContext context) => Semantics(
        label: incoming ? 'Received' : 'Sent',
        child: Container(
          width: size,
          height: size,
          decoration: BoxDecoration(color: incoming ? green : violet, shape: BoxShape.circle),
          alignment: Alignment.center,
          child: Icon24(incoming ? Ico.Down : Ico.Up, size: size * 0.5, color: Colors.white),
        ),
      );
}

class Line extends StatelessWidget {
  const Line({super.key});
  @override
  Widget build(BuildContext context) => Container(height: 1, color: context.c.line);
}

class Bar extends StatelessWidget {
  const Bar(this.value, {super.key, this.paused = false});
  final double value;
  final bool paused;

  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(3),
        child: SizedBox(
          height: 6,
          child: Stack(children: [
            Container(color: context.c.line),
            FractionallySizedBox(widthFactor: value.clamp(0.0, 1.0), child: Container(decoration: BoxDecoration(color: paused ? context.c.muted : violet, borderRadius: BorderRadius.circular(3)))),
          ]),
        ),
      );
}

/// A text field on a raised edge, like the Android app's.
class Field extends StatelessWidget {
  const Field({
    super.key,
    required this.controller,
    required this.hint,
    this.lines = 1,
    this.style,
    this.keyboard,
    this.action,
    this.onSubmitted,
    this.onChanged,
    this.caps = TextCapitalization.none,
    this.autocorrect = true,
    this.formatters,
    this.autofocus = false,
  });
  final TextEditingController controller;
  final String hint;
  final int lines;
  final TextStyle? style;
  final TextInputType? keyboard;
  final TextInputAction? action;
  final ValueChanged<String>? onSubmitted, onChanged;
  final TextCapitalization caps;
  final bool autocorrect, autofocus;
  final List<TextInputFormatter>? formatters;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final r = BorderRadius.circular(lines == 1 ? 27 : 22);
    final s = (style ?? Txt.body).copyWith(color: c.text);
    return Container(
      decoration: BoxDecoration(color: c.edge, borderRadius: r),
      padding: const EdgeInsets.fromLTRB(1, 1, 1, 3),
      child: Container(
        decoration: BoxDecoration(color: c.surface, borderRadius: r),
        constraints: const BoxConstraints(minHeight: 54),
        alignment: lines == 1 ? Alignment.centerLeft : Alignment.topLeft,
        child: TextField(
          controller: controller,
          style: s,
          minLines: lines,
          maxLines: lines == 1 ? 1 : 8,
          keyboardType: keyboard,
          textInputAction: action,
          onSubmitted: onSubmitted,
          onChanged: onChanged,
          textCapitalization: caps,
          autocorrect: autocorrect,
          enableSuggestions: autocorrect,
          inputFormatters: formatters,
          autofocus: autofocus,
          cursorColor: violet,
          decoration: InputDecoration(
            isCollapsed: true,
            border: InputBorder.none,
            hintText: hint,
            hintStyle: s.copyWith(color: c.muted),
            hintMaxLines: 1,
            contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 15),
          ),
        ),
      ),
    );
  }
}

/// The picture of a device, from the platform it reports ("DropKiwi app on Android TV", "Chrome on Windows"):
/// a TV, a watch, a tablet, a phone, or a computer for everything else (a browser or the extension).
Glyph deviceIcon(String platform) {
  bool has(String p) => RegExp(p, caseSensitive: false).hasMatch(platform);
  if (has(r'android tv|google tv|\btv\b')) return Ico.Tv;
  if (has(r'wear ?os|watch')) return Ico.Watch;
  if (has(r'ipad|tablet')) return Ico.Tablet;
  if (has(r'android|ios|iphone')) return Ico.Smartphone;
  return Ico.Laptop;
}

// ---------- sheets and toasts ----------

/// A bottom sheet in the page colour with large rounded corners. Returns when it closes.
Future<T?> openSheet<T>(BuildContext context, WidgetBuilder build) {
  final c = context.c;
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: c.page,
    barrierColor: Colors.black.withValues(alpha: 0.32),
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(36))),
    builder: (ctx) => Colorway(
      palette: c,
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 24),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Center(child: Container(width: 36, height: 4, margin: const EdgeInsets.only(bottom: 18), decoration: BoxDecoration(color: c.edge, borderRadius: BorderRadius.circular(2)))),
              Flexible(child: build(ctx)),
            ]),
          ),
        ),
      ),
    ),
  );
}

OverlayEntry? _toast;
Timer? _toastTimer;

/// A short message at the bottom of the screen, like an Android toast.
void toast(BuildContext context, String text, {bool long = false}) {
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  _toastTimer?.cancel();
  _toast?.remove();
  final entry = OverlayEntry(
    builder: (ctx) => Positioned(
      left: 24,
      right: 24,
      bottom: MediaQuery.paddingOf(ctx).bottom + 112,
      child: IgnorePointer(
        child: Center(
          child: Semantics(
            liveRegion: true,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 11),
              decoration: BoxDecoration(color: const Color(0xEE232327), borderRadius: BorderRadius.circular(22)),
              child: Text(text, textAlign: TextAlign.center, style: Txt.small.copyWith(color: Colors.white)),
            ),
          ),
        ),
      ),
    ),
  );
  _toast = entry;
  overlay.insert(entry);
  _toastTimer = Timer(Duration(milliseconds: long ? 3500 : 2000), () {
    if (_toast == entry) {
      entry.remove();
      _toast = null;
    }
  });
}

Future<void> copyText(BuildContext context, String text) async {
  await Clipboard.setData(ClipboardData(text: text));
  if (context.mounted) toast(context, 'Copied');
}

// ---------- the kiwi ----------

/// The kiwi logo (res/drawable/kiwi.xml in the Android app), 42 x 38.
class Kiwi extends StatelessWidget {
  const Kiwi({super.key, this.width = 38});
  final double width;
  @override
  Widget build(BuildContext context) => SizedBox(width: width, height: width * 38 / 42, child: CustomPaint(painter: _KiwiPainter()));
}

class _KiwiPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 42);
    canvas.translate(-4, -6);
    Paint stroke(Color c, double w) => Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = w
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..color = c;
    const legs = Color(0xFF4A2BD0);
    canvas.drawPath(Path()..moveTo(17.5, 33)..lineTo(16.8, 39.4)..moveTo(24, 33.6)..lineTo(24.4, 39.8), stroke(legs, 2.3));
    final toes = Path();
    for (final (x, y) in [(16.8, 39.4), (24.4, 39.8)]) {
      toes
        ..moveTo(x, y)
        ..relativeLineTo(4.4, 1.4)
        ..moveTo(x, y)
        ..relativeLineTo(2.2, 1.9)
        ..moveTo(x, y)
        ..relativeLineTo(-2.1, 1.4);
    }
    canvas.drawPath(toes, stroke(legs, 1.7));
    final body = Paint()..color = violet;
    canvas.drawOval(Rect.fromCenter(center: const Offset(20.5, 25.5), width: 26, height: 20), body);
    canvas.drawCircle(const Offset(32.5, 19.5), 5.6, body);
    canvas.drawPath(Path()..moveTo(37.2, 21.4)..quadraticBezierTo(41.6, 24.6, 42.8, 32.4), stroke(violet, 2.3));
    canvas.drawCircle(const Offset(34.3, 18.3), 1.15, Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(_KiwiPainter old) => false;
}
