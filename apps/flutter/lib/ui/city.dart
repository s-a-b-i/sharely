// The heart of the home screen, the same as on the website and in the Android app (ui/City.kt): the devices as houses
// in a small city. This device is the tall one in the middle, and a street leads to every other. House and street take
// on full colour when the device is chosen; while files go there the street fills up, lights run along it and the
// windows light up.
import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';
import 'package:flutter/scheduler.dart';
import 'package:path_drawing/path_drawing.dart';

import '../core/models.dart';
import 'design.dart';
import 'icons.dart';
import 'lots.dart';

/// A device on the map: a saved one, or one found on the same Wi-Fi.
class Star {
  const Star({required this.code, required this.name, required this.platform, required this.linked, required this.nearby, this.moving, this.way, this.here = false, this.place});
  final String code, name, platform;
  final bool linked, nearby;
  final Transfer? moving;
  final Way? way;

  /// In this device's own building: within 150 m by location, or on the same Wi-Fi or hotspot.
  final bool here;

  /// Where it is, when it shares that; devices at the same place share a building.
  final Place? place;
}

/// Who shares a building. Devices [Star.here] share this device's building; the others share one when their places
/// lie within 150 m of each other (each with each, through a chain); everyone else has a house of their own. Groups
/// keep the order the devices came in.
({List<Star> here, List<List<Star>> groups}) gather(List<Star> stars) {
  final here = <Star>[];
  final groups = <List<Star>>[];
  for (final s in stars) {
    if (s.here) {
      here.add(s);
      continue;
    }
    final p = s.place;
    final joins = p == null ? const <List<Star>>[] : groups.where((g) => g.any((o) => o.place != null && o.place!.to(p).here)).toList();
    if (joins.isEmpty) {
      groups.add([s]);
    } else {
      // It may bring two groups together.
      final first = joins.first..add(s);
      for (final g in joins.skip(1)) {
        first.addAll(g);
        groups.remove(g);
      }
    }
  }
  return (here: here, groups: groups);
}

/// The one a shared house stands for: the one files move to, then a chosen one, then a connected one.
Star _lead(List<Star> g, List<String> chosen) =>
    g.firstWhere((s) => s.moving != null, orElse: () => g.firstWhere((s) => chosen.contains(s.code), orElse: () => g.firstWhere((s) => s.linked, orElse: () => g.first)));

/// Where the k-th of [n] signs sits around a shared house: in rows of three over the roof.
Offset _fan(int k, int n) {
  final row = k ~/ 3;
  final inRow = math.min(3, n - row * 3);
  return Offset((k % 3 - (inRow - 1) / 2) * 54, -row * 58.0);
}

/// Where the k-th device in this device's building sits: to the left and right of its sign, four to a row.
Offset _beside(int k) {
  final row = k ~/ 4;
  final m = k % 4;
  return Offset((m.isEven ? -1 : 1) * (58 + (m ~/ 2) * 54.0), -row * 58.0);
}

const maxStars = 8;
const _turn = 2 * math.pi;

enum HouseKind {
  me(46, 5),
  linked(34, 4),
  saved(25, 3),
  nearby(28, 3);

  const HouseKind(this.tall, this.floors);
  final double tall;
  final int floors;
}

HouseKind _kindOf(Star s) => s.linked ? HouseKind.linked : (s.nearby ? HouseKind.nearby : HouseKind.saved);

/// A device on the map. [deg] and [km] are known when both share their location.
class _Spot {
  const _Spot(this.code, this.kind, this.deg, this.km);
  final String code;
  final HouseKind kind;
  final int? deg;
  final double km;
  String get key => '$code/${kind.name}/$deg/$km';
}

class _House {
  _House(this.lot, this.at, this.turns, this.street) : back = street.reversed.toList();
  final Lot lot;
  final Offset at;
  final List<Lot> turns;
  final List<Offset> street, back;
}

class _Town {
  const _Town(this.grid, this.houses);
  final Grid grid;
  final List<_House> houses;
}

/// Moves directions that are too close together apart, so that no device covers another.
void _spread(List<double> angles) {
  final n = angles.length;
  if (n < 2) return;
  final gap = math.min(0.95, _turn / n * 0.82);
  final order = List.generate(n, (i) => i)..sort((a, b) => angles[a].compareTo(angles[b]));
  for (var rep = 0; rep < 80; rep++) {
    for (var at = 0; at < n; at++) {
      final i = order[at];
      final j = order[(at + 1) % n];
      final short = gap - (angles[j] + (at == n - 1 ? _turn : 0) - angles[i]);
      if (short > 0) {
        angles[i] -= short / 2;
        angles[j] += short / 2;
      }
    }
  }
}

/// What a device covers: its sign and house, and its name below.
List<Rect> _covers(Offset p, HouseKind kind, bool far, double dp) => [
      Rect.fromLTRB(p.dx - 21 * dp, p.dy - (kind.tall + 48) * dp, p.dx + 21 * dp, p.dy + 10 * dp),
      Rect.fromLTRB(p.dx - 50 * dp, p.dy + 10 * dp, p.dx + 50 * dp, p.dy + (far ? 46 : 32) * dp),
    ];

double _shared(List<Rect> a, List<Rect> b) {
  var sum = 0.0;
  for (final p in a) {
    for (final q in b) {
      sum += math.max(0, math.min(p.right, q.right) - math.max(p.left, q.left)) * math.max(0, math.min(p.bottom, q.bottom) - math.max(p.top, q.top));
    }
  }
  return sum;
}

/// How far out something lies that is [km] away; 1000 km and more lie at the edge.
double _outAt(double km) => 0.72 + 0.28 * math.min(1, math.log(1 + km) / math.ln10 / 3);

/// Where everything lies. A device whose place is known lies in its real direction, north is up, and further out the
/// further away it is; the others share out the circle. Each gets a lot where neither its house nor its name covers
/// another one. Sizes in logical pixels ([dp] is 1 here; kept to follow the Kotlin code).
_Town _plan(List<_Spot> stars, double w, double h, double dp) {
  final side = 52 * dp;
  final top = 84 * dp;
  final under = 46 * dp;
  final grid = Grid(Offset(w / 2, (top + h - under) / 2 + 6 * dp), 29 * dp, 14.5 * dp);
  final rx = w / 2 - side;
  final ry = math.max(20 * dp, (h - under - top) / 2);
  final angles = List<double>.generate(stars.length, (i) {
    final s = stars[i];
    final turn = s.deg != null ? s.deg! / 360 - 0.25 : -0.62 + i / stars.length + (KRandom(javaHash(s.code)).nextFloat() - 0.5) * 0.045;
    return (((turn + 1.5) % 1) - 0.5) * _turn;
  });
  if (stars.any((s) => s.deg != null)) _spread(angles);
  final used = <Lot>{const Lot(0, 0)};
  final full = [..._covers(grid.mid, HouseKind.me, false, dp)];
  final houses = <_House>[];
  for (var n = 0; n < stars.length; n++) {
    final s = stars[n];
    final far = s.deg != null
        ? _outAt(s.km)
        : switch (s.kind) {
            HouseKind.linked => 0.78,
            HouseKind.saved => 0.9,
            _ => 1.0,
          };
    final wish = grid.mid + Offset(math.cos(angles[n]) * rx * far, math.sin(angles[n]) * ry * far);
    final close = grid.near(wish);
    var lot = close;
    var best = double.maxFinite;
    for (var di = -7; di <= 7; di++) {
      for (var dj = -7; dj <= 7; dj++) {
        final l = Lot(close.i + di, close.j + dj);
        final p = grid.at(l);
        if (used.contains(l) || p.dx < side - 4 * dp || p.dx > w - side + 4 * dp || p.dy < top || p.dy > h - under + 4 * dp) continue;
        final cost = (p - wish).distance + _shared(_covers(p, s.kind, s.deg != null, dp), full) * 0.25 / dp;
        if (cost < best) {
          best = cost;
          lot = l;
        }
      }
    }
    used.add(lot);
    full.addAll(_covers(grid.at(lot), s.kind, s.deg != null, dp));
    final turns = route(lot);
    houses.add(_House(lot, grid.at(lot), turns, smooth(turns.map(grid.at).toList(), 7 * dp)));
  }
  return _Town(grid, houses);
}

// ---------- houses ----------

class _Paint {
  const _Paint(this.roof, this.left, this.right, this.ledge, this.glass, this.lit);
  final Color roof, left, right, ledge, glass, lit;
  _Paint to(_Paint b, double t) => t <= 0
      ? this
      : _Paint(Color.lerp(roof, b.roof, t)!, Color.lerp(left, b.left, t)!, Color.lerp(right, b.right, t)!, Color.lerp(ledge, b.ledge, t)!, Color.lerp(glass, b.glass, t)!, Color.lerp(lit, b.lit, t)!);
}

const _full = _Paint(Color(0xFF9B84FF), Color(0xFF6C4CF5), Color(0xFF5136CB), Color(0xFF8268FB), Color(0xFF8A70FA), Colors.white);
const _linkedPaint = _Paint(Color(0xFFF3EFFF), Color(0xFFCDC1F7), Color(0xFFB4A4F0), Color(0xFFE0D8FB), Color(0xFFA08EE6), Colors.white);
const _savedPaint = _Paint(Color(0xFFF6F5FA), Color(0xFFE2DFEC), Color(0xFFD2CEDF), Color(0xFFEBE9F2), Color(0xFFC4BFD4), Color(0xFFF3F2F8));
const _linkedDark = _Paint(Color(0xFF6656A8), Color(0xFF4E4189), Color(0xFF3D326F), Color(0xFF58499A), Color(0xFF7C6BC8), Color(0xFFE4DCFF));
const _savedDark = _Paint(Color(0xFF45434F), Color(0xFF35333E), Color(0xFF2A2832), Color(0xFF3C3A46), Color(0xFF55525F), Color(0xFF6D6A78));

void _addPoly(Path path, List<Offset> p) {
  path.moveTo(p[0].dx, p[0].dy);
  for (var k = 1; k < p.length; k++) {
    path.lineTo(p[k].dx, p[k].dy);
  }
  path.close();
}

/// The house of a device. One that is only nearby is still a drawing, with dashed edges; an offline one is grey.
/// While files move, its windows light up floor by floor: [part] is how much has arrived.
void _house(Canvas canvas, Grid grid, Offset at, HouseKind kind, double on, double? part, bool incoming, bool dark) {
  final high = kind.tall;
  final f = kind == HouseKind.me ? 0.48 : 0.42;
  final body = grid.box(at, f, high);
  final sketch = kind == HouseKind.nearby && on < 0.5;
  final quiet = switch (kind) {
    HouseKind.me => _full,
    HouseKind.saved => dark ? _savedDark : _savedPaint,
    _ => dark ? _linkedDark : _linkedPaint,
  };
  final p = quiet.to(_full, on);
  const line = Color(0xFFA594FF);
  final fillPaint = Paint()..isAntiAlias = true;
  final dash = Paint()
    ..style = PaintingStyle.stroke
    ..strokeWidth = 1
    ..color = line;
  void face(List<Offset> c, Color color) {
    final path = Path();
    _addPoly(path, c);
    if (sketch) {
      canvas.drawPath(path, fillPaint..color = dark ? const Color(0xD01C1B24) : const Color(0xD0FFFFFF));
      canvas.drawPath(dashPath(path, dashArray: CircularIntervalList([3, 2.4])), dash);
    } else {
      canvas.drawPath(path, fillPaint..color = color);
    }
  }

  void box(Faces b) {
    face(b.left, p.left);
    face(b.right, p.right);
    face(b.roof, p.roof);
  }

  if (!sketch) box(grid.box(at, f + 0.06, 2.5));
  box(body);
  if (!sketch) face(grid.box(at, f * 0.8, 0, high).roof, p.ledge);
  box(grid.box(at, f * 0.34, 5, high));
  final lit = incoming ? const Color(0xFFB9F5D3) : p.lit;
  for (var r = 0; r < kind.floors; r++) {
    final v = (r + 0.3) / kind.floors;
    final path = Path();
    for (var k = 0; k <= 2; k++) {
      final u = 0.12 + k * 0.28;
      // The door is in the middle of the ground floor.
      _addPoly(path, pane(body.left, u, u + 0.18, r == 0 && k == 1 ? 0.015 : v, v + 0.46 / kind.floors));
      _addPoly(path, pane(body.right, u, u + 0.18, v, v + 0.46 / kind.floors));
    }
    if (sketch) {
      canvas.drawPath(
          path,
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 0.6
            ..color = line);
    } else {
      final on = part == null ? r % 2 == 0 : (r + 0.5) / kind.floors < part;
      canvas.drawPath(path, fillPaint..color = on ? lit : p.glass);
    }
  }
}

// ---------- the map ----------

class _Shot {
  _Shot(this.code, this.done, this.incoming, this.start);
  final String code;
  final bool done, incoming;
  final Duration start;
}

class CityMap extends StatefulWidget {
  const CityMap({super.key, required this.stars, required this.chosen, this.progress, required this.onTap, required this.onCentre, this.centreName = 'This phone', this.centreIcon = Ico.Smartphone});
  final List<Star> stars;
  final List<String> chosen;
  final double? progress;
  final ValueChanged<Star> onTap;
  final VoidCallback onCentre;
  final String centreName;
  final Glyph centreIcon;

  @override
  State<CityMap> createState() => _CityMapState();
}

class _CityMapState extends State<CityMap> with TickerProviderStateMixin {
  late final Ticker _ticker;
  final _clock = ValueNotifier<Duration>(Duration.zero);
  Duration _base = Duration.zero;
  late final _grown = AnimationController.unbounded(vsync: this);
  final _on = <String, AnimationController>{};
  final _shots = <_Shot>[];
  Set<String> _wasChosen = {};
  Map<String, bool> _wasMoving = {};

  _Town? _town;
  String _townKey = '';

  // The map can be dragged and pinched, without end: the city goes on in every direction, and houses rise as they
  // come into view. It zooms into this device's building by itself when every device is in it.
  final _look = ValueNotifier<_Look>((pan: Offset.zero, scale: 1.0));
  _Look _home = (pan: Offset.zero, scale: 1.0);
  late final _aim = AnimationController(vsync: this, duration: const Duration(milliseconds: 480));
  _Look _aimFrom = (pan: Offset.zero, scale: 1.0), _aimTo = (pan: Offset.zero, scale: 1.0);
  late final Ticker _drive;
  final _cityTick = ValueNotifier<int>(0);
  final _seen = _Seen();
  FrictionSimulation? _flingX, _flingY;
  Duration _flingStart = Duration.zero;
  bool _touching = false;
  _Look _startLook = (pan: Offset.zero, scale: 1.0);
  Offset _startFocal = Offset.zero;
  String _aimKey = '';
  bool _moved = false;
  City? _city;
  String _cityKey = '';
  // How far the map goes: the middle of the screen stays near the devices, so they never leave the view.
  Rect _limit = Rect.zero;
  Size _size = Size.zero;

  /// [pan] with the middle of the screen pulled back inside the limit.
  Offset _clamp(Offset pan, double scale) {
    final mid = (_size.center(Offset.zero) - pan) / scale;
    final m = Offset(mid.dx.clamp(_limit.left, _limit.right), mid.dy.clamp(_limit.top, _limit.bottom));
    return _size.center(Offset.zero) - m * scale;
  }

  /// Past the limit the map still follows the finger, less and less, as a list does at its end.
  static double _band(double over, double size) => over * size * 0.55 / (size + 0.55 * over.abs());

  @override
  void initState() {
    super.initState();
    _aim.addListener(() {
      final t = Curves.easeOutCubic.transform(_aim.value);
      _look.value = (pan: Offset.lerp(_aimFrom.pan, _aimTo.pan, t)!, scale: _aimFrom.scale + (_aimTo.scale - _aimFrom.scale) * t);
    });
    _look.addListener(() {
      _kick();
      final moved = (_look.value.pan - _home.pan).distance > 1 || (_look.value.scale - _home.scale).abs() > 0.01;
      if (moved != _moved && mounted) setState(() => _moved = moved);
    });
    // Frames for the city while it moves or houses are still rising; it stops on its own after that.
    _drive = createTicker((elapsed) {
      _lastDrive = elapsed;
      final fx = _flingX, fy = _flingY;
      if (fx != null && fy != null) {
        final t = (elapsed - _flingStart).inMicroseconds / 1e6;
        final pan = Offset(fx.x(t), fy.x(t));
        final scale = _look.value.scale;
        final held = _clamp(pan, scale);
        final over = pan - held;
        _look.value = (pan: held + Offset(_band(over.dx, _size.width), _band(over.dy, _size.height)), scale: scale);
        // A flick that reaches the limit stops there and springs back.
        if (over.distance > 24 || (fx.isDone(t) && fy.isDone(t))) {
          _flingX = _flingY = null;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) _settle();
          });
        }
      }
      _cityTick.value++;
      if (!_touching && _flingX == null && !_aim.isAnimating && _cityNow > _seen.last) {
        _drive.stop();
        // A restarted ticker counts from zero again: the city's clock goes on from here.
        _driveBase += _lastDrive;
        _lastDrive = Duration.zero;
      }
    });
    _seen.onBorn = _kick;
    // A restarted ticker counts from zero again: the clock goes on from where it stopped, so bursts keep their timing.
    _ticker = createTicker((t) {
      _clock.value = _base + t;
      if (!_alive) {
        _ticker.stop();
        _base = _clock.value;
      }
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _wake();
      if (context.still) {
        _grown.value = 1;
      } else {
        springTo(_grown, 1, 0.68, 130);
      }
    });
    _syncOn(first: true);
  }

  @override
  void didUpdateWidget(CityMap old) {
    super.didUpdateWidget(old);
    _syncOn();
  }

  /// Something on the map always moves: the pulse around this device, and lights on the streets. With animations off
  /// on this device the clock stops, and the map is drawn still.
  bool get _alive => mounted && !context.still;

  void _wake() {
    if (_alive && !_ticker.isActive) _ticker.start();
  }

  /// Chosen houses fade into colour; a light shoots to each newly chosen one, and bursts where files just arrived.
  void _syncOn({bool first = false}) {
    final codes = widget.stars.map((s) => s.code).toSet();
    for (final s in widget.stars) {
      final c = _on.putIfAbsent(s.code, () => AnimationController(vsync: this, duration: const Duration(milliseconds: 260), value: widget.chosen.contains(s.code) ? 1 : 0));
      final want = widget.chosen.contains(s.code) ? 1.0 : 0.0;
      if (c.value != want && c.status != (want == 1 ? AnimationStatus.forward : AnimationStatus.reverse)) {
        want == 1 ? c.forward() : c.reverse();
      }
    }
    for (final k in _on.keys.where((k) => !codes.contains(k)).toList()) {
      _on.remove(k)!.dispose();
    }
    final now = _clock.value;
    final chosen = widget.chosen.toSet();
    final moving = {for (final s in widget.stars) if (s.moving != null) s.code: s.moving!.incoming};
    if (!first) {
      for (final c in chosen.difference(_wasChosen)) {
        _shots.add(_Shot(c, false, false, now));
      }
      for (final e in _wasMoving.entries) {
        if (!moving.containsKey(e.key)) _shots.add(_Shot(e.key, true, e.value, now));
      }
    }
    _wasChosen = chosen;
    _wasMoving = moving;
    if (!first) _wake();
  }

  @override
  void dispose() {
    _ticker.dispose();
    _clock.dispose();
    _aim.dispose();
    _drive.dispose();
    _look.dispose();
    _cityTick.dispose();
    _city?.dispose();
    _grown.dispose();
    for (final c in _on.values) {
      c.dispose();
    }
    super.dispose();
  }

  void _kick() {
    if (mounted && !_drive.isActive) _drive.start();
  }

  /// Scale [s] with map point [p] moved to [to] on the screen.
  static _Look _focus(Offset p, double s, Offset to) => (pan: to - p * s, scale: s);

  /// Moves the view to [to]; with [home], that is where the recentre button goes back to.
  void _go(_Look to, {bool home = false}) {
    if (home) _home = _seen.home = to;
    _flingX = _flingY = null;
    if (context.still) {
      _look.value = to;
      return;
    }
    _aimFrom = _look.value;
    _aimTo = to;
    _aim.forward(from: 0);
  }

  void _onScaleStart(ScaleStartDetails d) {
    _aim.stop();
    _flingX = _flingY = null;
    _touching = true;
    _startLook = _look.value;
    _startFocal = d.localFocalPoint;
    _kick();
  }

  void _onScaleUpdate(ScaleUpdateDetails d) {
    final scale = (_startLook.scale * d.scale).clamp(1.0, 2.6);
    // The point of the map under the fingers stays under them.
    final under = (_startFocal - _startLook.pan) / _startLook.scale;
    final pan = d.localFocalPoint - under * scale;
    final held = _clamp(pan, scale);
    final over = pan - held;
    _look.value = (pan: held + Offset(_band(over.dx, _size.width), _band(over.dy, _size.height)), scale: scale);
  }

  /// Back inside the limit after a drag or a flick that went past it.
  void _settle() {
    final v = _look.value;
    final to = _clamp(v.pan, v.scale);
    if ((to - v.pan).distance > 0.5) _go((pan: to, scale: v.scale));
  }

  void _onScaleEnd(ScaleEndDetails d) {
    _touching = false;
    final v = d.velocity.pixelsPerSecond;
    // A flick carries on and slows down, as a scrolled list does.
    if (!context.still && d.pointerCount <= 1 && v.distance > 80) {
      final p = _look.value.pan;
      _flingX = FrictionSimulation(0.12, p.dx, v.dx);
      _flingY = FrictionSimulation(0.12, p.dy, v.dy);
      // The ticker counts from zero each time it starts.
      _flingStart = _drive.isActive ? _lastDrive : Duration.zero;
      _kick();
    } else {
      _settle();
    }
  }

  Duration _lastDrive = Duration.zero;
  Duration _driveBase = Duration.zero;

  /// The city's own clock, for houses rising and sinking: it runs only while the city is drawn again.
  Duration get _cityNow => _driveBase + _lastDrive;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return LayoutBuilder(builder: (context, box) {
      final w = box.maxWidth;
      final h = box.maxHeight;
      final (:here, :groups) = gather(widget.stars);
      final leads = [for (final g in groups) _lead(g, widget.chosen)];
      final spots = [
        for (final s in leads)
          () {
            final way = (s.way != null && !s.way!.here) ? s.way : null;
            return _Spot(s.code, _kindOf(s), way == null ? null : (way.deg / 5).round() * 5, way == null ? 0 : (way.km < 10 ? (way.km * 10).round() / 10 : way.km.roundToDouble()));
          }(),
      ];
      final key = '${w.toStringAsFixed(1)}x${h.toStringAsFixed(1)}|${spots.map((s) => s.key).join(',')}';
      if (key != _townKey || _town == null) {
        _townKey = key;
        _town = _plan(spots, w, h, 1);
      }
      final town = _town!;
      // Every device is in this one's building: look into it. Otherwise the whole city.
      final inside = here.isNotEmpty && groups.isEmpty;
      final aimKey = '$inside|${w.round()}x${h.round()}';
      if (aimKey != _aimKey) {
        final first = _aimKey.isEmpty;
        _aimKey = aimKey;
        // As close as fits: every sign in the building, with its name, stays on screen.
        final reach = [for (var k = 0; k < here.length; k++) _beside(k).dx.abs()].fold(0.0, math.max) + 32;
        final fit = math.min(1.7, math.max(1.0, (w / 2 - 10) / reach));
        final _Look to = inside ? _focus(town.grid.mid, fit, Offset(w / 2, h * 0.58)) : (pan: Offset.zero, scale: 1.0);
        if (first) {
          _home = to;
          _look.value = to;
        } else {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) _go(to, home: true);
          });
        }
      }
      final index = {
        for (var i = 0; i < groups.length; i++)
          for (final s in groups[i]) s.code: i,
        for (final s in here) s.code: -1,
      };
      final dpr = MediaQuery.devicePixelRatioOf(context);
      // The city around the devices: made again only when they move to other lots, or the colours change.
      final cityKey = '$key|${c.dark}';
      if (cityKey != _cityKey || _city == null) {
        _cityKey = cityKey;
        final old = _city;
        if (old != null) WidgetsBinding.instance.addPostFrameCallback((_) => old.dispose());
        _city = City(town.grid, [const Lot(0, 0), ...town.houses.map((x) => x.lot)], town.houses.map((x) => x.turns).toList(), c.dark, 0.66, Size(w, h));
      }
      _seen.still = context.still;
      _seen.home = _home;
      // Every device, with room around it: the middle of the screen can go this far and no further.
      final spots2 = [town.grid.mid, for (final x in town.houses) x.at];
      final xs = spots2.map((o) => o.dx), ys = spots2.map((o) => o.dy);
      _size = Size(w, h);
      _limit = Rect.fromLTRB(xs.reduce(math.min), ys.reduce(math.min), xs.reduce(math.max), ys.reduce(math.max)).inflate(math.min(w, h) * 0.32);
      final lights = !context.still;
      // Each name gets the width up to its nearest neighbour on about the same row, so on a small screen two names
      // shorten with "…" instead of running into each other.
      final names = [town.grid.mid, for (var i = 0; i < leads.length && i < town.houses.length; i++) town.houses[i].at];
      double room(Offset at) {
        var w = 100.0;
        for (final o in names) {
          if (o != at && (o.dy - at.dy).abs() < 44) w = math.min(w, (o.dx - at.dx).abs() - 6);
        }
        return w.clamp(56.0, 100.0);
      }

      final map = Stack(clipBehavior: Clip.none, children: [
        for (final layer in _Layer.values)
          Positioned.fill(
            child: RepaintBoundary(
              child: CustomPaint(
                painter: _MapPainter(
                  layer: layer,
                  town: town,
                  stars: leads,
                  index: index,
                  chosen: widget.chosen,
                  progress: widget.progress,
                  on: [
                    for (final g in groups) [for (final s in g) _on[s.code]!],
                  ],
                  grown: _grown,
                  clock: lights ? _clock : null,
                  shots: _shots,
                  dpr: dpr,
                  dark: c.dark,
                  // Only the lights follow the clock; the streets and houses repaint when they change.
                  repaint: Listenable.merge([_grown, if (layer == _Layer.lights && lights) _clock, ..._on.values]),
                ),
              ),
            ),
          ),
        _Place(
          at: town.grid.mid,
          room: room(town.grid.mid),
          kind: HouseKind.me,
          icon: widget.centreIcon,
          text: widget.progress == null ? null : '${(widget.progress! * 100).toInt()}%',
          name: widget.centreName,
          far: here.isEmpty ? null : '${here.length} more here',
          on: true,
          checked: false,
          quiet: false,
          sketch: false,
          big: true,
          label: (widget.progress != null ? '${(widget.progress! * 100).toInt()} percent, show details' : "Show this device's QR code") +
              (here.isEmpty ? '' : ', ${here.length} more in this building'),
          onTap: widget.onCentre,
        ),
        if (widget.stars.any((s) => s.way?.here == false))
          Positioned(top: 0, left: 0, right: 0, child: Center(child: Text('N', style: withWeight(Txt.small, 700).copyWith(fontSize: 12, height: 15 / 12, color: c.accent)))),
        // Devices in this building: their signs beside this one's.
        for (var k = 0; k < here.length; k++) _sign(here[k], town.grid.mid + _beside(k), HouseKind.me, bare: true),
        for (var i = 0; i < groups.length && i < town.houses.length; i++)
          if (groups[i].length == 1)
            _sign(groups[i].single, town.houses[i].at, _kindOf(groups[i].single), room: room(town.houses[i].at))
          else ...[
            // A shared building: a sign for each, and one name that says how many, and zooms in when tapped.
            for (var k = 0; k < groups[i].length; k++) _sign(groups[i][k], town.houses[i].at + _fan(k, groups[i].length), _kindOf(leads[i]), bare: true),
            _Count(
              key: ValueKey('n${leads[i].code}'),
              at: town.houses[i].at,
              room: room(town.houses[i].at),
              text: '${groups[i].length} devices',
              far: leads[i].way?.text,
              label: '${groups[i].length} devices in one building: ${groups[i].map((s) => s.name).join(', ')}. Zoom in',
              onTap: () => _go(_focus(town.houses[i].at, 2, Offset(w / 2, h * 0.6))),
            ),
          ],
      ]);
      return ClipRect(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onScaleStart: _onScaleStart,
          onScaleUpdate: _onScaleUpdate,
          onScaleEnd: _onScaleEnd,
          child: Stack(children: [
        // The endless city behind: drawn for what is in view, wherever the map has been dragged.
        Positioned.fill(
          child: RepaintBoundary(
            child: CustomPaint(
              painter: _CityPainter(city: _city!, look: _look, seen: _seen, now: () => _cityNow, grown: _grown, repaint: Listenable.merge([_cityTick, _look, _grown])),
            ),
          ),
        ),
        Positioned.fill(
          child: ValueListenableBuilder<_Look>(
            valueListenable: _look,
            builder: (context, look, child) => Transform(
              transform: Matrix4.identity()
                ..translateByDouble(look.pan.dx, look.pan.dy, 0, 1)
                ..scaleByDouble(look.scale, look.scale, 1, 1),
              child: child,
            ),
            child: SizedBox(width: w, height: h, child: map),
          ),
        ),
        // Back to where the map was, once it has been dragged or zoomed.
        Positioned(
          right: 14,
          bottom: 10,
          child: IgnorePointer(
            ignoring: !_moved,
            child: AnimatedOpacity(
              opacity: _moved ? 1 : 0,
              duration: context.still ? Duration.zero : const Duration(milliseconds: 180),
              child: RoundButton(Ico.Locate, 'Back to the whole map', back: c.surface, size: 40, edge: c.edge, onTap: () => _go(_home)),
            ),
          ),
        ),
          ]),
        ),
      );
    });
  }

  Widget _sign(Star s, Offset at, HouseKind kind, {bool bare = false, double room = 100}) {
    final picked = widget.chosen.contains(s.code);
    return _Place(
              key: ValueKey(s.code),
              at: at,
              room: bare ? 52 : room,
              bare: bare,
              kind: kind,
              icon: deviceIcon(s.platform),
              text: null,
              name: s.moving != null ? '${s.name.split(' ').first} ${(s.moving!.progress * 100).toInt()}%' : s.name,
              far: s.way?.text,
              on: picked,
              checked: picked,
              quiet: !s.linked && !s.nearby,
              sketch: s.nearby,
              big: false,
              checkbox: !s.nearby,
              label: s.nearby
                  ? 'Connect to ${s.name}'
                  : s.linked
                      ? 'Send to ${s.name}, connected${s.way != null ? ', ${s.way!.text}' : ''}'
                      : 'Send to ${s.name}, not connected',
              onTap: () => widget.onTap(s),
            );
  }
}

/// The name under a shared building: how many devices are in it. Tapping it zooms in.
class _Count extends StatelessWidget {
  const _Count({super.key, required this.at, required this.room, required this.text, required this.far, required this.label, required this.onTap});
  final Offset at;
  final double room;
  final String text, label;
  final String? far;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Positioned(
      left: at.dx - room / 2,
      top: at.dy + 14,
      width: room,
      child: MediaQuery.withClampedTextScaling(
        maxScaleFactor: 1.1,
        child: Semantics(
          button: true,
          label: label,
          child: ExcludeSemantics(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: onTap,
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
                  decoration: BoxDecoration(color: violet, borderRadius: BorderRadius.circular(99)),
                  child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: withWeight(Txt.small, 700).copyWith(fontSize: 12, height: 16 / 12, color: Colors.white)),
                ),
                if (far != null)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    decoration: BoxDecoration(color: c.page.withValues(alpha: 0.9), borderRadius: BorderRadius.circular(99)),
                    child: Text(far!, maxLines: 1, style: Txt.small.copyWith(fontSize: 11, height: 14 / 11, color: c.ok)),
                  ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

typedef _Look = ({Offset pan, double scale});

/// The houses outside the patch: they rise while the map is dragged away from where it rests, and sink again once it
/// is back. Each keeps which way it is going, since when, and from how high.
class _Seen {
  static const rise = Duration(milliseconds: 560);
  static const sink = Duration(milliseconds: 320);
  final lots = <int, ({bool up, Duration at, double from})>{};
  bool still = false;
  _Look home = (pan: Offset.zero, scale: 1.0);

  /// When the last house settles: the map keeps drawing until then.
  Duration last = Duration.zero;
  void Function() onBorn = _nothing;
  static void _nothing() {}

  /// How far up a lot is, 0 to 1 (a little past 1 while it settles).
  static double height(({bool up, Duration at, double from}) e, Duration now) {
    final run = e.up ? rise : sink;
    final t = ((now - e.at).inMicroseconds / run.inMicroseconds).clamp(0.0, 1.0);
    return e.up ? e.from + (1 - e.from) * Curves.easeOutBack.transform(t) : e.from * (1 - Curves.easeInCubic.transform(t));
  }
}

/// The city behind the devices. At rest, a patch whose edge fades out, as on the website; dragged away, the houses
/// around come up at full strength. Ground first, then the houses from the back to the front.
class _CityPainter extends CustomPainter {
  _CityPainter({required this.city, required this.look, required this.seen, required this.now, required this.grown, required Listenable repaint}) : super(repaint: repaint);
  final City city;
  final ValueNotifier<_Look> look;
  final _Seen seen;
  final Duration Function() now;
  final AnimationController grown;

  @override
  void paint(Canvas canvas, Size size) {
    final v = look.value;
    final g = city.grid;
    final t0 = now();
    final grow = grown.value.clamp(0.0, 1.0);
    if (grow <= 0) return;
    // Away from where the map rests: dragged, flicked or zoomed.
    final away = (v.pan - seen.home.pan).distance > 10 || (v.scale - seen.home.scale).abs() > 0.02;
    // The city behind is quieter than the devices' own houses: it is there to look at, not to tap.
    canvas.saveLayer(Offset.zero & size, Paint()..color = Color.fromRGBO(0, 0, 0, city.dark ? 0.8 : 0.6));
    canvas.translate(v.pan.dx, v.pan.dy);
    canvas.scale(v.scale);
    // What of the map is in view, with room for the tall houses just below the bottom edge.
    final view = Rect.fromLTWH(-v.pan.dx / v.scale, -v.pan.dy / v.scale, size.width / v.scale, size.height / v.scale);
    final reach = Rect.fromLTRB(view.left - g.a, view.top - g.b, view.right + g.a, view.bottom + g.b + city.tallest);
    double ii(Offset p) => ((p.dx - g.mid.dx) / g.a + (p.dy - g.mid.dy) / g.b) / 2;
    double jj(Offset p) => ((p.dy - g.mid.dy) / g.b - (p.dx - g.mid.dx) / g.a) / 2;
    final corners = [reach.topLeft, reach.topRight, reach.bottomLeft, reach.bottomRight];
    final i0 = corners.map(ii).reduce(math.min).floor(), i1 = corners.map(ii).reduce(math.max).ceil();
    final j0 = corners.map(jj).reduce(math.min).floor(), j1 = corners.map(jj).reduce(math.max).ceil();
    final lots = <(int, int, int)>[];
    for (var i = i0; i <= i1; i++) {
      for (var j = j0; j <= j1; j++) {
        if (reach.contains(g.at(Lot(i.toDouble(), j.toDouble())))) lots.add((i + j, i, j));
      }
    }
    lots.sort((a, b) => a.$1 != b.$1 ? a.$1.compareTo(b.$1) : a.$2.compareTo(b.$2));

    // How far up the full-strength house of each lot is: 0 in the patch at rest.
    var changed = false;
    final keep = <int>{};
    final up = <double>[];
    for (final (_, i, j) in lots) {
      final k = City.key(i, j);
      keep.add(k);
      // Inside the patch the faded house is already at full strength.
      final want = away && city.rim(i, j) < 0.25;
      var e = seen.lots[k];
      if (e == null && want) {
        // A small delay of its own, so that a row of new houses rises as a wave, not as one block.
        e = (up: true, at: t0 + Duration(milliseconds: (KRandom(k).nextFloat() * 170).round()), from: 0.0);
        seen.lots[k] = e;
        changed = true;
      } else if (e != null && e.up != want) {
        e = (up: want, at: t0, from: _Seen.height(e, t0).clamp(0.0, 1.0));
        seen.lots[k] = e;
        changed = true;
      }
      if (e == null) {
        up.add(0);
      } else if (seen.still) {
        up.add(want ? 1 : 0);
      } else {
        up.add(_Seen.height(e, t0));
      }
    }
    // Lots out of view, or sunk back down, are let go.
    seen.lots.removeWhere((k, e) => !keep.contains(k) || (!e.up && t0 - e.at >= _Seen.sink));
    if (changed) {
      seen.last = t0 + const Duration(milliseconds: 170) + _Seen.rise;
      // Not from inside painting: the next frames are asked for after it.
      scheduleMicrotask(seen.onBorn);
    }

    // Ground: the patch, then the lots coming up over it.
    void lift(Offset base, double sx, double sy, ui.Picture p) {
      canvas.save();
      canvas.translate(base.dx, base.dy);
      canvas.scale(sx, sy);
      canvas.translate(-base.dx, -base.dy);
      canvas.drawPicture(p);
      canvas.restore();
    }

    for (var n = 0; n < lots.length; n++) {
      final (_, i, j) = lots[n];
      final faded = city.fadedArt(i, j);
      if (faded != null) {
        grow >= 1 ? canvas.drawPicture(faded.ground) : lift(faded.base, 0.7 + 0.3 * grow, 0.7 + 0.3 * grow, faded.ground);
      }
      final f = up[n];
      if (f <= 0) continue;
      final art = city.art(i, j);
      f >= 1 ? canvas.drawPicture(art.ground) : lift(art.base, 0.7 + 0.3 * math.min(1.0, f), 0.7 + 0.3 * math.min(1.0, f), art.ground);
    }
    // Houses, from the back: rising from the ground, a little past their height, and settling.
    for (var n = 0; n < lots.length; n++) {
      final (_, i, j) = lots[n];
      final f = up[n];
      final faded = city.fadedArt(i, j);
      if (faded?.house case final h? when f < 1) {
        grow >= 1 ? canvas.drawPicture(h) : lift(faded!.base, 1, grow, h);
      }
      if (f <= 0) continue;
      final art = city.art(i, j);
      final h = art.house;
      if (h == null) continue;
      f == 1 ? canvas.drawPicture(h) : lift(art.base, 1, f, h);
    }
    canvas.restore();
    city.forgetFar(keep);
  }

  @override
  bool shouldRepaint(_CityPainter o) => o.city != city || o.look != look;
}

enum _Layer { ground, lights, houses }

class _MapPainter extends CustomPainter {
  _MapPainter({
    required this.town,
    required this.stars,
    required this.index,
    required this.chosen,
    required this.progress,
    required this.on,
    required this.grown,
    required this.clock,
    required this.shots,
    required this.dpr,
    required this.dark,
    required this.layer,
    required Listenable repaint,
  }) : super(repaint: repaint);

  /// Which part this painter draws: the streets and the houses only change when something is chosen or moves, the
  /// lights every frame. Painted separately, a frame of lights does not redraw the whole city.
  final _Layer layer;
  final _Town town;
  /// One per house: the device it stands for.
  final List<Star> stars;

  /// Which house each device is in; -1 for this device's own building.
  final Map<String, int> index;
  final List<String> chosen;
  final double? progress;

  /// Per house, how far each device in it is chosen; the house shows the most.
  final List<List<AnimationController>> on;
  final AnimationController grown;
  final ValueNotifier<Duration>? clock;
  final List<_Shot> shots;
  final double dpr;
  final bool dark;

  @override
  void paint(Canvas canvas, Size size) {
    final g = grown.value;
    final alpha = g.clamp(0.0, 1.0);
    if (alpha <= 0) return;
    final grid = town.grid;
    final kerb = dark ? const Color(0xFF4A3F86) : const Color(0xFFCFC5F3);
    final kerbFar = dark ? const Color(0xFF38334F) : const Color(0xFFDDD5F8);
    final kerbOff = dark ? const Color(0xFF34323E) : const Color(0xFFDEDAE9);
    final road = dark ? const Color(0xFF211F2B) : Colors.white;
    final busy = dark ? const Color(0xFFD8CFFF) : const Color(0xFF3F22C4);
    final spark = dark ? const Color(0xFFA594FF) : const Color(0xFF6C4CF5);

    double onOf(int i) => i < on.length ? on[i].fold(0.0, (a, c) => math.max(a, c.value)) : 0;
    // An extra layer (a whole screen to draw into) only while the map fades in.
    void fade() => alpha < 1 ? canvas.saveLayer(Offset.zero & size, Paint()..color = Color.fromRGBO(0, 0, 0, alpha)) : canvas.save();

    if (layer == _Layer.ground) {
      // Ground and streets.
      fade();
      Path line(List<Offset> pts) {
        final p = Path()..moveTo(pts[0].dx, pts[0].dy);
        for (final q in pts.skip(1)) {
          p.lineTo(q.dx, q.dy);
        }
        return p;
      }

      final edge = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 7.5
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round;
      final top = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 4.4
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round;
      // Connected streets after the others and chosen ones last, so that they lie on top where streets share a stretch.
      final order = List.generate(town.houses.length, (i) => i)..sort((a, b) => (onOf(a) * 2 + (stars[a].linked ? 1 : 0)).compareTo(onOf(b) * 2 + (stars[b].linked ? 1 : 0)));
      for (final i in order) {
        if (i >= stars.length) continue;
        final s = stars[i];
        final t = onOf(i);
        final way = line(town.houses[i].street);
        canvas.drawPath(way, edge..color = Color.lerp(s.linked ? kerb : (s.nearby ? kerbFar : kerbOff), violetEdge, t)!);
        final topColor = Color.lerp(road, violet, t)!;
        if (s.nearby && t < 0.5) {
          canvas.drawPath(dashPath(way, dashArray: CircularIntervalList([3.5, 7])), top..color = topColor);
        } else {
          canvas.drawPath(way, top..color = topColor);
        }
        final m = s.moving;
        if (m == null) continue;
        final metric = way.computeMetrics().firstOrNull;
        if (metric == null) continue;
        final all = metric.length;
        final len = all * m.progress.clamp(0.03, 1.0);
        final piece = m.incoming ? metric.extractPath(all - len, all) : metric.extractPath(0, len);
        canvas.drawPath(piece, top..color = m.incoming ? green : busy);
      }
      canvas.restore();
    }

    if (layer == _Layer.lights) {
      // The lights on the streets, and the ripples on the ground where they arrive.
      final ck = clock;
      if (ck != null && g >= 0.9) {
        final now = (ck.value.inMicroseconds / 1e6) % 60;
        // This device sends out a slow pulse along the ground: two rings, half a beat apart, that spread and fade.
        const beat = 2.5; // divides the 60 s the clock wraps at, so the rings never jump
        for (final lag in const [0.0, beat / 2]) {
          final t = ((now + lag) % beat) / beat;
          final e = Curves.easeOutCubic.transform(t);
          final r = grid.a * (0.7 + 2.1 * e);
          final ring = Rect.fromCenter(center: grid.mid, width: r * 2, height: r * 2 * grid.b / grid.a);
          final fade = (1 - t) * (1 - t);
          canvas.drawOval(ring, Paint()..color = spark.withValues(alpha: 0.16 * fade));
          canvas.drawOval(ring, Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.6
            ..color = spark.withValues(alpha: 0.7 * fade));
        }
        Offset spot(List<Offset> l, double u) {
          final f = u.clamp(0.0, 1.0) * (l.length - 1);
          final a = l[f.toInt()];
          return a + (l[math.min(f.toInt() + 1, l.length - 1)] - a) * (f % 1);
        }

        void light(List<Offset> l, double p, double size, int tail, Color color) {
          if (p <= 0 || p >= 1) return;
          for (var i = 0; i < tail; i++) {
            final u = p - i * 0.024;
            if (u < 0) break;
            final a = (1 - i / tail) * math.min(1, p * 8) * math.min(1, (1 - p) * 8);
            canvas.drawCircle(spot(l, u), size * math.max(0.25, 1 - i * 0.09), Paint()..color = color.withValues(alpha: a.clamp(0.0, 1.0)));
          }
        }

        void ripple(Offset at, double t, double reach, double strength, Color color) {
          if (t <= 0 || t >= 1) return;
          final r = 27 + reach * (1 - math.pow(1 - t, 3));
          canvas.drawOval(
            Rect.fromLTWH(at.dx - r, at.dy - r / 2, r * 2, r),
            Paint()
              ..style = PaintingStyle.stroke
              ..strokeWidth = 2.6 - 1.6 * t
              ..color = color.withValues(alpha: (strength * math.pow(1 - t, 1.5)).clamp(0.0, 1.0)),
          );
        }

        for (var i = 0; i < stars.length && i < town.houses.length; i++) {
          final s = stars[i];
          final h = town.houses[i];
          final t = s.moving;
          if (t != null) {
            for (var k = 0; k <= 2; k++) {
              final age = ((now / 1.5 + k / 3) % 1) * 1.5;
              light(t.incoming ? h.back : h.street, age / 1.05, 3.1, 7, t.incoming ? green : busy);
              if (!t.incoming) ripple(h.at, (age - 1.05) / 0.45, 10, 0.5, violet);
            }
          } else if (onOf(i) > 0.5) {
            final age = ((now / 2 + i * 0.31) % 1) * 2;
            light(h.street, age / 1.2, 1.9, 7, Colors.white);
            ripple(h.at, (age - 1.2) / 0.75, 12, 0.5, violet);
          } else if (s.linked || s.nearby) {
            final age = ((now / 3.75 + i * 0.37) % 1) * 3.75;
            light(i % 2 == 1 || s.nearby ? h.back : h.street, age / 1.7, 2.5, 6, spark);
          }
        }
        shots.removeWhere((s) => (ck.value - s.start).inMilliseconds > 1400);
        for (final sh in shots) {
          final i = index[sh.code];
          if (i == null || i >= town.houses.length || (i < 0 && !sh.done)) continue;
          final t = (ck.value - sh.start).inMicroseconds / 1e6;
          if (!sh.done) {
            final h = town.houses[i];
            light(h.street, t / 0.42, 4, 10, violet);
            ripple(h.at, (t - 0.38) / 0.75, 24, 0.9, violet);
          } else {
            final at = sh.incoming || i < 0 ? grid.mid : town.houses[i].at;
            for (final late in const [0.0, 0.16, 0.32]) {
              ripple(at, t - late, 34, 0.9, green);
            }
            final p = (t / 0.9).clamp(0.0, 1.0);
            if (p < 1) {
              for (var k = 0; k < 12; k++) {
                final a = k / 12 * _turn + 0.2;
                final r = (30 + 40 * (1 - math.pow(1 - p, 3)) * (0.75 + k % 3 * 0.2));
                canvas.drawCircle(at + Offset(math.cos(a) * r, math.sin(a) * r / 2 - 14 * math.sin(p * math.pi)), 3 * (1 - p * 0.6), Paint()..color = green.withValues(alpha: 1 - p));
              }
            }
          }
        }
      }
    }

    if (layer == _Layer.houses) {
      // The houses, the ones further back first. They rise when the map appears.
      canvas.save();
      canvas.translate(0, grid.mid.dy);
      canvas.scale(1, 0.8 + 0.2 * g);
      canvas.translate(0, -grid.mid.dy);
      fade();
      final houseOrder = List.generate(town.houses.length + 1, (k) => k - 1)..sort((a, b) => (a < 0 ? grid.mid.dy : town.houses[a].at.dy).compareTo(b < 0 ? grid.mid.dy : town.houses[b].at.dy));
      for (final i in houseOrder) {
        if (i < 0) {
          _house(canvas, grid, grid.mid, HouseKind.me, 1, progress, false, dark);
          continue;
        }
        if (i >= stars.length) continue;
        final s = stars[i];
        _house(canvas, grid, town.houses[i].at, _kindOf(s), onOf(i), s.moving?.progress, s.moving?.incoming ?? false, dark);
      }
      canvas.restore();
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(_MapPainter o) => true;
}

/// What belongs to a house: the sign on a post above it, and its name below. All of it, house included, can be tapped.
class _Place extends StatefulWidget {
  const _Place({
    super.key,
    required this.at,
    required this.kind,
    required this.icon,
    required this.text,
    required this.name,
    this.room = 100,
    this.bare = false,
    this.far,
    required this.on,
    required this.checked,
    required this.quiet,
    required this.sketch,
    required this.big,
    this.checkbox = false,
    required this.label,
    required this.onTap,
  });
  final Offset at;
  final double room;
  final HouseKind kind;
  final Glyph icon;
  final String? text, far;
  final String name, label;
  final bool on, checked, quiet, sketch, big, checkbox;

  /// Only the sign: one of several on a shared building, which has one name for all.
  final bool bare;
  final VoidCallback onTap;

  @override
  State<_Place> createState() => _PlaceState();
}

class _PlaceState extends State<_Place> with TickerProviderStateMixin {
  late final _born = AnimationController.unbounded(vsync: this);
  late final _turn = AnimationController(vsync: this, duration: const Duration(milliseconds: 220), value: widget.on ? 1 : 0);
  late final _check = AnimationController.unbounded(vsync: this, value: widget.checked ? 1 : 0);
  bool _down = false;
  bool _focused = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (context.still) {
        _born.value = 1;
      } else {
        springTo(_born, 1, 0.55, 180);
      }
    });
  }

  @override
  void didUpdateWidget(_Place old) {
    super.didUpdateWidget(old);
    if (old.on != widget.on) widget.on ? _turn.forward() : _turn.reverse();
    if (old.checked != widget.checked) {
      if (context.still) {
        _check.value = widget.checked ? 1 : 0;
      } else {
        springTo(_check, widget.checked ? 1 : 0, 0.5, 520);
      }
    }
  }

  @override
  void dispose() {
    _born.dispose();
    _turn.dispose();
    _check.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final sign = widget.big ? 42.0 : 36.0;
    final above = widget.kind.tall + 10 + sign;
    final rim = widget.quiet ? c.edge : (c.dark ? const Color(0xFF8B74FF) : const Color(0xFFA594FF));
    final low = widget.quiet ? c.edge : (c.dark ? const Color(0xFF4A3F86) : const Color(0xFFB3A3EE));
    final nameStyle = withWeight(Txt.small, 700).copyWith(fontSize: 12, height: 16 / 12);
    return Positioned(
      left: widget.at.dx - widget.room / 2,
      top: widget.at.dy - above,
      width: widget.room,
      // The map is a drawing that already scales with the screen: its names grow only a little with large text, or
      // they would cover each other. The full names are in the heading and the send list, and read out as they are.
      child: MediaQuery.withClampedTextScaling(
        maxScaleFactor: 1.1,
        child: Semantics(
        button: !widget.checkbox,
        checked: widget.checkbox ? widget.checked : null,
        label: widget.label,
        child: ExcludeSemantics(
          child: FocusableActionDetector(
            onShowFocusHighlight: (v) => setState(() => _focused = v),
            actions: {ActivateIntent: CallbackAction<ActivateIntent>(onInvoke: (_) => widget.onTap())},
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTapDown: (_) => setState(() => _down = true),
              onTapUp: (_) => setState(() => _down = false),
              onTapCancel: () => setState(() => _down = false),
              onTap: widget.onTap,
              child: AnimatedScale(
                scale: _down ? 0.95 : 1,
                duration: const Duration(milliseconds: 120),
                child: AnimatedBuilder(
                  animation: Listenable.merge([_born, _turn, _check]),
                  builder: (context, _) {
                    final turn = _turn.value;
                    final check = _check.value;
                    return Transform.scale(
                      scale: _born.value,
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        SizedBox.square(
                          dimension: sign,
                          child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
                            Positioned.fill(child: CustomPaint(painter: _SignPainter(turn, widget.sketch, rim, low, c.surface, _focused ? c.accent : null))),
                            if (widget.text != null)
                              Text(widget.text!, maxLines: 1, softWrap: false, style: withWeight(Txt.small, 700).copyWith(fontSize: 13, height: 16 / 13, color: Colors.white))
                            else
                              Icon24(widget.icon, size: widget.big ? 23 : 20, color: widget.on ? Colors.white : (widget.quiet ? c.muted : c.accent)),
                            if (check > 0.01)
                              Positioned(
                                right: -7,
                                top: -7,
                                child: Transform.rotate(
                                  angle: (check - 1) * 40 * math.pi / 180,
                                  child: Transform.scale(
                                    scale: check,
                                    child: Container(
                                      width: 21,
                                      height: 21,
                                      padding: const EdgeInsets.all(2.5),
                                      decoration: BoxDecoration(color: c.page, shape: BoxShape.circle),
                                      child: Container(decoration: const BoxDecoration(color: green, shape: BoxShape.circle), alignment: Alignment.center, child: const Icon24(Ico.Check, size: 10, color: Colors.white)),
                                    ),
                                  ),
                                ),
                              ),
                          ]),
                        ),
                        if (widget.bare)
                          // A short name under the sign, so each one in a shared building can be told apart.
                          Container(
                            margin: const EdgeInsets.only(top: 3),
                            padding: const EdgeInsets.symmetric(horizontal: 5),
                            decoration: BoxDecoration(color: c.page.withValues(alpha: 0.9), borderRadius: BorderRadius.circular(99)),
                            child: Text(widget.name.split(' ').first, maxLines: 1, overflow: TextOverflow.ellipsis, style: nameStyle.copyWith(fontSize: 10, height: 13 / 10, color: widget.checked ? c.accent : (widget.quiet ? c.muted : c.text))),
                          )
                        else ...[
                        SizedBox(height: widget.kind.tall + 24),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6),
                          decoration: BoxDecoration(color: c.page.withValues(alpha: 0.9), borderRadius: BorderRadius.circular(99)),
                          child: Text(widget.name,
                              maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: nameStyle.copyWith(color: widget.checked ? c.accent : (widget.quiet ? c.muted : c.text))),
                        ),
                        if (widget.far != null)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6),
                            decoration: BoxDecoration(color: c.page.withValues(alpha: 0.9), borderRadius: BorderRadius.circular(99)),
                            child: Text(widget.far!, maxLines: 1, style: Txt.small.copyWith(fontSize: 11, height: 14 / 11, color: c.ok)),
                          ),
                        ],
                      ]),
                    );
                  },
                ),
              ),
            ),
          ),
        ),
      ),
      )
    );
  }
}

class _SignPainter extends CustomPainter {
  _SignPainter(this.turn, this.sketch, this.rim, this.low, this.surface, this.focus);
  final double turn;
  final bool sketch;
  final Color rim, low, surface;
  final Color? focus;

  @override
  void paint(Canvas canvas, Size size) {
    final round = Radius.circular(size.width * 0.31);
    final mid = size.width / 2;
    canvas.drawLine(Offset(mid, size.height), Offset(mid, size.height + 11), Paint()
      ..strokeWidth = 2
      ..color = Color.lerp(rim, violetEdge, turn)!);
    final flat = sketch && turn < 0.5;
    if (!flat) canvas.drawRRect(RRect.fromRectAndRadius(const Offset(0, 4) & size, round), Paint()..color = Color.lerp(low, violetEdge, turn)!);
    final faceRect = RRect.fromRectAndRadius(Offset.zero & size, round);
    canvas.drawRRect(faceRect, Paint()..color = Color.lerp(surface, violet, turn)!);
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    if (flat) {
      canvas.drawPath(dashPath(Path()..addRRect(faceRect), dashArray: CircularIntervalList([4, 3.5])), stroke..color = rim);
    } else if (turn < 1) {
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(0.75, 0.75, size.width - 1.5, size.height - 1.5), round), stroke..color = rim.withValues(alpha: 1 - turn));
    }
    if (focus != null) {
      canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-5, -5, 0, 0).expandToInclude(Rect.fromLTWH(-5, -5, size.width + 10, size.height + 14)), Radius.circular(round.x + 5)),
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 3
            ..color = focus!);
    }
  }

  @override
  bool shouldRepaint(_SignPainter o) => o.turn != turn || o.sketch != sketch || o.rim != rim || o.low != low || o.surface != surface || o.focus != focus;
}
