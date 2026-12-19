import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';

import '../app.dart';
import '../core/codes.dart';
import '../core/engine.dart';
import '../core/models.dart';
import 'common.dart';
import 'live.dart';
import 'theme.dart';

/// Shares a link that opens DropKiwi on the other device (the app if installed, otherwise the website) and asks to
/// connect here. It has no one-time key, so a forwarded link still needs your OK.
Future<void> shareInvite(BuildContext context, Engine engine) async {
  final link = inviteLink(engine.site, engine.me.code);
  if (link == null) {
    toast('Set a website address in Advanced to share links');
    return;
  }
  final box = context.findRenderObject() as RenderBox?;
  try {
    await SharePlus.instance.share(ShareParams(
      text: 'Open this to send me files with DropKiwi: $link',
      subject: 'Connect on DropKiwi',
      sharePositionOrigin: box == null ? null : box.localToGlobal(Offset.zero) & box.size,
    ));
  } catch (_) {
    await Clipboard.setData(ClipboardData(text: link));
    toast('Link copied');
  }
}

/// The QR code with this device's code and a one-time key: scanning it connects without asking.
class ReceiveQr extends StatelessWidget {
  const ReceiveQr({super.key, required this.engine, this.size = 220});
  final Engine engine;
  final double size;
  @override
  Widget build(BuildContext context) {
    final code = engine.me.code;
    return Container(
      padding: EdgeInsets.all(size * 0.06),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(size * 0.1), border: Border.all(color: K.line)),
      child: code.isEmpty
          ? SizedBox.square(dimension: size, child: const Center(child: CircularProgressIndicator()))
          : QrImageView(
              data: qrText(engine.site, code, engine.me.key),
              size: size,
              padding: EdgeInsets.zero,
              eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: K.ink),
              dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: K.ink),
              semanticsLabel: 'QR code to connect to this device',
            ),
    );
  }
}

/// Receive: only what is coming in. The other device scans the code, types it, or opens the shared link.
class ReceiveScreen extends StatelessWidget {
  const ReceiveScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Receive')),
      body: EngineBuilder(builder: (context, engine) {
        final incoming = engine.transfers.values.where((t) => t.direction == Direction.incoming).toList()
          ..sort((a, b) {
            final af = a.finished ? 1 : 0, bf = b.finished ? 1 : 0;
            return af != bf ? af - bf : b.createdAt.compareTo(a.createdAt);
          });
        final width = MediaQuery.sizeOf(context).width;
        final live = focusTransfer(engine, Direction.incoming);
        return ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 32), children: [
          // While something arrives it leads the screen; the QR code stays below for the next sender.
          if (live != null) ...[LiveTransferCard(live), const SizedBox(height: 20)],
          Panel(
            padding: const EdgeInsets.fromLTRB(20, 24, 20, 20),
            child: Column(children: [
              Text('Scan with the other device', style: geist(17, weight: FontWeight.w600, tracking: -0.3)),
              const SizedBox(height: 4),
              Text('Or type the code in DropKiwi there.', style: geist(14, color: K.muted)),
              const SizedBox(height: 20),
              ReceiveQr(engine: engine, size: (width - 120).clamp(160, 260).toDouble()),
              const SizedBox(height: 18),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                CodeText(engine.me.code, size: 24),
                const SizedBox(width: 4),
                IconButton(
                  tooltip: 'Copy code',
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: formatCode(engine.me.code)));
                    toast('Code copied');
                  },
                  icon: const Icon(Icons.copy_rounded, size: 20, color: K.muted),
                ),
              ]),
              const SizedBox(height: 6),
              MeStatusChip(engine.me),
              if (engine.me.error != null && engine.me.status != MeStatus.online) ...[
                const SizedBox(height: 6),
                Text(engine.me.error!, textAlign: TextAlign.center, style: geist(13, color: K.muted)),
              ],
              const SizedBox(height: 18),
              Builder(
                builder: (bctx) => OutlinedButton.icon(
                  onPressed: () => shareInvite(bctx, engine),
                  icon: const Icon(Icons.ios_share_rounded, size: 18),
                  label: const Text('Share link'),
                ),
              ),
            ]),
          ),
          const SizedBox(height: 26),
          Text('Coming in', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 6),
          if (incoming.isEmpty)
            const EmptyNote(icon: Icons.download_rounded, title: 'Ready to receive', body: 'Files appear here as they arrive, and are saved in Downloads › DropKiwi.')
          else
            for (final t in incoming)
              if (t.id != live?.id) TransferTile(t, key: ValueKey(t.id)),
        ]);
      }),
    );
  }
}
