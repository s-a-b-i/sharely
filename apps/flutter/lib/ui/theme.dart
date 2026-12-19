
import 'package:flutter/material.dart';

/// DropKiwi's palette: one violet for every action and the brand, cool neutrals around it.
class K {
  static const violet = Color(0xFF6C4CF5);
  static const violetDeep = Color(0xFF4A2BD0);
  static const violetSoft = Color(0xFFEDE9FE);
  static const ink = Color(0xFF15131F);
  static const mist = Color(0xFFF4F3FA);
  static const surface = Color(0xFFFFFFFF);
  static const muted = Color(0xFF6E6A80);
  static const line = Color(0xFFE6E3F0);
  static const emerald = Color(0xFF12A26B);
  static const danger = Color(0xFFD92D3A);

  /// Soft violet-tinted shadow for raised surfaces.
  static const shadow = [BoxShadow(color: Color(0x1A3B2A8C), blurRadius: 30, offset: Offset(0, 12), spreadRadius: -8)];
}

/// Geist is a variable font: each weight is set on the weight axis.
TextStyle geist(double size, {FontWeight weight = FontWeight.w400, Color color = K.ink, double? height, double tracking = 0, bool mono = false}) => TextStyle(
      fontFamily: mono ? 'GeistMono' : 'Geist',
      fontSize: size,
      fontWeight: weight,
      fontVariations: [FontVariation.weight(weight.value.toDouble())],
      color: color,
      height: height,
      letterSpacing: tracking,
    );

ThemeData dropKiwiTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: K.violet, primary: K.violet, surface: K.surface, brightness: Brightness.light);
  TextStyle t(double s, FontWeight w, {double tr = 0, double? h}) => geist(s, weight: w, tracking: tr, height: h);
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: K.mist,
    fontFamily: 'Geist',
    // Remote controls (TV) and keyboards need a clearly visible focus ring.
    focusColor: K.violet.withValues(alpha: 0.18),
    textTheme: TextTheme(
      displaySmall: t(34, FontWeight.w600, tr: -1.2, h: 1.05),
      headlineMedium: t(26, FontWeight.w600, tr: -0.8, h: 1.1),
      headlineSmall: t(22, FontWeight.w600, tr: -0.5, h: 1.15),
      titleLarge: t(20, FontWeight.w600, tr: -0.4),
      titleMedium: t(16, FontWeight.w600, tr: -0.2),
      bodyLarge: t(16, FontWeight.w400, h: 1.45),
      bodyMedium: t(14.5, FontWeight.w400, h: 1.45),
      bodySmall: t(13, FontWeight.w400).copyWith(color: K.muted),
      labelLarge: t(15, FontWeight.w600),
    ),
    appBarTheme: AppBarTheme(backgroundColor: K.mist, surfaceTintColor: Colors.transparent, elevation: 0, titleTextStyle: geist(18, weight: FontWeight.w600), foregroundColor: K.ink),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: K.violet,
        foregroundColor: Colors.white,
        minimumSize: const Size(48, 52),
        padding: const EdgeInsets.symmetric(horizontal: 22),
        shape: const StadiumBorder(),
        textStyle: geist(15.5, weight: FontWeight.w600),
      ).copyWith(side: _focusSide(Colors.white)),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: K.ink,
        backgroundColor: K.surface,
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 18),
        shape: const StadiumBorder(),
        textStyle: geist(15, weight: FontWeight.w600),
      ).copyWith(side: _focusSide(K.line, focused: K.violet)),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: K.violet, shape: const StadiumBorder(), textStyle: geist(15, weight: FontWeight.w600))),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: K.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
      hintStyle: geist(16, color: K.muted),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: K.line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: K.line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: K.violet, width: 1.6)),
    ),
    chipTheme: ChipThemeData(
      shape: const StadiumBorder(side: BorderSide(color: K.line)),
      backgroundColor: K.surface,
      selectedColor: K.ink,
      labelStyle: geist(14, weight: FontWeight.w500),
      secondaryLabelStyle: geist(14, weight: FontWeight.w500, color: Colors.white),
      checkmarkColor: Colors.white,
      showCheckmark: false,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
    ),
    bottomSheetTheme: const BottomSheetThemeData(backgroundColor: K.mist, surfaceTintColor: Colors.transparent, showDragHandle: true, shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28)))),
    dialogTheme: DialogThemeData(backgroundColor: K.surface, surfaceTintColor: Colors.transparent, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28))),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: K.ink, contentTextStyle: geist(14.5, color: Colors.white), shape: const StadiumBorder()),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: K.violet, linearTrackColor: K.violetSoft),
    dividerTheme: const DividerThemeData(color: K.line, space: 1, thickness: 1),
  );
}

WidgetStateProperty<BorderSide?> _focusSide(Color normal, {Color focused = K.violetDeep}) => WidgetStateProperty.resolveWith(
      (s) => s.contains(WidgetState.focused) ? BorderSide(color: focused, width: 3) : (normal == Colors.white ? BorderSide.none : BorderSide(color: normal)),
    );

/// The DropKiwi kiwi, drawn from the same shapes as the website's logo (src/ui/bits.tsx, viewBox 4 6 42 38).
class Kiwi extends StatelessWidget {
  const Kiwi({super.key, this.size = 30, this.color = K.violet});
  final double size;
  final Color color;
  @override
  Widget build(BuildContext context) => SizedBox(width: size, height: size * 38 / 42, child: CustomPaint(painter: _KiwiPainter(color)));
}

class _KiwiPainter extends CustomPainter {
  _KiwiPainter(this.color);
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 42, size.height / 38);
    canvas.translate(-4, -6);
    final fill = Paint()..color = color;
    final legPaint = Paint()
      ..color = Color.lerp(color, const Color(0xFF2A1690), 0.35)!
      ..strokeCap = StrokeCap.round
      ..style = PaintingStyle.stroke;
    void leg(double x, double y, double ax, double ay) {
      canvas.drawLine(Offset(x, y), Offset(ax, ay), legPaint..strokeWidth = 2.3);
      legPaint.strokeWidth = 1.7;
      canvas.drawLine(Offset(ax, ay), Offset(ax + 4.4, ay + 1.4), legPaint);
      canvas.drawLine(Offset(ax, ay), Offset(ax + 2.2, ay + 1.9), legPaint);
      canvas.drawLine(Offset(ax, ay), Offset(ax - 2.1, ay + 1.4), legPaint);
    }

    leg(17.5, 33, 16.8, 39.4);
    leg(24, 33.6, 24.4, 39.8);
    canvas.drawOval(Rect.fromCenter(center: const Offset(20.5, 25.5), width: 26, height: 20), fill);
    canvas.drawCircle(const Offset(32.5, 19.5), 5.6, fill);
    final beak = Path()
      ..moveTo(37.2, 21.4)
      ..quadraticBezierTo(41.6, 24.6, 42.8, 32.4);
    canvas.drawPath(beak, Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.3
      ..strokeCap = StrokeCap.round);
    canvas.drawCircle(const Offset(34.3, 18.3), 1.15, Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(_KiwiPainter old) => old.color != color;
}

/// "dropkiwi" with the brand kiwi.
class Wordmark extends StatelessWidget {
  const Wordmark({super.key, this.size = 22});
  final double size;
  @override
  Widget build(BuildContext context) => Semantics(
        label: 'DropKiwi',
        child: ExcludeSemantics(
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Kiwi(size: size * 1.45),
            SizedBox(width: size * 0.3),
            Text('dropkiwi', style: geist(size, weight: FontWeight.w800, tracking: -size * 0.045)),
          ]),
        ),
      );
}

/// A white raised surface with the soft violet shadow.
class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(20), this.radius = 28, this.color = K.surface});
  final Widget child;
  final EdgeInsets padding;
  final double radius;
  final Color color;
  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(radius), boxShadow: K.shadow, border: Border.all(color: const Color(0x0A000000))),
        child: Padding(padding: padding, child: child),
      );
}
