import 'package:flutter/material.dart';

import '../app.dart';
import '../core/models.dart';
import 'common.dart';
import 'live.dart';
import 'profile.dart';
import 'receive.dart';
import 'send.dart';
import 'theme.dart';

/// Phones and tablets: two big actions, Send and Receive, with your profile and recent transfers.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => HomeScreenState();
}

class HomeScreenState extends State<HomeScreen> {
  /// An invite link was opened: go straight to choosing what to send to that device.
  void openSendTo(String code) {
    Navigator.of(context).popUntil((r) => r.isFirst);
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SendScreen(target: code)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: EngineBuilder(builder: (context, engine) {
          final recent = engine.transfers.values.where((t) => t.finished).toList()..sort((a, b) => (b.finishedAt ?? 0).compareTo(a.finishedAt ?? 0));
          final live = [focusTransfer(engine, Direction.incoming), focusTransfer(engine, Direction.outgoing)].whereType<Transfer>().where((t) => !t.finished).firstOrNull;
          final saved = engine.devices.values.where((d) => d.paired).toList()..sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0));
          return CustomScrollView(slivers: [
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              sliver: SliverToBoxAdapter(
                child: Row(children: [
                  const Wordmark(size: 21),
                  const Spacer(),
                  Tooltip(
                    message: 'Your profile',
                    child: InkResponse(
                      radius: 28,
                      onTap: () => showProfile(context),
                      child: Avatar(engine.deviceName, size: 42, online: engine.me.status == MeStatus.online),
                    ),
                  ),
                ]),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 28, 20, 0),
              sliver: SliverToBoxAdapter(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Hi, ${engine.deviceName}', maxLines: 2, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.displaySmall),
                  const SizedBox(height: 6),
                  Text('Send to your phone, computer or TV. Nothing is uploaded.', style: geist(15.5, color: K.muted, height: 1.4)),
                ]),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
              sliver: SliverToBoxAdapter(
                child: Row(children: [
                  Expanded(
                    child: _BigAction(
                      label: 'Send',
                      hint: 'Apps, photos, files',
                      icon: Icons.arrow_upward_rounded,
                      filled: true,
                      onTap: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const SendScreen())),
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: _BigAction(
                      label: 'Receive',
                      hint: 'Show your QR code',
                      icon: Icons.arrow_downward_rounded,
                      onTap: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const ReceiveScreen())),
                    ),
                  ),
                ]),
              ),
            ),
            if (live != null)
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
                sliver: SliverToBoxAdapter(
                  child: GestureDetector(
                    onTap: () => Navigator.push(
                      context,
                      MaterialPageRoute<void>(builder: (_) => live.direction == Direction.incoming ? const ReceiveScreen() : const SendingScreen()),
                    ),
                    child: LiveTransferCard(live, key: ValueKey(live.id)),
                  ),
                ),
              ),
            if (saved.isNotEmpty)
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 30, 0, 0),
                sliver: SliverToBoxAdapter(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Send again', style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 12),
                    SizedBox(
                      height: 96,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        padding: const EdgeInsets.only(right: 20),
                        itemCount: saved.length,
                        separatorBuilder: (_, _) => const SizedBox(width: 10),
                        itemBuilder: (context, i) {
                          final d = saved[i];
                          return SizedBox(
                            key: ValueKey(d.code),
                            width: 84,
                            child: InkWell(
                              borderRadius: BorderRadius.circular(18),
                              onTap: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => SendScreen(target: d.code))),
                              child: Column(children: [
                                const SizedBox(height: 6),
                                Avatar(d.name, size: 52, online: d.online),
                                const SizedBox(height: 8),
                                Text(d.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(13, weight: FontWeight.w500)),
                              ]),
                            ),
                          );
                        },
                      ),
                    ),
                  ]),
                ),
              ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 26, 20, 8),
              sliver: SliverToBoxAdapter(child: Text('Recent', style: Theme.of(context).textTheme.titleMedium)),
            ),
            if (recent.isEmpty)
              const SliverToBoxAdapter(
                child: EmptyNote(icon: Icons.swap_vert_rounded, title: 'Nothing sent or received yet', body: 'Tap Send on one device and Receive on the other.'),
              )
            else
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
                sliver: SliverList.builder(itemCount: recent.length.clamp(0, 30), itemBuilder: (_, i) => TransferTile(recent[i], key: ValueKey(recent[i].id))),
              ),
          ]);
        }),
      ),
    );
  }
}

class _BigAction extends StatelessWidget {
  const _BigAction({required this.label, required this.hint, required this.icon, required this.onTap, this.filled = false});
  final String label, hint;
  final IconData icon;
  final VoidCallback onTap;
  final bool filled;

  @override
  Widget build(BuildContext context) {
    final fg = filled ? Colors.white : K.ink;
    return Semantics(
      button: true,
      label: '$label. $hint',
      // Shadow on an outer box, ink on the clipped Material: the shadow follows the rounded corners.
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(28),
          boxShadow: filled ? const [BoxShadow(color: Color(0x556C4CF5), blurRadius: 30, offset: Offset(0, 14), spreadRadius: -10)] : K.shadow,
        ),
        child: Material(
          color: filled ? K.violet : K.surface,
          borderRadius: BorderRadius.circular(28),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: Container(
              height: 168,
              padding: const EdgeInsets.all(18),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Container(
                  width: 46,
                  height: 46,
                  decoration: BoxDecoration(color: filled ? Colors.white.withValues(alpha: 0.18) : K.violetSoft, shape: BoxShape.circle),
                  child: Icon(icon, color: filled ? Colors.white : K.violetDeep),
                ),
                const Spacer(),
                Text(label, style: geist(24, weight: FontWeight.w600, color: fg, tracking: -0.7)),
                const SizedBox(height: 2),
                Text(hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(13.5, color: filled ? Colors.white.withValues(alpha: 0.78) : K.muted)),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
