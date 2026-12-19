import 'package:flutter/material.dart';

import '../app.dart';
import '../core/models.dart';
import 'common.dart';
import 'receive.dart';
import 'theme.dart';

/// Wear OS: receiving only. The code and a small QR code, then the latest incoming transfers below.
/// Padding keeps content inside a round screen.
class WatchHome extends StatelessWidget {
  const WatchHome({super.key});

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final inset = size.shortestSide * 0.12;
    return Scaffold(
      body: EngineBuilder(builder: (context, engine) {
        final incoming = engine.transfers.values.where((t) => t.direction == Direction.incoming).toList()..sort((a, b) => b.createdAt.compareTo(a.createdAt));
        return ListView(padding: EdgeInsets.fromLTRB(inset, inset, inset, inset * 1.5), children: [
          const Center(child: Kiwi(size: 22)),
          const SizedBox(height: 6),
          Center(child: ReceiveQr(engine: engine, size: size.shortestSide * 0.5)),
          const SizedBox(height: 8),
          Center(child: FittedBox(child: CodeText(engine.me.code, size: 16))),
          const SizedBox(height: 4),
          Center(child: MeStatusChip(engine.me)),
          const SizedBox(height: 10),
          if (incoming.isEmpty)
            Text('Scan with your phone to send here.', textAlign: TextAlign.center, style: geist(12.5, color: K.muted, height: 1.35))
          else
            for (final t in incoming.take(10)) _WatchRow(t, key: ValueKey(t.id)),
        ]);
      }),
    );
  }
}

class _WatchRow extends StatelessWidget {
  const _WatchRow(this.t, {super.key});
  final Transfer t;
  @override
  Widget build(BuildContext context) {
    final title = t.kind == Kind.text ? (t.text ?? '') : (t.files.length == 1 ? t.files.first.name : '${t.files.length} files');
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, maxLines: t.kind == Kind.text ? 4 : 1, overflow: TextOverflow.ellipsis, style: geist(13, weight: FontWeight.w600)),
        Text(statusLine(t), maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(11.5, color: t.status == Status.failed ? K.danger : K.muted)),
        if (!t.finished) ...[
          const SizedBox(height: 4),
          ClipRRect(borderRadius: BorderRadius.circular(3), child: LinearProgressIndicator(value: t.progress, minHeight: 4)),
        ],
      ]),
    );
  }
}
