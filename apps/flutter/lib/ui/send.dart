// The Send drawer on phones: who gets it (every saved device in a row), and what goes (photos and videos, apps, music
// and files, picked in the drawer itself). Drag it up for the whole screen. Many files go to many devices at once.
import 'dart:async';
import 'dart:collection';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../app.dart';
import '../core/engine.dart';
import '../core/models.dart';
import '../core/safe.dart';
import '../platform/native.dart';
import 'browse.dart';
import 'design.dart';
import 'icons.dart';
import 'sheets.dart';

/// Opens the drawer with [codes] ticked; [toggle] keeps the map's ticks in step. True when something was sent.
Future<bool> openSendDrawer(BuildContext context, {required List<String> codes, required ValueChanged<String> toggle, String? only}) async {
  final c = context.c;
  final sent = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    barrierColor: Colors.black.withValues(alpha: 0.32),
    builder: (ctx) => Colorway(palette: c, child: _Drawer(codes: codes, toggle: toggle, only: only)),
  );
  return sent ?? false;
}

enum _Tab { media, apps, audio, files }

/// What is picked, by a key of its own (a photo's address, an app's name): a photo is one file, an app one or more.
typedef _Basket = LinkedHashMap<String, List<OutItem>>;

class _Drawer extends StatefulWidget {
  const _Drawer({required this.codes, required this.toggle, this.only});
  final List<String> codes;
  final ValueChanged<String> toggle;

  /// Opened for one device (a favourite on the Files screen): only it is ticked.
  final String? only;

  @override
  State<_Drawer> createState() => _DrawerState();
}

class _DrawerState extends State<_Drawer> {
  late final List<String> _codes = widget.only != null ? [widget.only!] : [...widget.codes];
  final _basket = _Basket();
  final _sheet = DraggableScrollableController();
  _Tab _tab = Native.android ? _Tab.media : _Tab.media;
  bool _sending = false;

  @override
  void dispose() {
    _sheet.dispose();
    super.dispose();
  }

  void _tick(Device d) {
    if (d.asked) {
      toast(context, 'Waiting for ${d.label} to say yes');
      return;
    }
    HapticFeedback.selectionClick();
    if (widget.only == null) widget.toggle(d.code);
    setState(() => _codes.contains(d.code) ? _codes.remove(d.code) : _codes.add(d.code));
  }

  void _put(String key, List<OutItem> items) {
    HapticFeedback.selectionClick();
    // Picking a file again in a picker keeps it; only its own cross (which hands back the same list) takes it out.
    final picked = key.startsWith('pick:') || key.startsWith('folder:');
    final off = _basket.containsKey(key) && (!picked || identical(_basket[key], items));
    setState(() => off ? _basket.remove(key) : _basket[key] = items);
  }

  void _putAll(Map<String, List<OutItem>> all, bool on) {
    setState(() {
      for (final e in all.entries) {
        on ? _basket[e.key] = e.value : _basket.remove(e.key);
      }
    });
  }

  Future<void> _send(Engine engine) async {
    if (_sending || _basket.isEmpty || _codes.isEmpty) return;
    setState(() => _sending = true);
    final to = await followMoved(context, engine, [..._codes]);
    if (!mounted) return;
    engine.sendFilesTo(to, [for (final l in _basket.values) ...l]);
    Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return EngineBuilder(builder: (context, engine) {
      final devices = engine.paired;
      // A device removed while the drawer is open is no longer ticked.
      _codes.removeWhere((code) => devices.every((d) => d.code != code));
      final files = [for (final l in _basket.values) ...l];
      final bytes = files.fold<int>(0, (a, i) => a + i.size);
      return DraggableScrollableSheet(
        controller: _sheet,
        expand: false,
        initialChildSize: 0.72,
        minChildSize: 0.4,
        maxChildSize: 1,
        snap: true,
        snapSizes: const [0.72],
        builder: (context, scroll) => DecoratedBox(
          decoration: BoxDecoration(color: c.page, borderRadius: const BorderRadius.vertical(top: Radius.circular(32))),
          child: Stack(children: [
            CustomScrollView(controller: scroll, slivers: [
              SliverToBoxAdapter(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Center(child: Container(width: 36, height: 4, margin: const EdgeInsets.only(top: 10, bottom: 14), decoration: BoxDecoration(color: c.edge, borderRadius: BorderRadius.circular(2)))),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(22, 0, 16, 10),
                    child: Row(children: [
                      Expanded(child: Text('Devices', style: Txt.heading.copyWith(color: c.text))),
                      _SmallPill(text: 'Add device', icon: Ico.Plus, onTap: () => openConnectSheet(context)),
                    ]),
                  ),
                  SizedBox(
                    height: 112,
                    child: devices.isEmpty
                        ? Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 22),
                            child: Align(
                              alignment: Alignment.centerLeft,
                              child: Text('No devices yet. Add one with its code or QR code.', style: Txt.body.copyWith(color: c.muted)),
                            ),
                          )
                        : ListView.separated(
                            scrollDirection: Axis.horizontal,
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            itemCount: devices.length,
                            separatorBuilder: (_, _) => const SizedBox(width: 6),
                            itemBuilder: (context, i) {
                              final d = devices[i];
                              return DeviceBubble(
                                device: d,
                                picked: _codes.contains(d.code),
                                onTap: () => _tick(d),
                                onHold: () => openDeviceMenu(context, d),
                              );
                            },
                          ),
                  ),
                ]),
              ),
              SliverPersistentHeader(pinned: true, delegate: _TabsBar(tab: _tab, page: c.page, onTab: (t) => setState(() => _tab = t))),
              ...switch (_tab) {
                _Tab.media => [_MediaTab(basket: _basket, put: _put, putAll: _putAll)],
                _Tab.apps => [_AppsTab(basket: _basket, put: _put)],
                _Tab.audio => [_AudioTab(basket: _basket, put: _put)],
                _Tab.files => [_FilesTab(basket: _basket, put: _put, codes: _codes)],
              },
              // Room for the bar below, so the last row can be scrolled above it.
              const SliverToBoxAdapter(child: SizedBox(height: 120)),
            ]),
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: _SendBar(
                files: files.length,
                bytes: bytes,
                devices: _codes.length,
                sending: _sending,
                onClear: () => setState(_basket.clear),
                onSend: () => _send(engine),
              ),
            ),
          ]),
        ),
      );
    });
  }
}

// ---------- devices ----------

/// A saved device as a round icon with its name: tap to tick it, hold for its options. A dot pulses while it is
/// connected; a favourite has a star by its name.
class DeviceBubble extends StatefulWidget {
  const DeviceBubble({super.key, required this.device, required this.picked, required this.onTap, required this.onHold, this.size = 64});
  final Device device;
  final bool picked;
  final VoidCallback onTap, onHold;
  final double size;

  @override
  State<DeviceBubble> createState() => _DeviceBubbleState();
}

class _DeviceBubbleState extends State<DeviceBubble> with SingleTickerProviderStateMixin {
  late final _pulse = AnimationController(vsync: this, duration: const Duration(milliseconds: 1600));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(DeviceBubble old) {
    super.didUpdateWidget(old);
    _sync();
  }

  void _sync() {
    final on = widget.device.linked && !context.still;
    if (on && !_pulse.isAnimating) _pulse.repeat();
    if (!on && _pulse.isAnimating) _pulse.stop();
  }

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final d = widget.device;
    final s = widget.size;
    final picked = widget.picked;
    final status = d.linked ? 'connected' : (d.asked ? 'waiting for a yes' : 'not connected');
    return Semantics(
      button: true,
      selected: picked,
      label: '${d.label}, $status${d.favourite ? ', favourite' : ''}',
      hint: 'Hold for options',
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: widget.onTap,
        onLongPress: () {
          HapticFeedback.mediumImpact();
          widget.onHold();
        },
        child: SizedBox(
          width: s + 18,
          child: Column(children: [
            const SizedBox(height: 4),
            SizedBox.square(
              dimension: s + 6,
              child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
                AnimatedContainer(
                  duration: context.still ? Duration.zero : const Duration(milliseconds: 180),
                  curve: Curves.easeOut,
                  width: s,
                  height: s,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: picked ? violet : c.surface,
                    border: Border.all(color: picked ? violet : c.edge, width: 1.5),
                  ),
                  alignment: Alignment.center,
                  child: Opacity(
                    opacity: d.linked || picked ? 1 : 0.55,
                    child: Icon24(deviceIcon(d.platform), size: s * 0.42, color: picked ? Colors.white : c.text),
                  ),
                ),
                // Connected: a green dot with a ring that keeps spreading. Waiting for a yes: an amber dot.
                if (d.linked || d.asked)
                  Positioned(
                    top: 1,
                    right: 1,
                    child: AnimatedBuilder(
                      animation: _pulse,
                      builder: (context, _) {
                        final t = _pulse.value;
                        final dot = d.linked ? c.ok : c.warn;
                        return SizedBox.square(
                          dimension: 16,
                          child: Stack(alignment: Alignment.center, clipBehavior: Clip.none, children: [
                            if (_pulse.isAnimating)
                              Container(
                                width: 14 + 14 * t,
                                height: 14 + 14 * t,
                                decoration: BoxDecoration(shape: BoxShape.circle, color: dot.withValues(alpha: 0.35 * (1 - t))),
                              ),
                            Container(
                              width: 14,
                              height: 14,
                              decoration: BoxDecoration(shape: BoxShape.circle, color: dot, border: Border.all(color: c.page, width: 2.5)),
                            ),
                          ]),
                        );
                      },
                    ),
                  ),
                // Ticked: a check below on the right.
                Positioned(
                  bottom: 0,
                  right: 0,
                  child: AnimatedScale(
                    scale: picked ? 1 : 0.6,
                    duration: context.still ? Duration.zero : const Duration(milliseconds: 160),
                    curve: Curves.easeOut,
                    child: AnimatedOpacity(
                      opacity: picked ? 1 : 0,
                      duration: context.still ? Duration.zero : const Duration(milliseconds: 120),
                      child: Container(
                        width: 22,
                        height: 22,
                        decoration: BoxDecoration(shape: BoxShape.circle, color: c.surface, border: Border.all(color: violet, width: 2)),
                        alignment: Alignment.center,
                        child: const Icon24(Ico.Check, size: 13, color: violet),
                      ),
                    ),
                  ),
                ),
              ]),
            ),
            const SizedBox(height: 6),
            Row(mainAxisSize: MainAxisSize.min, children: [
              if (d.favourite) ...[Icon24(Ico.Star, size: 11, color: c.warn), const SizedBox(width: 3)],
              Flexible(
                child: Text(
                  d.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: withWeight(Txt.small, picked ? 700 : 600).copyWith(color: picked ? c.text : c.muted, fontSize: 12.5),
                ),
              ),
            ]),
          ]),
        ),
      ),
    );
  }
}

/// What can be done with one device, on holding it: keep it at hand, send it a note, rename it, remove it.
Future<void> openDeviceMenu(BuildContext context, Device d) => openSheet<void>(context, (_) => _DeviceMenu(d.code));

class _DeviceMenu extends StatefulWidget {
  const _DeviceMenu(this.code);
  final String code;
  @override
  State<_DeviceMenu> createState() => _DeviceMenuState();
}

class _DeviceMenuState extends State<_DeviceMenu> {
  bool _sure = false;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return EngineBuilder(builder: (context, engine) {
      final d = engine.devices[widget.code];
      if (d == null || !d.paired) {
        return Padding(padding: const EdgeInsets.all(24), child: Text('This device was removed.', textAlign: TextAlign.center, style: Txt.body.copyWith(color: c.muted)));
      }
      final seen = d.linked
          ? 'Connected'
          : d.link == LinkState.blocked
              ? 'Online, but the two networks block a direct connection'
              : d.link == LinkState.away
              ? 'In the background. It gets files when it is opened again'
              : d.asked
              ? 'Waiting for it to say yes'
              : (d.lastSeen > 0 ? 'Last seen ${formatAgo(d.lastSeen)}' : 'Not seen yet');
      void close() => Navigator.pop(context);
      return SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Row(children: [
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(shape: BoxShape.circle, color: c.surface, border: Border.all(color: c.edge, width: 1.5)),
              alignment: Alignment.center,
              child: Icon24(deviceIcon(d.platform), size: 23, color: c.text),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(d.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.heading.copyWith(color: c.text)),
                Text(seen, style: Txt.small.copyWith(color: d.linked ? c.ok : c.muted)),
              ]),
            ),
          ]),
          const SizedBox(height: 18),
          _MenuRow(
            icon: Ico.Star,
            text: d.favourite ? 'Remove from favourites' : 'Add to favourites',
            sub: d.favourite ? null : 'Send to it in one tap from Files',
            onTap: () {
              engine.setFavourite(d.code, !d.favourite);
              toast(context, d.favourite ? '${d.label} is a favourite' : '${d.label} is no longer a favourite');
              close();
            },
          ),
          _MenuRow(
            icon: Ico.Type,
            text: 'Send a note or link',
            enabled: !d.asked,
            onTap: () {
              final nav = Navigator.of(context)..pop();
              unawaited(openNoteSheet(nav.context, [d.code]));
            },
          ),
          _MenuRow(
            icon: Ico.Edit,
            text: 'Rename',
            onTap: () {
              final nav = Navigator.of(context)..pop();
              unawaited(openDeviceOptions(nav.context, d));
            },
          ),
          _MenuRow(
            icon: Ico.Trash,
            text: _sure ? 'Tap again to remove ${d.label}' : 'Remove device',
            sub: _sure ? 'It is forgotten here and on the other side' : null,
            danger: true,
            onTap: () {
              if (!_sure) return setState(() => _sure = true);
              engine.removeDevice(d.code);
              close();
            },
          ),
        ]),
      );
    });
  }
}

class _MenuRow extends StatelessWidget {
  const _MenuRow({required this.icon, required this.text, required this.onTap, this.sub, this.danger = false, this.enabled = true});
  final Glyph icon;
  final String text;
  final String? sub;
  final bool danger, enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final ink = danger ? c.bad : c.text;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Raised(
        face: c.surface,
        edge: c.edge,
        enabled: enabled,
        onTap: onTap,
        label: text,
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
        child: Row(children: [
          Icon24(icon, size: 21, color: ink),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text, style: Txt.item.copyWith(color: ink)),
              if (sub != null) Text(sub!, style: Txt.small.copyWith(color: c.muted)),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// A note or a link, to [codes].
Future<void> openNoteSheet(BuildContext context, List<String> codes) => openSheet<void>(context, (_) => _NoteSheet(codes));

class _NoteSheet extends StatefulWidget {
  const _NoteSheet(this.codes);
  final List<String> codes;
  @override
  State<_NoteSheet> createState() => _NoteSheetState();
}

class _NoteSheetState extends State<_NoteSheet> {
  final _text = TextEditingController();

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final engine = HopScope.of(context).engine;
    final names = [for (final code in widget.codes) engine.devices[code]?.label ?? code];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      Text('A note or link', style: Txt.heading.copyWith(color: c.text)),
      Padding(padding: const EdgeInsets.only(top: 2, bottom: 14), child: Text('To ${names.join(', ')}', style: Txt.small.copyWith(color: c.muted))),
      Field(controller: _text, hint: 'Write or paste a link or text', lines: 4, autofocus: true, onChanged: (_) => setState(() {})),
      const SizedBox(height: 14),
      Pill('Send', icon: Ico.Send, expand: true, enabled: _text.text.trim().isNotEmpty && widget.codes.isNotEmpty, onTap: () async {
        final to = await followMoved(context, engine, widget.codes);
        if (!context.mounted) return;
        engine.sendTextTo(to, _text.text);
        Navigator.pop(context);
      }),
    ]);
  }
}

// ---------- tabs ----------

class _TabsBar extends SliverPersistentHeaderDelegate {
  _TabsBar({required this.tab, required this.page, required this.onTab});
  final _Tab tab;
  final Color page;
  final ValueChanged<_Tab> onTab;

  static const _height = 58.0;

  @override
  double get minExtent => _height;
  @override
  double get maxExtent => _height;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    final c = context.c;
    final tabs = [
      (_Tab.media, 'Photos & videos'),
      if (Native.android) (_Tab.apps, 'Apps'),
      (_Tab.audio, 'Music'),
      (_Tab.files, 'Files'),
    ];
    return Container(
      color: page,
      padding: const EdgeInsets.only(top: 6, bottom: 8),
      child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
        for (final (t, name) in tabs)
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: Semantics(
              button: true,
              selected: t == tab,
              child: GestureDetector(
                onTap: () => onTab(t),
                child: AnimatedContainer(
                  duration: context.still ? Duration.zero : const Duration(milliseconds: 160),
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: t == tab ? c.text : c.surface,
                    borderRadius: BorderRadius.circular(22),
                    border: Border.all(color: t == tab ? c.text : c.edge),
                  ),
                  child: Text(name, style: withWeight(Txt.small, 700).copyWith(color: t == tab ? c.page : c.text)),
                ),
              ),
            ),
          ),
      ]),
    );
  }

  @override
  bool shouldRebuild(_TabsBar o) => o.tab != tab || o.page != page;
}

/// Asks once for the photos and music; until then, says why and offers the system picker instead.
class _Allow extends StatelessWidget {
  const _Allow({required this.what, required this.onAllow, required this.onPicker});
  final String what;
  final VoidCallback onAllow, onPicker;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 30, 24, 0),
      child: Column(children: [
        Text('See your $what here', textAlign: TextAlign.center, style: Txt.item.copyWith(color: c.text)),
        Padding(
          padding: const EdgeInsets.only(top: 4, bottom: 16),
          child: Text('Allow DropKiwi to show them, and tick as many as you like.', textAlign: TextAlign.center, style: Txt.small.copyWith(color: c.muted)),
        ),
        Pill('Allow', onTap: onAllow),
        const SizedBox(height: 6),
        LinkText('Pick with the system picker instead', onTap: onPicker),
      ]),
    );
  }
}

/// Lists read from the phone once per drawer, and pictures kept while it is open.
class _Cache {
  static final thumbs = <String, Future<Uint8List?>>{};
  static Future<Uint8List?> thumb(String uri) {
    if (thumbs.length > 600) thumbs.remove(thumbs.keys.first);
    return thumbs.putIfAbsent(uri, () => Native.mediaThumb(uri, 240));
  }

  static final icons = <String, Future<Uint8List?>>{};
  static Future<Uint8List?> icon(String package) => icons.putIfAbsent(package, () => Native.appIcon(package, 96));
}

/// A picked file's own key: two different files can have the same name and size.
String _pickKey(OutItem i) => 'pick:${switch (i) { UriItem(:final uri) => uri, PathItem(:final path) => path, _ => '${i.dir}/${i.name}:${i.size}' }}';

/// Adds what the system picker returns: on phones without the drawer's own lists (iPhone) and as a way around them.
Future<void> _pickInto(BuildContext context, String what, void Function(String, List<OutItem>) put) async {
  try {
    final list = await Native.pick(what);
    for (final i in list) {
      put(_pickKey(i), [i]);
    }
  } on PlatformException catch (e) {
    if (e.code == 'none' && Native.android && context.mounted) {
      final list = await browseToSend(context, what);
      for (final i in list) {
        put(_pickKey(i), [i]);
      }
    } else if (context.mounted) {
      toast(context, e.message ?? 'The files could not be opened');
    }
  } catch (_) {
    if (context.mounted) toast(context, 'The files could not be opened');
  }
}

// Photos and videos: newest first, a day under its own heading with "Select all".
class _MediaTab extends StatefulWidget {
  const _MediaTab({required this.basket, required this.put, required this.putAll});
  final _Basket basket;
  final void Function(String, List<OutItem>) put;
  final void Function(Map<String, List<OutItem>>, bool) putAll;
  @override
  State<_MediaTab> createState() => _MediaTabState();
}

class _MediaTabState extends State<_MediaTab> {
  static List<MediaEntry>? _kept;
  List<MediaEntry> _all = _kept ?? const [];
  bool? _allowed;
  bool _loading = false, _end = false;

  @override
  void initState() {
    super.initState();
    if (Native.android) unawaited(_start(ask: false));
  }

  Future<void> _start({required bool ask}) async {
    final ok = ask ? await Native.askMedia() : await Native.askMedia();
    if (!mounted) return;
    setState(() => _allowed = ok);
    if (!ok) return;
    // What was read before shows at once; photos taken or deleted since then change the list.
    if (_all.isNotEmpty) {
      final List<MediaEntry> now;
      try {
        now = await Native.media('visual', limit: 150);
      } catch (_) {
        return;
      }
      if (!mounted) return;
      final same = now.length <= _all.length && Iterable.generate(now.length).every((i) => now[i].uri == _all[i].uri && now[i].size == _all[i].size);
      if (same && (now.length == 150 || now.length == _all.length)) return;
      return setState(() {
        _end = now.length < 150;
        _all = _kept = now;
      });
    }
    await _more();
  }

  Future<void> _more() async {
    if (_loading || _end) return;
    setState(() => _loading = true);
    final List<MediaEntry> next;
    try {
      next = await Native.media('visual', offset: _all.length, limit: 150);
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _end = true;
        });
      }
      return;
    }
    if (!mounted) return;
    setState(() {
      _loading = false;
      _end = next.length < 150;
      _all = _kept = [..._all, ...next];
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    if (!Native.android) {
      return SliverPadding(padding: const EdgeInsets.fromLTRB(16, 6, 16, 0), sliver: SliverToBoxAdapter(child: _PickCard(text: 'Choose photos and videos', icon: Ico.Image, onTap: () => _pickInto(context, 'media', widget.put))));
    }
    if (_allowed == false) {
      return SliverToBoxAdapter(child: _Allow(what: 'photos and videos', onAllow: () => _start(ask: true), onPicker: () => _pickInto(context, 'image', widget.put)));
    }
    if (_all.isEmpty) {
      return SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.only(top: 40),
          child: Center(
            child: _loading || _allowed == null
                ? const SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 3, color: violet))
                : Text('No photos or videos on this phone', style: Txt.body.copyWith(color: c.muted)),
          ),
        ),
      );
    }
    // A day each.
    final days = <String, List<MediaEntry>>{};
    for (final m in _all) {
      days.putIfAbsent(_day(m.date), () => []).add(m);
    }
    return SliverMainAxisGroup(slivers: [
      for (final e in days.entries) ...[
        SliverToBoxAdapter(child: _DayHeader(day: e.key, items: e.value, basket: widget.basket, putAll: widget.putAll)),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 14),
          sliver: SliverGrid.builder(
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 112, mainAxisSpacing: 4, crossAxisSpacing: 4),
            itemCount: e.value.length,
            itemBuilder: (context, i) {
              final m = e.value[i];
              if (identical(m, _all.last) && !_end) WidgetsBinding.instance.addPostFrameCallback((_) => _more());
              return _Tile(entry: m, picked: widget.basket.containsKey(m.uri), onTap: () => widget.put(m.uri, [m.item]));
            },
          ),
        ),
      ],
    ]);
  }
}

String _day(int ms) {
  final d = DateTime.fromMillisecondsSinceEpoch(ms);
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final that = DateTime(d.year, d.month, d.day);
  final ago = today.difference(that).inDays;
  if (ago == 0) return 'Today';
  if (ago == 1) return 'Yesterday';
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return d.year == now.year ? '${d.day} ${months[d.month - 1]}' : '${d.day} ${months[d.month - 1]} ${d.year}';
}

class _DayHeader extends StatelessWidget {
  const _DayHeader({required this.day, required this.items, required this.basket, required this.putAll});
  final String day;
  final List<MediaEntry> items;
  final _Basket basket;
  final void Function(Map<String, List<OutItem>>, bool) putAll;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final all = items.every((m) => basket.containsKey(m.uri));
    return Padding(
      padding: const EdgeInsets.fromLTRB(22, 14, 10, 6),
      child: Row(children: [
        Expanded(child: Text(day, style: withWeight(Txt.small, 700).copyWith(color: c.text))),
        TextButton(
          onPressed: () => putAll({for (final m in items) m.uri: [m.item]}, !all),
          child: Text(all ? 'Clear' : 'Select all', style: withWeight(Txt.small, 700).copyWith(color: c.accent)),
        ),
      ]),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.entry, required this.picked, required this.onTap});
  final MediaEntry entry;
  final bool picked;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final m = entry;
    return Semantics(
      button: true,
      selected: picked,
      label: '${m.video ? 'Video' : 'Photo'} ${m.name}${m.video ? ', ${_clock(m.duration)}' : ''}',
      child: GestureDetector(
        onTap: onTap,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(10),
          child: Stack(fit: StackFit.expand, children: [
            ColoredBox(color: c.line),
            FutureBuilder<Uint8List?>(
              future: _Cache.thumb(m.uri),
              builder: (context, s) {
                final b = s.data;
                if (b == null) return const SizedBox();
                return Image.memory(b, fit: BoxFit.cover, gaplessPlayback: true, cacheWidth: 240);
              },
            ),
            if (m.video)
              Positioned(
                left: 6,
                bottom: 5,
                child: Row(children: [
                  const Icon24(Ico.Play, size: 11, color: Colors.white),
                  const SizedBox(width: 3),
                  Text(_clock(m.duration), style: withWeight(Txt.small, 700).copyWith(color: Colors.white, fontSize: 11, shadows: const [Shadow(blurRadius: 4, color: Colors.black54)])),
                ]),
              ),
            // Ticked: dimmed under a violet edge, with a check.
            AnimatedContainer(
              duration: context.still ? Duration.zero : const Duration(milliseconds: 140),
              decoration: BoxDecoration(
                color: picked ? violet.withValues(alpha: 0.22) : Colors.transparent,
                border: Border.all(color: picked ? violet : Colors.transparent, width: 3),
                borderRadius: BorderRadius.circular(10),
              ),
            ),
            Positioned(top: 6, right: 6, child: _Check(on: picked)),
          ]),
        ),
      ),
    );
  }
}

String _clock(int ms) {
  final s = (ms / 1000).round();
  final h = s ~/ 3600, m = (s % 3600) ~/ 60, r = s % 60;
  return h > 0 ? '$h:${m.toString().padLeft(2, '0')}:${r.toString().padLeft(2, '0')}' : '$m:${r.toString().padLeft(2, '0')}';
}

/// A round tick in a corner: hollow, then violet with a check.
class _Check extends StatelessWidget {
  const _Check({required this.on, this.dark = false});
  final bool on;
  final bool dark;

  @override
  Widget build(BuildContext context) {
    return AnimatedContainer(
      duration: context.still ? Duration.zero : const Duration(milliseconds: 140),
      width: 22,
      height: 22,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: on ? violet : (dark ? Colors.transparent : Colors.black.withValues(alpha: 0.18)),
        border: Border.all(color: on ? violet : (dark ? context.c.edge : Colors.white), width: 2),
      ),
      alignment: Alignment.center,
      child: on ? const Icon24(Ico.Check, size: 13, color: Colors.white) : null,
    );
  }
}

// Apps: every app someone installed, with its size. Each goes with all its parts, so the other phone can install it.
class _AppsTab extends StatefulWidget {
  const _AppsTab({required this.basket, required this.put});
  final _Basket basket;
  final void Function(String, List<OutItem>) put;
  @override
  State<_AppsTab> createState() => _AppsTabState();
}

class _AppsTabState extends State<_AppsTab> {
  static List<AppEntry>? _kept;
  List<AppEntry>? _apps = _kept;

  @override
  void initState() {
    super.initState();
    // Read every time: apps get installed, updated (their files move) and removed. The last list shows meanwhile.
    unawaited(Native.apps().then((a) {
      _kept = a;
      if (mounted) setState(() => _apps = a);
    }, onError: (Object _) {
      if (mounted) setState(() => _apps ??= const []);
    }));
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final apps = _apps;
    if (apps == null) {
      return const SliverToBoxAdapter(child: Padding(padding: EdgeInsets.only(top: 40), child: Center(child: SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 3, color: violet)))));
    }
    if (apps.isEmpty) {
      return SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.only(top: 40), child: Center(child: Text('No apps to send', style: Txt.body.copyWith(color: c.muted)))));
    }
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(12, 6, 12, 0),
      sliver: SliverGrid.builder(
        gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 96, mainAxisExtent: 128, crossAxisSpacing: 4),
        itemCount: apps.length,
        itemBuilder: (context, i) {
          final a = apps[i];
          final key = 'app:${a.package}';
          final picked = widget.basket.containsKey(key);
          return Semantics(
            button: true,
            selected: picked,
            label: '${a.name}, ${formatBytes(a.size)}',
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => widget.put(key, a.items),
              child: AnimatedContainer(
                duration: context.still ? Duration.zero : const Duration(milliseconds: 140),
                margin: const EdgeInsets.all(2),
                decoration: BoxDecoration(
                  color: picked ? violet.withValues(alpha: c.dark ? 0.22 : 0.1) : Colors.transparent,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Stack(children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(6, 12, 6, 6),
                    child: Column(children: [
                      SizedBox.square(
                        dimension: 52,
                        child: FutureBuilder<Uint8List?>(
                          future: _Cache.icon(a.package),
                          builder: (context, s) => s.data == null
                              ? DecoratedBox(decoration: BoxDecoration(color: c.line, borderRadius: BorderRadius.circular(14)))
                              : Image.memory(s.data!, gaplessPlayback: true),
                        ),
                      ),
                      const SizedBox(height: 7),
                      Text(a.name, maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: withWeight(Txt.small, 600).copyWith(color: c.text, fontSize: 12.5)),
                      Text(formatBytes(a.size), style: Txt.small.copyWith(color: c.muted, fontSize: 11.5)),
                    ]),
                  ),
                  Positioned(top: 4, right: 4, child: _Check(on: picked, dark: true)),
                ]),
              ),
            ),
          );
        },
      ),
    );
  }
}

// Music: title, artist and length, newest first.
class _AudioTab extends StatefulWidget {
  const _AudioTab({required this.basket, required this.put});
  final _Basket basket;
  final void Function(String, List<OutItem>) put;
  @override
  State<_AudioTab> createState() => _AudioTabState();
}

class _AudioTabState extends State<_AudioTab> {
  static List<MediaEntry>? _kept;
  List<MediaEntry>? _songs = _kept;
  bool? _allowed;

  @override
  void initState() {
    super.initState();
    if (Native.android) unawaited(_start());
  }

  Future<void> _start() async {
    final ok = await Native.askMedia();
    if (!mounted) return;
    setState(() => _allowed = ok);
    if (!ok) return;
    final all = <MediaEntry>[];
    // Music lists are short next to photos: read them all, in pages.
    try {
      for (var page = 0; page < 40; page++) {
        final next = await Native.media('audio', offset: all.length, limit: 200);
        all.addAll(next);
        if (next.length < 200) break;
      }
    } catch (_) {
      if (mounted) setState(() => _songs ??= const []);
      return;
    }
    _kept = all;
    if (mounted) setState(() => _songs = all);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    if (!Native.android) {
      return SliverPadding(padding: const EdgeInsets.fromLTRB(16, 6, 16, 0), sliver: SliverToBoxAdapter(child: _PickCard(text: 'Choose music', icon: Ico.Music, onTap: () => _pickInto(context, 'audio', widget.put))));
    }
    if (_allowed == false) {
      return SliverToBoxAdapter(child: _Allow(what: 'music', onAllow: _start, onPicker: () => _pickInto(context, 'audio', widget.put)));
    }
    final songs = _songs;
    if (songs == null) {
      return const SliverToBoxAdapter(child: Padding(padding: EdgeInsets.only(top: 40), child: Center(child: SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 3, color: violet)))));
    }
    if (songs.isEmpty) {
      return SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.only(top: 40), child: Center(child: Text('No music on this phone', style: Txt.body.copyWith(color: c.muted)))));
    }
    return SliverList.builder(
      itemCount: songs.length,
      itemBuilder: (context, i) {
        final m = songs[i];
        final picked = widget.basket.containsKey(m.uri);
        final title = m.name.replaceFirst(RegExp(r'\.[A-Za-z0-9]{1,5}$'), '');
        final sub = [if (m.artist != null) m.artist!, if (m.duration > 0) _clock(m.duration), formatBytes(m.size)].join(', ');
        return Semantics(
          button: true,
          selected: picked,
          label: '$title, $sub',
          child: InkWell(
            onTap: () => widget.put(m.uri, [m.item]),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 9),
              child: Row(children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(color: picked ? violet : c.surface, borderRadius: BorderRadius.circular(12), border: Border.all(color: picked ? violet : c.edge)),
                  alignment: Alignment.center,
                  child: Icon24(Ico.Music, size: 20, color: picked ? Colors.white : c.text),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(color: c.text, fontSize: 14.5)),
                    Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.small.copyWith(color: c.muted)),
                  ]),
                ),
                const SizedBox(width: 10),
                _Check(on: picked, dark: true),
              ]),
            ),
          ),
        );
      },
    );
  }
}

// Files: the phone's own storage, the system picker, a whole folder, a note. What was picked shows below.
class _FilesTab extends StatelessWidget {
  const _FilesTab({required this.basket, required this.put, required this.codes});
  final _Basket basket;
  final void Function(String, List<OutItem>) put;
  final List<String> codes;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final picked = [for (final e in basket.entries) if (e.key.startsWith('pick:') || e.key.startsWith('folder:')) e];
    Future<void> folder() async {
      try {
        final list = Native.android ? await Native.pick('folder') : await Native.pick('folder');
        if (list.isEmpty) return;
        final name = list.first.dir.split('/').first;
        put('folder:$name:${list.length}', list);
      } on PlatformException catch (e) {
        if (e.code == 'none' && Native.android && context.mounted) {
          final list = await browseToSend(context, 'folder');
          if (list.isNotEmpty) put('folder:${list.first.dir.split('/').first}:${list.length}', list);
        } else if (context.mounted) {
          toast(context, e.message ?? 'The folder could not be opened');
        }
      }
    }

    return SliverList.list(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
        child: Column(children: [
          _PickCard(text: 'Documents and other files', icon: Ico.Files, onTap: () => _pickInto(context, 'files', put)),
          _PickCard(text: 'A whole folder', icon: Ico.Folder, onTap: folder),
          if (Native.android) _PickCard(text: 'Browse the phone', icon: Ico.HardDrive, onTap: () async {
            final list = await browseToSend(context, 'files');
            for (final i in list) {
              put(_pickKey(i), [i]);
            }
          }),
          _PickCard(
            text: 'A note or link',
            icon: Ico.Type,
            onTap: () => codes.isEmpty ? toast(context, 'Tick a device first') : openNoteSheet(context, [...codes]),
          ),
        ]),
      ),
      if (picked.isNotEmpty)
        Padding(
          padding: const EdgeInsets.fromLTRB(22, 14, 22, 4),
          child: Text('Picked', style: withWeight(Txt.small, 700).copyWith(color: c.text)),
        ),
      for (final e in picked)
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 5),
          child: Row(children: [
            Icon24(e.key.startsWith('folder:') ? Ico.Folder : Ico.File, size: 20, color: c.muted),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                e.key.startsWith('folder:') ? '${e.value.first.dir.split('/').first}, ${e.value.length} files' : e.value.first.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: Txt.body.copyWith(color: c.text),
              ),
            ),
            Text(formatBytes(e.value.fold<int>(0, (a, i) => a + i.size)), style: Txt.small.copyWith(color: c.muted)),
            RoundButton(Ico.Close, 'Take out ${e.value.first.name}', size: 36, tint: c.muted, onTap: () => put(e.key, e.value)),
          ]),
        ),
    ]);
  }
}

class _PickCard extends StatelessWidget {
  const _PickCard({required this.text, required this.icon, required this.onTap});
  final String text;
  final Glyph icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Raised(
        face: c.surface,
        edge: c.edge,
        onTap: onTap,
        label: text,
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 15),
        child: Row(children: [Icon24(icon, size: 21, color: c.text), const SizedBox(width: 14), Expanded(child: Text(text, style: Txt.item.copyWith(color: c.text)))]),
      ),
    );
  }
}

// ---------- the bar ----------

/// What is picked, and the button that sends it to the ticked devices.
class _SendBar extends StatelessWidget {
  const _SendBar({required this.files, required this.bytes, required this.devices, required this.sending, required this.onClear, required this.onSend});
  final int files, bytes, devices;
  final bool sending;
  final VoidCallback onClear, onSend;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final ready = files > 0 && devices > 0 && !sending;
    final line = files == 0
        ? 'Tick what to send'
        : devices == 0
            ? 'Now tick a device above'
            : '${files == 1 ? '1 file' : '$files files'}, ${formatBytes(bytes)}';
    final label = devices > 1 ? 'Send to $devices' : 'Send';
    return Container(
      padding: EdgeInsets.fromLTRB(20, 12, 16, 12 + MediaQuery.paddingOf(context).bottom),
      decoration: BoxDecoration(color: c.surface, border: Border(top: BorderSide(color: c.line))),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text(line, maxLines: 1, overflow: TextOverflow.ellipsis, style: Txt.item.copyWith(color: c.text)),
            if (files > 0) GestureDetector(onTap: onClear, child: Text('Clear', style: withWeight(Txt.small, 700).copyWith(color: c.accent))),
          ]),
        ),
        const SizedBox(width: 12),
        Pill(label, icon: Ico.Send, height: 50, enabled: ready, onTap: onSend),
      ]),
    );
  }
}

class _SmallPill extends StatelessWidget {
  const _SmallPill({required this.text, required this.icon, required this.onTap});
  final String text;
  final Glyph icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Raised(
      face: c.surface,
      edge: c.edge,
      radius: 40,
      raise: 3,
      onTap: onTap,
      label: text,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon24(icon, size: 16, color: c.text),
        const SizedBox(width: 6),
        Text(text, style: withWeight(Txt.small, 700).copyWith(color: c.text)),
      ]),
    );
  }
}
