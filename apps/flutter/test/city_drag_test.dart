// The map drags without end in feel, but always comes back to where the devices are.
import 'package:dropkiwi/core/models.dart';
import 'package:dropkiwi/ui/city.dart';
import 'package:dropkiwi/ui/design.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Future<void> _map(WidgetTester tester) async {
  tester.view.physicalSize = const Size(400, 700);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(Colorway(
    palette: Palette.light,
    child: MaterialApp(
      home: Scaffold(
        body: CityMap(
          stars: const [
            Star(code: 'AAAA', name: 'Mac', platform: 'mac', linked: true, nearby: false, way: Way(3.2, 80)),
            Star(code: 'BBBB', name: 'Pixel', platform: 'android', linked: true, nearby: false, way: Way(1.4, 250)),
          ],
          chosen: const [],
          onTap: (_) {},
          onCentre: () {},
        ),
      ),
    ),
  ));
  await _wait(tester);
}

// The street lights never stop, so wait a fixed time rather than for stillness.
Future<void> _wait(WidgetTester tester) async {
  for (var i = 0; i < 90; i++) {
    await tester.pump(const Duration(milliseconds: 16));
  }
}

bool _onScreen(Offset p) => p.dx >= 0 && p.dx <= 400 && p.dy >= 0 && p.dy <= 700;

void main() {
  testWidgets('a long drag gets stiffer past the limit, and the map springs back to the devices', (tester) async {
    await _map(tester);
    final before = tester.getCenter(find.text('Mac'));
    expect(_onScreen(before), isTrue);

    final g = await tester.startGesture(const Offset(200, 350));
    for (var i = 0; i < 30; i++) {
      await g.moveBy(const Offset(-100, 0));
      await tester.pump(const Duration(milliseconds: 16));
    }
    final held = tester.getCenter(find.text('Mac'));
    // 3000 px of finger, but the map went much less far: it holds back past the limit.
    expect(before.dx - held.dx, lessThan(1000));
    expect(before.dx - held.dx, greaterThan(100));
    await g.up();
    await _wait(tester);
    final after = tester.getCenter(find.text('Mac'));
    expect(_onScreen(after), isTrue, reason: 'back in view, at $after');
    expect(after.dx, greaterThan(held.dx));
    expect(tester.takeException(), isNull);
  });

  testWidgets('a hard flick stops at the limit and comes back', (tester) async {
    await _map(tester);
    await tester.fling(find.byType(CityMap), const Offset(0, 900), 6000);
    await _wait(tester);
    expect(_onScreen(tester.getCenter(find.text('Mac'))), isTrue);
    expect(_onScreen(tester.getCenter(find.text('Pixel'))), isTrue);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a small drag inside the limit stays where it was left', (tester) async {
    await _map(tester);
    final before = tester.getCenter(find.text('Mac'));
    final g = await tester.startGesture(const Offset(200, 350));
    for (var i = 0; i < 5; i++) {
      await g.moveBy(const Offset(-8, 6));
      await tester.pump(const Duration(milliseconds: 40));
    }
    final left = tester.getCenter(find.text('Mac'));
    // It moved with the finger (less the few pixels a touch needs before it counts as a drag)...
    expect(left.dx, lessThan(before.dx - 15));
    expect(left.dy, greaterThan(before.dy + 10));
    await g.up();
    await _wait(tester);
    // ...and stays where it was let go: nothing pulls it back inside the limit.
    final after = tester.getCenter(find.text('Mac'));
    expect(after.dx, closeTo(left.dx, 0.5));
    expect(after.dy, closeTo(left.dy, 0.5));
  });
}
