import 'package:flutter/material.dart';

import '../app.dart';
import '../core/engine.dart';
import '../core/safe.dart';
import 'common.dart';
import 'theme.dart';

Future<void> showProfile(BuildContext context) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => const _ProfileSheet(),
    );

/// Your profile: the name other devices see, your code, saved devices and connection settings.
class _ProfileSheet extends StatefulWidget {
  const _ProfileSheet();
  @override
  State<_ProfileSheet> createState() => _ProfileSheetState();
}

class _ProfileSheetState extends State<_ProfileSheet> {
  final _name = TextEditingController();
  Engine? _engineOrNull;
  Engine get _engine => _engineOrNull!;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Runs again whenever the keyboard opens (MediaQuery changes): set up only once.
    if (_engineOrNull != null) return;
    _engineOrNull = AppScope.engineOf(context);
    _name.text = _engine.me.name;
  }

  @override
  void dispose() {
    _saveName();
    _name.dispose();
    super.dispose();
  }

  void _saveName() {
    final n = _name.text.trim();
    if (n.isNotEmpty && n != _engine.me.name) _engine.setName(n.length > 40 ? n.substring(0, 40) : n);
  }

  Future<void> _newCode() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Get a new code?'),
        content: const Text('Devices that saved your current code will no longer reach this one. They need to scan your new code.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep this code')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('New code')),
        ],
      ),
    );
    if (ok == true) await _engine.newDeviceCode();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: EngineBuilder(builder: (context, engine) {
        final saved = engine.devices.values.where((d) => d.paired).toList();
        return ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(20, 0, 20, 28), children: [
          Row(children: [
            Avatar(engine.deviceName, size: 56),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Your profile', style: Theme.of(context).textTheme.headlineSmall),
                const SizedBox(height: 2),
                MeStatusChip(engine.me),
              ]),
            ),
          ]),
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.symmetric(vertical: 14),
            decoration: BoxDecoration(color: K.surface, borderRadius: BorderRadius.circular(20), border: Border.all(color: K.line)),
            child: Row(children: [
              _Stat(value: formatBytes(engine.stats.sentBytes), label: 'Sent'),
              Container(width: 1, height: 34, color: K.line),
              _Stat(value: formatBytes(engine.stats.receivedBytes), label: 'Received'),
              Container(width: 1, height: 34, color: K.line),
              _Stat(value: '${saved.length}', label: saved.length == 1 ? 'Device' : 'Devices'),
            ]),
          ),
          const SizedBox(height: 22),
          Text('Your name', style: geist(13.5, weight: FontWeight.w600)),
          const SizedBox(height: 8),
          TextField(
            controller: _name,
            maxLength: 40,
            textCapitalization: TextCapitalization.words,
            decoration: const InputDecoration(counterText: '', helperText: 'Other devices see this name.'),
            onSubmitted: (_) => _saveName(),
            onTapOutside: (_) {
              _saveName();
              FocusScope.of(context).unfocus();
            },
          ),
          const SizedBox(height: 20),
          Text('Your code', style: geist(13.5, weight: FontWeight.w600)),
          const SizedBox(height: 6),
          Row(children: [
            CodeText(engine.me.code, size: 22),
            const Spacer(),
            TextButton(onPressed: _newCode, child: const Text('New code')),
          ]),
          const SizedBox(height: 18),
          Text('Saved devices', style: geist(13.5, weight: FontWeight.w600)),
          if (saved.isEmpty)
            Padding(padding: const EdgeInsets.only(top: 6), child: Text('Devices you connect to are saved here.', style: geist(14, color: K.muted)))
          else
            for (final d in saved)
              ListTile(
                key: ValueKey(d.code),
                contentPadding: EdgeInsets.zero,
                leading: Avatar(d.name, size: 40, online: d.online),
                title: Text(d.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(15, weight: FontWeight.w600)),
                subtitle: Text(d.online ? 'Online' : 'Offline', style: geist(13, color: K.muted)),
                trailing: IconButton(tooltip: 'Forget ${d.name}', onPressed: () => engine.removeDevice(d.code), icon: const Icon(Icons.delete_outline_rounded, color: K.muted)),
              ),
          const SizedBox(height: 10),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: engine.settings.autoAccept,
            onChanged: (v) => engine.updateSettings((s) => s.autoAccept = v),
            title: Text('Accept from saved devices', style: geist(15, weight: FontWeight.w500)),
            subtitle: Text('Files from devices you saved start without asking.', style: geist(13, color: K.muted)),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: engine.settings.discoverable,
            onChanged: (v) => engine.updateSettings((s) => s.discoverable = v),
            title: Text('Show me to nearby devices', style: geist(15, weight: FontWeight.w500)),
            subtitle: Text('Others on the same Wi-Fi see your name.', style: geist(13, color: K.muted)),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            onTap: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const AdvancedScreen())),
            title: Text('Advanced', style: geist(15, weight: FontWeight.w500)),
            subtitle: Text('Your own connection server', style: geist(13, color: K.muted)),
            trailing: const Icon(Icons.chevron_right_rounded, color: K.muted),
          ),
        ]);
      }),
    );
  }
}

/// Only needed by people who run their own PeerJS and TURN servers. Same fields as the website's Advanced sheet.
class AdvancedScreen extends StatefulWidget {
  const AdvancedScreen({super.key});
  @override
  State<AdvancedScreen> createState() => _AdvancedScreenState();
}

class _AdvancedScreenState extends State<AdvancedScreen> {
  final _site = TextEditingController();
  final _host = TextEditingController();
  final _port = TextEditingController();
  final _path = TextEditingController();
  final _key = TextEditingController();
  final _ice = TextEditingController();
  bool _secure = true;
  bool _loaded = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_loaded) return;
    _loaded = true;
    final s = AppScope.engineOf(context).settings;
    _site.text = s.site;
    _host.text = s.signalHost;
    _port.text = '${s.signalPort}';
    _path.text = s.signalPath;
    _key.text = s.signalKey;
    _ice.text = s.iceServers;
    _secure = s.signalSecure;
  }

  @override
  void dispose() {
    for (final c in [_site, _host, _port, _path, _key, _ice]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final port = int.tryParse(_port.text.trim());
    if (port == null || port < 1 || port > 65535) {
      toast('The port is a number from 1 to 65535');
      return;
    }
    final engine = AppScope.engineOf(context);
    await engine.updateSettings((s) {
      s.site = _site.text.trim();
      s.signalHost = _host.text.trim();
      s.signalPort = port;
      s.signalPath = _path.text.trim().isEmpty ? '/' : _path.text.trim();
      s.signalKey = _key.text.trim().isEmpty ? 'peerjs' : _key.text.trim();
      s.signalSecure = _secure;
      s.iceServers = _ice.text.trim();
    });
    toast('Saved. Reconnecting…');
    await engine.reconnect();
    if (mounted) Navigator.pop(context);
  }

  Widget _field(String label, TextEditingController c, {String? helper, TextInputType? type, int lines = 1}) => Padding(
        padding: const EdgeInsets.only(bottom: 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: geist(13.5, weight: FontWeight.w600)),
          const SizedBox(height: 8),
          TextField(controller: c, keyboardType: type, maxLines: lines, autocorrect: false, decoration: InputDecoration(helperText: helper, helperMaxLines: 2)),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Advanced')),
      body: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 32), children: [
        Text('Only needed if you run your own servers. Leave empty to use the defaults.', style: geist(14.5, color: K.muted, height: 1.45)),
        const SizedBox(height: 20),
        _field('Website for invite links', _site, helper: 'Empty uses share-ly.netlify.app', type: TextInputType.url),
        _field('Connection server', _host, helper: 'Empty uses the public PeerJS server', type: TextInputType.url),
        Row(children: [
          Expanded(child: _field('Port', _port, type: TextInputType.number)),
          const SizedBox(width: 12),
          Expanded(child: _field('Path', _path)),
        ]),
        _field('Key', _key),
        SwitchListTile(contentPadding: EdgeInsets.zero, value: _secure, onChanged: (v) => setState(() => _secure = v), title: Text('Secure connection (wss)', style: geist(15, weight: FontWeight.w500))),
        const SizedBox(height: 8),
        _field('ICE servers (JSON)', _ice, helper: 'For your own TURN server. Empty uses public STUN servers.', lines: 3),
        FilledButton(onPressed: _save, child: const Text('Save')),
      ]),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.value, required this.label});
  final String value, label;
  @override
  Widget build(BuildContext context) => Expanded(
        child: Column(children: [
          Text(value, maxLines: 1, style: geist(19, weight: FontWeight.w600, tracking: -0.5)),
          const SizedBox(height: 2),
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: geist(12.5, color: K.muted)),
        ]),
      );
}
