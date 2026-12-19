// The shapes of the city and everything in it that stands still, the same as on the website (src/ui/lots.ts) and in
// the Android app (ui/Lots.kt): a grid of lots seen from above at an angle, with streets between them.
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/painting.dart';

// ---------- Kotlin's Random, so the city is the same one the Android app draws ----------

int _i32(int x) => x.toSigned(32);
int _ushr(int x, int n) => (x & 0xffffffff) >> n;

/// kotlin.random.Random(seed): the XorWow generator, bit for bit.
class KRandom {
  KRandom(int seed) {
    final s1 = _i32(seed);
    final s2 = s1 >> 31;
    _x = s1;
    _y = s2;
    _z = 0;
    _w = 0;
    _v = _i32(~s1);
    _addend = _i32((s1 << 10) ^ _ushr(s2, 4));
    for (var i = 0; i < 64; i++) {
      nextInt();
    }
  }
  late int _x, _y, _z, _w, _v, _addend;

  int nextInt() {
    var t = _x;
    t = _i32(t ^ _ushr(t, 2));
    _x = _y;
    _y = _z;
    _z = _w;
    final v0 = _v;
    _w = v0;
    t = _i32((t ^ _i32(t << 1)) ^ v0 ^ _i32(v0 << 4));
    _v = t;
    _addend = _i32(_addend + 362437);
    return _i32(t + _addend);
  }

  int _bits(int count) => _ushr(nextInt(), 32 - count) & _i32(-count >> 31);

  double nextFloat() => _bits(24) / (1 << 24);

  /// 0 until [until].
  int nextIntUntil(int until) {
    final n = until;
    if (n & -n == n) return _bits(31 - _clz(n));
    int bits, v;
    do {
      bits = _ushr(nextInt(), 1);
      v = bits % n;
    } while (_i32(bits - v + (n - 1)) < 0);
    return v;
  }

  static int _clz(int n) {
    var c = 0;
    for (var b = 31; b >= 0 && (n >> b) & 1 == 0; b--) {
      c++;
    }
    return c;
  }
}

/// Java's String.hashCode, as Kotlin uses it.
int javaHash(String s) {
  var h = 0;
  for (final c in s.codeUnits) {
    h = _i32(31 * h + c);
  }
  return h;
}

int mul32(int a, int b) => _i32(a * b);

// ---------- the grid ----------

/// A place on the grid. Whole numbers are the middles of lots, the halves between them are streets.
class Lot {
  const Lot(this.i, this.j);
  final double i, j;
  @override
  bool operator ==(Object other) => other is Lot && other.i == i && other.j == j;
  @override
  int get hashCode => Object.hash(i, j);
}

class Faces {
  const Faces(this.left, this.right, this.roof);
  final List<Offset> left, right, roof;
}

/// The grid on the screen: [mid] is this device's lot, [a] and [b] are half the width and half the height of a lot.
class Grid {
  const Grid(this.mid, this.a, this.b);
  final Offset mid;
  final double a, b;

  Offset at(Lot l) => Offset(mid.dx + (l.i - l.j) * a, mid.dy + (l.i + l.j) * b);

  Lot near(Offset p) {
    final x = (p.dx - mid.dx) / a;
    final y = (p.dy - mid.dy) / b;
    return Lot(((x + y) / 2).roundToDouble(), ((y - x) / 2).roundToDouble());
  }

  /// The faces of a house on [c] that covers [f] of its lot and is [high]: two walls and the roof, four corners each.
  Faces box(Offset c, double f, double high, [double up = 0]) {
    final w = 2 * a * f;
    final d = 2 * b * f;
    final y = c.dy - up;
    final left = Offset(c.dx - w, y);
    final front = Offset(c.dx, y + d);
    final right = Offset(c.dx + w, y);
    final back = Offset(c.dx, y - d);
    final lift = Offset(0, high);
    return Faces([left, front, front - lift, left - lift], [front, right, right - lift, front - lift], [left - lift, front - lift, right - lift, back - lift]);
  }
}

/// A part of a wall: from [u0] to [u1] across and from [v0] to [v1] up, each 0..1.
List<Offset> pane(List<Offset> wall, double u0, double u1, double v0, double v1) {
  final across = wall[1] - wall[0];
  final up = wall[3] - wall[0];
  Offset at(double u, double v) => wall[0] + across * u + up * v;
  return [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
}

/// The way from this device to a lot: out of the house, along the streets, into the other house.
List<Lot> route(Lot l) {
  final si = l.i < 0 ? -1 : 1;
  final sj = l.j < 0 ? -1 : 1;
  return [const Lot(0, 0), Lot(0, sj / 2), Lot(l.i - si / 2, sj / 2), Lot(l.i - si / 2, l.j), l];
}

/// Rounds the corners of a way and puts points on it at even distances, so that everything on it moves evenly.
List<Offset> smooth(List<Offset> points, double round, [int steps = 70]) {
  var p = [
    for (var i = 0; i < points.length; i++)
      if (i == 0 || (points[i] - points[i - 1]).distance > 0.5) points[i],
  ];
  for (var r = 0; r < 3; r++) {
    final next = <Offset>[];
    for (var i = 0; i < p.length; i++) {
      final q = p[i];
      if (i + 1 >= p.length) {
        next.add(q);
        continue;
      }
      final n = p[i + 1];
      final cut = math.min(0.25, round / math.max((n - q).distance, 1));
      next.add(i == 0 ? q : q + (n - q) * cut);
      next.add(q + (n - q) * (i == p.length - 2 ? 1.0 : 1 - cut));
    }
    p = next;
  }
  final far = List<double>.filled(p.length, 0);
  for (var i = 1; i < p.length; i++) {
    far[i] = far[i - 1] + (p[i] - p[i - 1]).distance;
  }
  var at = 0;
  return List.generate(steps + 1, (k) {
    final want = far.last * k / steps;
    while (at < p.length - 2 && far[at + 1] < want) {
      at++;
    }
    return p[at] + (p[at + 1] - p[at]) * math.min(1.0, (want - far[at]) / math.max(0.01, far[at + 1] - far[at]));
  });
}

// ---------- the city behind the devices ----------

/// Walls, roofs, ground and windows far away from any device, and right beside one: the city is a heat map.
class _Tones {
  const _Tones(this.roof, this.left, this.right, this.lot, this.glass);
  final int roof, left, right, lot, glass;
}

const _cool = _Tones(0xF7F5FD, 0xE5E0F5, 0xD8D1EF, 0xEFECF9, 0xC9C0E8);
const _warm = _Tones(0xDED4FC, 0xBEAEF4, 0xA794EC, 0xDED6F9, 0x8B74E4);
const _coolDark = _Tones(0x2A2836, 0x211F2B, 0x1A1822, 0x1C1B24, 0x3A3650);
const _warmDark = _Tones(0x4A3F78, 0x392F62, 0x2C2450, 0x262137, 0x7A68C8);

Color _mix(int a, int b, double t, int alpha) {
  int part(int at) => (((a >> at) & 255) * (1 - t) + ((b >> at) & 255) * t).toInt();
  return Color.fromARGB(alpha, part(16), part(8), part(0));
}

/// The city behind the devices: lots, streets, small houses with windows, trees and parks. Houses near a device
/// ([homes]) are taller and warmer. Nothing tall stands in front of a device or its street ([streets]). [unit] is the
/// size of small details in pixels. Drawn once for each arrangement.
Future<ui.Image> city(int w, int h, Grid grid, List<Lot> homes, List<List<Lot>> streets, bool dark, double unit) {
  final rec = ui.PictureRecorder();
  final g = Canvas(rec);
  final paint = Paint()..isAntiAlias = true;
  final cool = dark ? _coolDark : _cool;
  final warm = dark ? _warmDark : _warm;
  void add(Path path, List<Offset> p) {
    path.moveTo(p[0].dx, p[0].dy);
    for (var k = 1; k < p.length; k++) {
      path.lineTo(p[k].dx, p[k].dy);
    }
    path.close();
  }

  // The lots beside the streets in use stay low, so that the street can be seen, and so do those where a name is.
  final open = <Lot>{};
  for (final s in streets) {
    for (var k = 1; k < s.length; k++) {
      final n = math.max(1, (math.max((s[k].i - s[k - 1].i).abs(), (s[k].j - s[k - 1].j).abs()) * 2).round());
      for (var m = 0; m <= n; m++) {
        open.add(Lot((s[k - 1].i + (s[k].i - s[k - 1].i) * m / n).ceilToDouble(), (s[k - 1].j + (s[k].j - s[k - 1].j) * m / n).ceilToDouble()));
      }
    }
  }
  for (final o in homes) {
    for (final (x, y) in const [(1, 0), (0, 1), (1, 1), (2, 1), (1, 2), (2, 2)]) {
      open.add(Lot(o.i + x, o.j + y));
    }
  }

  final reach = (math.max(w / grid.a, h / grid.b) / 2).ceil() + 2;
  final all = <(Lot, Offset, double)>[];
  for (var i = -reach; i <= reach; i++) {
    for (var j = -reach; j <= reach; j++) {
      final c = grid.at(Lot(i.toDouble(), j.toDouble()));
      if (c.dx < grid.a || c.dx > w - grid.a || c.dy < grid.b + 14 * unit || c.dy > h - grid.b) continue;
      // The city ends in a rounded, uneven edge.
      final out = math.pow(((c.dx / w - 0.5).abs() * 2), 2.6) + math.pow(((c.dy / h - 0.5).abs() * 2), 2.6);
      final rim = 1 - out - KRandom(_i32(mul32(i, 7919) + mul32(j, 104729))).nextFloat() * 0.22;
      if (rim > 0) all.add((Lot(i.toDouble(), j.toDouble()), c, rim.toDouble()));
    }
  }
  all.sort((a, b) => a.$2.dy.compareTo(b.$2.dy));

  final path = Path();
  for (final (l, c, rim) in all) {
    final rnd = KRandom(_i32(mul32(l.i.toInt(), 15485863) + mul32(l.j.toInt(), 32452843)));
    var near = double.infinity;
    for (var k = 0; k < homes.length; k++) {
      final d = math.sqrt(math.pow(homes[k].i - l.i, 2) + math.pow(homes[k].j - l.j, 2)) + (k == 0 ? 0.6 : 0);
      if (d < near) near = d;
    }
    final heat = math.pow(math.max(0, 1 - near / 4.6), 1.1).toDouble();
    final alpha = (math.min(1, rim * 4) * 255).toInt();
    final roof = _mix(cool.roof, warm.roof, heat, alpha);
    final left = _mix(cool.left, warm.left, heat, alpha);
    final right = _mix(cool.right, warm.right, heat, alpha);
    void fill(List<Offset> p, Color color) {
      path.reset();
      add(path, p);
      g.drawPath(path, paint..color = color);
    }

    void fillBox(Faces f) {
      fill(f.left, left);
      fill(f.right, right);
      fill(f.roof, roof);
    }

    fill(grid.box(c, 0.43, 0).roof, _mix(cool.lot, warm.lot, heat, alpha));
    if (homes.contains(l)) continue;
    final kind = rnd.nextFloat();
    final low = open.contains(l);
    if (kind < (low ? 0.5 : 0.2)) {
      // A park: a few trees.
      final trees = 1 + rnd.nextIntUntil(3);
      for (var t = 0; t < trees; t++) {
        final x = c.dx + (rnd.nextFloat() - 0.5) * grid.a;
        final y = c.dy + (rnd.nextFloat() - 0.5) * grid.b * 0.8;
        final r = (3.6 + rnd.nextFloat() * 2) * unit;
        g.drawRect(Rect.fromLTRB(x - 0.6 * unit, y - 4 * unit, x + 0.6 * unit, y), paint..color = right);
        g.drawCircle(Offset(x, y - 4 * unit - r * 0.8), r, paint..color = left);
        g.drawCircle(Offset(x - r * 0.25, y - 4 * unit - r * 1.05), r * 0.55, paint..color = roof);
      }
      continue;
    }
    if (low && kind < 0.8) continue;
    final size = 0.24 + rnd.nextFloat() * 0.13;
    final high = (low ? 5 + rnd.nextFloat() * 4 : 9 + rnd.nextFloat() * 16 + heat * rnd.nextFloat() * 20) * unit;
    final house = grid.box(c, size, high);
    fillBox(house);
    // Windows, in rows; a few houses have none.
    final rows = (high / (6.5 * unit)).toInt();
    if (rnd.nextFloat() > 0.15 && rim > 0.12) {
      path.reset();
      for (var r = 0; r < rows; r++) {
        for (var k = 0; k <= 2; k++) {
          for (final wall in [house.left, house.right]) {
            if (rnd.nextFloat() < 0.25) continue;
            final v = (r + 0.32) / rows;
            add(path, pane(wall, 0.14 + k * 0.27, 0.32 + k * 0.27, v, v + 0.4 / rows));
          }
        }
      }
      g.drawPath(path, paint..color = _mix(cool.glass, warm.glass, heat, alpha));
    }
    // Something on the roof: a box for the lift, or a smaller floor.
    if (high > 12 * unit && rnd.nextFloat() > 0.45) fillBox(grid.box(c, size * 0.42, 4 * unit, high));
  }
  return rec.endRecording().toImage(w, h);
}
