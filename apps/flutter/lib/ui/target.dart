import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../app.dart';
import '../core/codes.dart';
import '../core/engine.dart';
import '../platform/io.dart' if (dart.library.js_interop) '../platform/io_web.dart' as io;
import 'common.dart';
import 'receive.dart';
import 'theme.dart';

/// Asks where to send: a device on the radar (saved and online, or nearby), a typed code, a scanned QR code, or a
/// shared link. Returns the device code.
Future<String?> pickTarget(BuildContext context) =>
    Navigator.push<String>(context, MaterialPageRoute(fullscreenDialog: true, builder: (_) => const _TargetScreen()));

/// Saves the device from a typed code or scanned QR text. Returns its code, or shows why it cannot.
String? connectTo(Engine engine, String text) {
  try {
    return engine.addDevice(text, key: keyOf(text)).code;
  } on ArgumentError catch (e) {
    toast('${e.message}');
    return null;
  }
}

class _Spot {
  const _Spot(this.code, this.name, this.saved);
  final String code, name;
  final bool saved;
}

class _TargetScreen extends StatefulWidget {
  const _TargetScreen();
  @override
  State<_TargetScreen> createState() => _TargetScreenState();
}

class _TargetScreenState extends State<_TargetScreen> {
  final _code = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  void _pick(Engine engine, String code) {
    final c = connectTo(engine, code);
    if (c != null) Navigator.pop(context, c);
  }

  void _useCode(Engine engine) {
    final c = normalizeCode(_code.text);
    if (c == null) {
      setState(() => _error = 'A code has 8 letters and numbers, like K7QM-2XPA.');
      return;
    }
    if (c == engine.me.code) {
      setState(() => _error = 'That is this device\'s own code.');
      return;
    }
    _pick(engine, c);
  }

  Future<void> _scan(Engine engine) async {
    final text = await Navigator.push<String>(context, MaterialPageRoute(builder: (_) => const ScanScreen()));
    if (text == null || !mounted) return;
    _pick(engine, text);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Send to')),
      body: EngineBuilder(builder: (context, engine) {
        final saved = engine.devices.values.where((d) => d.paired).toList();
        final spots = <_Spot>[
          for (final d in saved.where((d) => d.online)) _Spot(d.code, d.name, true),
          for (final n in engine.nearby.where((n) => !(engine.devices[n.code]?.paired ?? false))) _Spot(n.code, n.name, false),
        ];
        final offline = saved.where((d) => !d.online).toList();
        return ListView(padding: const EdgeInsets.fromLTRB(20, 0, 20, 32), children: [
          _Radar(me: engine.deviceName, spots: spots.take(8).toList(), onPick: (code) => _pick(engine, code)),
          const SizedBox(height: 4),
          Text(
            spots.isEmpty ? 'Looking for devices on this Wi-Fi' : 'Tap a device to send',
            textAlign: TextAlign.center,
            style: geist(15, weight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          Text(
            spots.isEmpty ? 'On the other device, open DropKiwi and tap Receive. Or use its code below.' : 'Saved devices that are online and devices nearby appear here.',
            textAlign: TextAlign.center,
            style: geist(13.5, color: K.muted, height: 1.4),
          ),
          const SizedBox(height: 22),
          Panel(
            padding: const EdgeInsets.fromLTRB(18, 18, 18, 18),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Their code', style: geist(13.5, weight: FontWeight.w600)),
              const SizedBox(height: 8),
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(
                  child: TextField(
                    controller: _code,
                    textCapitalization: TextCapitalization.characters,
                    autocorrect: false,
                    enableSuggestions: false,
                    style: geist(18, weight: FontWeight.w600, mono: true, tracking: 2),
                    decoration: InputDecoration(hintText: 'XXXX-XXXX', errorText: _error, errorMaxLines: 2),
                    inputFormatters: [LengthLimitingTextInputFormatter(40)],
                    onChanged: (_) => _error == null ? null : setState(() => _error = null),
                    onSubmitted: (_) => _useCode(engine),
                  ),
                ),
                const SizedBox(width: 10),
                Padding(padding: const EdgeInsets.only(top: 4), child: FilledButton(onPressed: () => _useCode(engine), child: const Text('Send'))),
              ]),
              const SizedBox(height: 14),
              Row(children: [
                if (!io.isWebBuild) ...[
                  Expanded(child: OutlinedButton.icon(onPressed: () => _scan(engine), icon: const Icon(Icons.qr_code_scanner_rounded, size: 18), label: const Text('Scan QR'))),
                  const SizedBox(width: 10),
                ],
                Expanded(
                  child: Builder(
                    builder: (bctx) => OutlinedButton.icon(onPressed: () => shareInvite(bctx, engine), icon: const Icon(Icons.ios_share_rounded, size: 18), label: const Text('Share link')),
                  ),
                ),
              ]),
              const SizedBox(height: 10),
              Text('Far away? Share a link. When they open it, their device shows up here.', style: geist(13, color: K.muted, height: 1.4)),
            ]),
          ),
          if (offline.isNotEmpty) ...[
            const SizedBox(height: 22),
            Text('Offline now', style: geist(13.5, weight: FontWeight.w600, color: K.muted)),
            const SizedBox(height: 2),
            for (final d in offline)
              _DeviceRow(key: ValueKey(d.code), name: d.name, sub: 'Sends when it comes online', online: false, onTap: () => Navigator.pop(context, d.code)),
          ],
        ]);
      }),
    );
  }
}

/// Rings around you, like a sonar. Devices sit on the rings; tapping one picks it. The rings pulse outward while
/// searching, and stay still when reduced motion is on.
class _Radar extends StatefulWidget {
  const _Radar({required this.me, required this.spots, required this.onPick});
  final String me;
  final List<_Spot> spots;
  final ValueChanged<String> onPick;
  @override
  State<_Radar> createState() => _RadarState();
}

class _RadarState extends State<_Radar> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 2600));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _c.stop();
    } else if (!_c.isAnimating) {
      _c.repeat();
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(builder: (context, box) {
      final size = math.min(box.maxWidth, 340.0);
      final c = size / 2;
      final spots = widget.spots;
      return Center(
        child: SizedBox(
          width: size,
          height: size,
          child: Stack(clipBehavior: Clip.none, children: [
            Positioned.fill(child: RepaintBoundary(child: CustomPaint(painter: _RingsPainter(_c)))),
            Positioned(left: c - 32, top: c - 32, child: _Me(widget.me)),
            for (var i = 0; i < spots.length; i++)
              () {
                // Inner ring holds the first three, outer ring the rest, spread evenly and offset so they never line up.
                final inner = i < 3;
                final ringCount = inner ? math.min(spots.length, 3) : spots.length - 3;
                final k = inner ? i : i - 3;
                final angle = -math.pi / 2 + (2 * math.pi * k / ringCount) + (inner ? 0.35 : 0.0);
                final r = size * (inner ? 0.27 : 0.43);
                final s = spots[i];
                return Positioned(
                  key: ValueKey(s.code),
                  left: c + r * math.cos(angle) - 40,
                  top: c + r * math.sin(angle) - 30,
                  child: _SpotButton(spot: s, onTap: () => widget.onPick(s.code)),
                );
              }(),
          ]),
        ),
      );
    });
  }
}

class _RingsPainter extends CustomPainter {
  _RingsPainter(this.anim) : super(repaint: anim);
  final Animation<double> anim;
  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final max = size.width / 2;
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1
      ..color = K.violet.withValues(alpha: 0.14);
    for (final f in [0.27, 0.43]) {
      canvas.drawCircle(c, size.width * f, line);
    }
    canvas.drawCircle(c, max * 0.98, line..color = K.violet.withValues(alpha: 0.08));
    // Two soft waves travel outward and fade.
    for (final offset in [0.0, 0.5]) {
      final t = (anim.value + offset) % 1.0;
      final r = 34 + (max - 34) * Curves.easeOut.transform(t);
      canvas.drawCircle(c, r, Paint()..color = K.violet.withValues(alpha: 0.10 * (1 - t)));
    }
  }

  @override
  bool shouldRepaint(_RingsPainter old) => false;
}

class _Me extends StatelessWidget {
  const _Me(this.name);
  final String name;
  @override
  Widget build(BuildContext context) => Container(
        width: 64,
        height: 64,
        decoration: const BoxDecoration(
          shape: BoxShape.circle,
          gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF7A5CFF), K.violetDeep]),
          boxShadow: [BoxShadow(color: Color(0x554A2BD0), blurRadius: 20, offset: Offset(0, 8), spreadRadius: -4)],
        ),
        alignment: Alignment.center,
        child: Semantics(label: 'You, $name', child: Text(name.trim().isEmpty ? '?' : name.trim().characters.first.toUpperCase(), style: geist(24, weight: FontWeight.w700, color: Colors.white))),
      );
}

class _SpotButton extends StatelessWidget {
  const _SpotButton({required this.spot, required this.onTap});
  final _Spot spot;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: 'Send to ${spot.name}',
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(16),
          child: SizedBox(
            width: 80,
            child: Column(children: [
              Container(
                decoration: const BoxDecoration(shape: BoxShape.circle, boxShadow: K.shadow),
                child: Avatar(spot.name, size: 48, online: true),
              ),
              const SizedBox(height: 4),
              Text(spot.name, maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: geist(12.5, weight: FontWeight.w600)),
            ]),
          ),
        ),
      );
}

class _DeviceRow extends StatelessWidget {
  const _DeviceRow({super.key, required this.name, required this.sub, required this.online, required this.onTap});
  final String name, sub;
  final bool online;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => ListTile(
        contentPadding: EdgeInsets.zero,
        onTap: onTap,
        leading: Avatar(name, size: 44, online: online),
        title: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(15.5, weight: FontWeight.w600)),
        subtitle: Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(13, color: K.muted)),
        trailing: const Icon(Icons.chevron_right_rounded, color: K.muted),
      );
}

/// Full-screen camera that returns the first DropKiwi code it sees.
class ScanScreen extends StatefulWidget {
  const ScanScreen({super.key});
  @override
  State<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends State<ScanScreen> {
  final _ctrl = MobileScannerController(formats: const [BarcodeFormat.qrCode]);
  bool _done = false;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  void _onDetect(BarcodeCapture cap) {
    if (_done) return;
    for (final b in cap.barcodes) {
      final text = b.rawValue;
      if (text != null && normalizeCode(text) != null) {
        _done = true;
        HapticFeedback.mediumImpact();
        Navigator.pop(context, text);
        return;
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: K.ink,
      appBar: AppBar(backgroundColor: Colors.transparent, foregroundColor: Colors.white, title: const Text('Scan the QR code')),
      extendBodyBehindAppBar: true,
      body: Stack(fit: StackFit.expand, children: [
        MobileScanner(
          controller: _ctrl,
          onDetect: _onDetect,
          errorBuilder: (context, error) => Center(
            child: Padding(
              padding: const EdgeInsets.all(32),
              child: Text(
                error.errorCode == MobileScannerErrorCode.permissionDenied ? 'Allow camera access for DropKiwi in Settings, or type the code instead.' : 'The camera could not start. Type the code instead.',
                textAlign: TextAlign.center,
                style: geist(16, color: Colors.white, height: 1.45),
              ),
            ),
          ),
        ),
        // The frame shows where to hold the code.
        Center(
          child: Container(
            width: 250,
            height: 250,
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(32), border: Border.all(color: Colors.white, width: 3)),
          ),
        ),
        Positioned(
          left: 24,
          right: 24,
          bottom: 48,
          child: SafeArea(
            child: Text('On the other device, open DropKiwi and tap Receive.', textAlign: TextAlign.center, style: geist(15, color: Colors.white.withValues(alpha: 0.85))),
          ),
        ),
      ]),
    );
  }
}

