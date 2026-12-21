// Who shares a building on the map: devices in this device's building, devices at one place elsewhere, and the rest.
import 'package:dropkiwi/core/models.dart';
import 'package:dropkiwi/ui/city.dart';
import 'package:flutter_test/flutter_test.dart';

Star _s(String code, {bool here = false, Place? place}) => Star(code: code, name: code, platform: '', linked: true, nearby: false, here: here, place: place);

const _a = Place(38.7400, -9.1100);
const _aClose = Place(38.7405, -9.1104); // about 65 m from _a
const _b = Place(38.7600, -9.1000); // about 2.4 km from _a
List<List<String>> _codes(List<List<Star>> g) => [for (final x in g) [for (final s in x) s.code]];

void main() {
  test('no devices: nothing to place', () {
    final r = gather(const []);
    expect(r.here, isEmpty);
    expect(r.groups, isEmpty);
  });

  test('devices in this building are kept apart from the rest, in order', () {
    final r = gather([_s('A', here: true), _s('B'), _s('C', here: true)]);
    expect(r.here.map((s) => s.code), ['A', 'C']);
    expect(_codes(r.groups), [
      ['B'],
    ]);
  });

  test('devices within 150 m of each other share one building; one 2.4 km off does not', () {
    final r = gather([_s('A', place: _a), _s('B', place: _b), _s('C', place: _aClose)]);
    expect(_codes(r.groups), [
      ['A', 'C'],
      ['B'],
    ]);
  });

  test('devices with no place never share, even with each other', () {
    final r = gather([_s('A'), _s('B'), _s('C', place: _a)]);
    expect(_codes(r.groups), [
      ['A'],
      ['B'],
      ['C'],
    ]);
  });

  test('a device between two groups brings them together', () {
    const west = Place(38.7400, -9.1100);
    const east = Place(38.7400, -9.1080); // about 174 m from west: apart on its own
    const middle = Place(38.7400, -9.1090); // about 87 m from each
    final r = gather([_s('W', place: west), _s('E', place: east), _s('M', place: middle)]);
    expect(_codes(r.groups), [
      ['W', 'M', 'E'],
    ]);
  });

  test('a device here is in this building even when its place matches a group elsewhere', () {
    final r = gather([_s('A', place: _a), _s('B', place: _a, here: true)]);
    expect(r.here.map((s) => s.code), ['B']);
    expect(_codes(r.groups), [
      ['A'],
    ]);
  });
}
