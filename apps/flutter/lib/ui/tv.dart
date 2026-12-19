import 'package:flutter/material.dart';

import '../app.dart';
import '../core/models.dart';
import 'common.dart';
import 'live.dart';
import 'profile.dart';
import 'receive.dart';
import 'send.dart';
import 'theme.dart';

/// Android TV and Google TV: receiving first. QR code on the left, what is coming in on the right, all reachable
/// with the remote's D-pad.
class TvHome extends StatelessWidget {
  const TvHome({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: FocusTraversalGroup(
        child: EngineBuilder(builder: (context, engine) {
          final incoming = engine.transfers.values.where((t) => t.direction == Direction.incoming).toList()
            ..sort((a, b) {
              final af = a.finished ? 1 : 0, bf = b.finished ? 1 : 0;
              return af != bf ? af - bf : b.createdAt.compareTo(a.createdAt);
            });
          final live = focusTransfer(engine, Direction.incoming);
          return Padding(
            // TV overscan: keep everything 5% in from the edges.
            padding: const EdgeInsets.symmetric(horizontal: 56, vertical: 32),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                const Wordmark(size: 26),
                const Spacer(),
                OutlinedButton.icon(
                  onPressed: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const SendScreen())),
                  icon: const Icon(Icons.arrow_upward_rounded),
                  label: const Text('Send'),
                ),
                const SizedBox(width: 12),
                OutlinedButton.icon(onPressed: () => showProfile(context), icon: const Icon(Icons.person_outline_rounded), label: Text(engine.deviceName)),
              ]),
              const SizedBox(height: 28),
              Expanded(
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Panel(
                    padding: const EdgeInsets.all(28),
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      Text('Scan to send to this TV', style: geist(22, weight: FontWeight.w600, tracking: -0.4)),
                      const SizedBox(height: 18),
                      LayoutBuilder(builder: (context, c) {
                        final h = MediaQuery.sizeOf(context).height;
                        return ReceiveQr(engine: engine, size: (h * 0.42).clamp(180, 340).toDouble());
                      }),
                      const SizedBox(height: 18),
                      CodeText(engine.me.code, size: 30),
                      const SizedBox(height: 8),
                      MeStatusChip(engine.me),
                    ]),
                  ),
                  const SizedBox(width: 40),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('Coming in', style: geist(28, weight: FontWeight.w600, tracking: -0.6)),
                      const SizedBox(height: 16),
                      if (live != null) ...[LiveTransferCard(live, key: ValueKey(live.id)), const SizedBox(height: 16)],
                      Expanded(
                        child: incoming.where((t) => t.id != live?.id).isEmpty
                            ? (live != null
                                ? const SizedBox()
                                // Sized to read from the sofa.
                                : Container(
                                    width: double.infinity,
                                    decoration: BoxDecoration(borderRadius: BorderRadius.circular(28), border: Border.all(color: K.line, width: 2)),
                                    alignment: Alignment.center,
                                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                                      Container(
                                        width: 84,
                                        height: 84,
                                        decoration: const BoxDecoration(color: K.violetSoft, shape: BoxShape.circle),
                                        child: const Icon(Icons.download_rounded, size: 40, color: K.violetDeep),
                                      ),
                                      const SizedBox(height: 18),
                                      Text('Ready to receive', style: geist(26, weight: FontWeight.w600, tracking: -0.5)),
                                      const SizedBox(height: 8),
                                      Text('On your phone, open DropKiwi, tap Send and scan this code.', textAlign: TextAlign.center, style: geist(18, color: K.muted, height: 1.4)),
                                    ]),
                                  ))
                            : ListView(children: [
                                for (final t in incoming)
                                  if (t.id != live?.id) _Focusable(key: ValueKey(t.id), child: TransferTile(t)),
                              ]),
                      ),
                    ]),
                  ),
                ]),
              ),
            ]),
          );
        }),
      ),
    );
  }
}

/// Lets the remote land on a row and shows where focus is.
class _Focusable extends StatefulWidget {
  const _Focusable({super.key, required this.child});
  final Widget child;
  @override
  State<_Focusable> createState() => _FocusableState();
}

class _FocusableState extends State<_Focusable> {
  bool _focused = false;
  @override
  Widget build(BuildContext context) => Focus(
        onFocusChange: (f) => setState(() => _focused = f),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 120),
          margin: const EdgeInsets.only(bottom: 6),
          padding: const EdgeInsets.symmetric(horizontal: 14),
          decoration: BoxDecoration(
            color: _focused ? K.surface : Colors.transparent,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: _focused ? K.violet : Colors.transparent, width: 2),
          ),
          child: widget.child,
        ),
      );
}
