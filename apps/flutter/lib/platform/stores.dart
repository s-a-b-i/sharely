import 'package:shared_preferences/shared_preferences.dart';

import '../core/ports.dart';

/// Settings, code, name and saved devices. The keys match what the engine reads.
class PrefsStore implements KeyValue {
  PrefsStore(this._p);
  final SharedPreferences _p;
  static Future<PrefsStore> open() async => PrefsStore(await SharedPreferences.getInstance());

  @override
  String? get(String key) => _p.getString('dropkiwi.$key');
  @override
  Future<void> set(String key, String value) => _p.setString('dropkiwi.$key', value);
}
