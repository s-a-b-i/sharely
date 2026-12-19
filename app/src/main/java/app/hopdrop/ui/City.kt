package app.hopdrop.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hopdrop.core.Transfer
import app.hopdrop.core.Way
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

/** A device on the map: a saved one, or one found on the same Wi-Fi. */
data class Star(val code: String, val name: String, val platform: String, val linked: Boolean, val nearby: Boolean, val moving: Transfer? = null, val text: String? = null, val way: Way? = null)

const val MAX_STARS = 8

private const val TURN = 2 * PI.toFloat()

private enum class HouseKind(val tall: Float, val floors: Int) { Me(46f, 5), Linked(34f, 4), Saved(25f, 3), Nearby(28f, 3) }

private val Star.kind get() = if (linked) HouseKind.Linked else if (nearby) HouseKind.Nearby else HouseKind.Saved

/** A device on the map. [deg] and [km] are known when both share their location. */
private data class Spot(val code: String, val kind: HouseKind, val deg: Int?, val km: Float)

private class House(val lot: Lot, val at: Offset, val turns: List<Lot>, val street: List<Offset>) {
    val back = street.asReversed()
}

private class Town(val grid: Grid, val houses: List<House>)

/** Moves directions that are too close together apart, so that no device covers another. */
private fun spread(angles: FloatArray) {
    val n = angles.size
    if (n < 2) return
    val gap = min(0.95f, TURN / n * 0.82f)
    val order = angles.indices.sortedBy { angles[it] }
    repeat(80) {
        for (at in 0 until n) {
            val i = order[at]
            val j = order[(at + 1) % n]
            val short = gap - (angles[j] + (if (at == n - 1) TURN else 0f) - angles[i])
            if (short > 0) {
                angles[i] -= short / 2
                angles[j] += short / 2
            }
        }
    }
}

/** What a device covers: its sign and house, and its name below. */
private fun covers(p: Offset, kind: HouseKind, far: Boolean, dp: Float) = listOf(
    Rect(p.x - 21 * dp, p.y - (kind.tall + 48) * dp, p.x + 21 * dp, p.y + 10 * dp),
    Rect(p.x - 50 * dp, p.y + 10 * dp, p.x + 50 * dp, p.y + (if (far) 46 else 32) * dp),
)

private fun shared(a: List<Rect>, b: List<Rect>): Float {
    var sum = 0f
    for (p in a) for (q in b) sum += max(0f, min(p.right, q.right) - max(p.left, q.left)) * max(0f, min(p.bottom, q.bottom) - max(p.top, q.top))
    return sum
}

/** How far out something lies that is [km] away; 1000 km and more lie at the edge. */
private fun outAt(km: Float) = 0.72f + 0.28f * min(1f, log10(1 + km) / 3)

/**
 * Where everything lies. A device whose place is known lies in its real direction, north is up, and further out the
 * further away it is; the others share out the circle. Each gets a lot where neither its house nor its name covers
 * another one. Sizes in pixels.
 */
private fun plan(stars: List<Spot>, w: Float, h: Float, dp: Float): Town {
    val side = 52 * dp
    val top = 84 * dp
    val under = 46 * dp
    val grid = Grid(Offset(w / 2, (top + h - under) / 2 + 6 * dp), 29 * dp, 14.5f * dp)
    val rx = w / 2 - side
    val ry = max(20 * dp, (h - under - top) / 2)
    val angles = FloatArray(stars.size) { i ->
        val s = stars[i]
        val turn = if (s.deg != null) s.deg / 360f - 0.25f else -0.62f + i / stars.size.toFloat() + (Random(s.code.hashCode()).nextFloat() - 0.5f) * 0.045f
        ((turn + 1.5f) % 1 - 0.5f) * TURN
    }
    if (stars.any { it.deg != null }) spread(angles)
    val used = hashSetOf(Lot(0f, 0f))
    val full = covers(grid.mid, HouseKind.Me, false, dp).toMutableList()
    val houses = stars.mapIndexed { n, s ->
        val far = if (s.deg != null) outAt(s.km) else when (s.kind) { HouseKind.Linked -> 0.78f; HouseKind.Saved -> 0.9f; else -> 1f }
        val wish = grid.mid + Offset(cos(angles[n]) * rx * far, sin(angles[n]) * ry * far)
        val close = grid.near(wish)
        var lot = close
        var best = Float.MAX_VALUE
        for (di in -7..7) for (dj in -7..7) {
            val l = Lot(close.i + di, close.j + dj)
            val p = grid.at(l)
            if (l in used || p.x < side - 4 * dp || p.x > w - side + 4 * dp || p.y < top || p.y > h - under + 4 * dp) continue
            val cost = (p - wish).getDistance() + shared(covers(p, s.kind, s.deg != null || s.kind == HouseKind.Saved, dp), full) * 0.25f / dp
            if (cost < best) {
                best = cost
                lot = l
            }
        }
        used += lot
        full += covers(grid.at(lot), s.kind, s.deg != null || s.kind == HouseKind.Saved, dp)
        val turns = route(lot)
        House(lot, grid.at(lot), turns, smooth(turns.map(grid::at), 7 * dp))
    }
    return Town(grid, houses)
}

// ---------- houses ----------

private class Paint(val roof: Color, val left: Color, val right: Color, val ledge: Color, val glass: Color, val lit: Color) {
    fun to(b: Paint, t: Float) = if (t <= 0) this else Paint(lerp(roof, b.roof, t), lerp(left, b.left, t), lerp(right, b.right, t), lerp(ledge, b.ledge, t), lerp(glass, b.glass, t), lerp(lit, b.lit, t))
}

private val FULL = Paint(Color(0xFF9B84FF), Color(0xFF6C4CF5), Color(0xFF5136CB), Color(0xFF8268FB), Color(0xFF8A70FA), Color.White)
private val LINKED = Paint(Color(0xFFF3EFFF), Color(0xFFCDC1F7), Color(0xFFB4A4F0), Color(0xFFE0D8FB), Color(0xFFA08EE6), Color.White)
private val SAVED = Paint(Color(0xFFF6F5FA), Color(0xFFE2DFEC), Color(0xFFD2CEDF), Color(0xFFEBE9F2), Color(0xFFC4BFD4), Color(0xFFF3F2F8))
private val LINKED_DARK = Paint(Color(0xFF6656A8), Color(0xFF4E4189), Color(0xFF3D326F), Color(0xFF58499A), Color(0xFF7C6BC8), Color(0xFFE4DCFF))
private val SAVED_DARK = Paint(Color(0xFF45434F), Color(0xFF35333E), Color(0xFF2A2832), Color(0xFF3C3A46), Color(0xFF55525F), Color(0xFF6D6A78))

private fun Path.add(p: List<Offset>) {
    moveTo(p[0].x, p[0].y)
    for (k in 1 until p.size) lineTo(p[k].x, p[k].y)
    close()
}

/**
 * The house of a device. One that is only nearby is still a drawing, with dashed edges; an offline one is grey. While
 * files move, its windows light up floor by floor: [part] is how much has arrived.
 */
private fun DrawScope.house(grid: Grid, at: Offset, kind: HouseKind, on: Float, part: Float?, incoming: Boolean, dark: Boolean, path: Path) {
    val dp = density
    val high = kind.tall * dp
    val f = if (kind == HouseKind.Me) 0.48f else 0.42f
    val body = grid.box(at, f, high)
    val sketch = kind == HouseKind.Nearby && on < 0.5f
    val quiet = when (kind) { HouseKind.Me -> FULL; HouseKind.Saved -> if (dark) SAVED_DARK else SAVED; else -> if (dark) LINKED_DARK else LINKED }
    val p = quiet.to(FULL, on)
    val line = Color(0xFFA594FF)
    val dash = Stroke(1 * dp, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3 * dp, 2.4f * dp)))
    fun face(c: List<Offset>, color: Color) {
        path.rewind()
        path.add(c)
        if (sketch) {
            drawPath(path, if (dark) Color(0xD01C1B24) else Color(0xD0FFFFFF))
            drawPath(path, line, style = dash)
        } else drawPath(path, color)
    }
    fun box(b: Faces) {
        face(b.left, p.left)
        face(b.right, p.right)
        face(b.roof, p.roof)
    }
    if (!sketch) box(grid.box(at, f + 0.06f, 2.5f * dp))
    box(body)
    if (!sketch) face(grid.box(at, f * 0.8f, 0f, high).roof, p.ledge)
    box(grid.box(at, f * 0.34f, 5 * dp, high))
    val lit = if (incoming) Color(0xFFB9F5D3) else p.lit
    for (r in 0 until kind.floors) {
        val v = (r + 0.3f) / kind.floors
        path.rewind()
        for (k in 0..2) {
            val u = 0.12f + k * 0.28f
            // The door is in the middle of the ground floor.
            path.add(pane(body.left, u, u + 0.18f, if (r == 0 && k == 1) 0.015f else v, v + 0.46f / kind.floors))
            path.add(pane(body.right, u, u + 0.18f, v, v + 0.46f / kind.floors))
        }
        if (sketch) drawPath(path, line, style = Stroke(0.6f * dp))
        else drawPath(path, if (if (part == null) r % 2 == 0 else (r + 0.5f) / kind.floors < part) lit else p.glass)
    }
}

// ---------- what happens once ----------

private class Shot(val code: String, val done: Boolean, val incoming: Boolean) {
    val age = Animatable(0f)
}

/**
 * The heart of the home screen, the same as on the website: the devices as houses in a small city. This phone is the tall
 * one in the middle, and a street leads to every other. House and street take on full colour when the device is chosen;
 * while files go there the street fills up, lights run along it and the windows light up.
 */
@Composable
fun CityMap(stars: List<Star>, chosen: List<String>, progress: Float?, modifier: Modifier = Modifier, onTap: (Star) -> Unit, onCentre: () -> Unit) {
    BoxWithConstraints(modifier.fillMaxSize()) {
        val dp = LocalDensity.current.density
        val w = constraints.maxWidth.toFloat()
        val h = constraints.maxHeight.toFloat()
        val spots = stars.map { s ->
            val way = s.way?.takeIf { !it.here }
            Spot(s.code, s.kind, way?.let { (it.deg / 5).roundToInt() * 5 }, way?.km?.let { if (it < 10) (it * 10).roundToInt() / 10f else it.roundToInt().toFloat() } ?: 0f)
        }
        val town = remember(spots, w, h) { plan(spots, w, h, dp) }
        val grid = town.grid
        val dark = C.dark
        // The old picture stays until the new one is ready.
        val back by produceState<ImageBitmap?>(null, town, dark) {
            value = withContext(Dispatchers.Default) { city(w.toInt(), h.toInt(), grid, listOf(Lot(0f, 0f)) + town.houses.map { it.lot }, town.houses.map { it.turns }, dark, 0.66f * dp) }
        }

        val time = rememberInfiniteTransition(label = "city")
        // One minute that starts over; everything that repeats fits into it. Read only while drawing.
        val clock = time.animateFloat(0f, 60f, infiniteRepeatable(tween(60_000, easing = LinearEasing)), label = "clock")
        val grown = remember { Animatable(0f) }
        LaunchedEffect(Unit) { grown.animateTo(1f, spring(0.68f, 130f)) }

        // A light shoots to every device that was just chosen, and bursts where files have just arrived.
        val shots = remember { mutableStateListOf<Shot>() }
        val before = remember { Array(2) { emptyMap<String, Boolean>() } }
        val moving = stars.filter { it.moving != null }.associate { it.code to it.moving!!.incoming }
        LaunchedEffect(chosen, moving.keys) {
            val now = chosen.associateWith { true }
            for (c in now.keys - before[0].keys) shots += Shot(c, done = false, incoming = false)
            for ((c, incoming) in before[1]) if (c !in moving) shots += Shot(c, done = true, incoming = incoming)
            before[0] = now
            before[1] = moving
        }
        for (s in shots.toList()) key(s) {
            LaunchedEffect(s) {
                s.age.animateTo(1.4f, tween(1400, easing = LinearEasing))
                shots -= s
            }
        }

        val violet = Violet
        val on = stars.map { s -> key(s.code) { animateFloatAsState(if (s.code in chosen) 1f else 0f, tween(260), label = "on") } }
        val kerb = if (dark) Color(0xFF4A3F86) else Color(0xFFCFC5F3)
        val kerbFar = if (dark) Color(0xFF38334F) else Color(0xFFDDD5F8)
        val kerbOff = if (dark) Color(0xFF34323E) else Color(0xFFDEDAE9)
        val road = if (dark) Color(0xFF211F2B) else Color.White
        val busy = if (dark) Color(0xFFD8CFFF) else Color(0xFF3F22C4)
        val spark = if (dark) Color(0xFFA594FF) else Color(0xFF6C4CF5)

        // Ground and streets. What stands still is drawn once and kept.
        Box(
            Modifier.fillMaxSize().graphicsLayer { alpha = grown.value.coerceIn(0f, 1f) }.drawWithCache {
                val ways = town.houses.map { c ->
                    Path().apply {
                        moveTo(c.street[0].x, c.street[0].y)
                        for (p in c.street.drop(1)) lineTo(p.x, p.y)
                    }
                }
                val measure = ways.map { PathMeasure().apply { setPath(it, false) } }
                val piece = Path()
                val edge = Stroke(7.5f * dp, cap = StrokeCap.Round, join = StrokeJoin.Round)
                val top = Stroke(4.4f * dp, cap = StrokeCap.Round, join = StrokeJoin.Round)
                val dashed = Stroke(4.4f * dp, cap = StrokeCap.Round, join = StrokeJoin.Round, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.5f * dp, 7 * dp)))
                onDrawBehind {
                    back?.let { drawImage(it, alpha = if (dark) 0.8f else 0.6f) }
                    // Connected streets after the others and chosen ones last, so that they lie on top where streets share a stretch.
                    for (i in ways.indices.sortedBy { (on.getOrNull(it)?.value ?: 0f) * 2 + if (stars.getOrNull(it)?.linked == true) 1 else 0 }) {
                        val s = stars.getOrNull(i) ?: continue
                        val t = on[i].value
                        drawPath(ways[i], lerp(if (s.linked) kerb else if (s.nearby) kerbFar else kerbOff, VioletEdge, t), style = edge)
                        drawPath(ways[i], lerp(road, violet, t), style = if (s.nearby && t < 0.5f) dashed else top)
                        val m = s.moving ?: continue
                        val all = measure[i].length
                        val len = all * m.progress.coerceIn(0.03f, 1f)
                        piece.rewind()
                        if (m.incoming) measure[i].getSegment(all - len, all, piece) else measure[i].getSegment(0f, len, piece)
                        drawPath(piece, if (m.incoming) Green else busy, style = top)
                    }
                }
            },
        )

        // The lights on the streets, and the ripples on the ground where they arrive.
        Canvas(Modifier.fillMaxSize()) {
            if (grown.value < 0.9f) return@Canvas
            val now = clock.value
            fun spot(line: List<Offset>, u: Float): Offset {
                val f = u.coerceIn(0f, 1f) * line.lastIndex
                val a = line[f.toInt()]
                return a + (line[min(f.toInt() + 1, line.lastIndex)] - a) * (f % 1)
            }
            fun light(line: List<Offset>, p: Float, size: Float, tail: Int, color: Color) {
                if (p <= 0 || p >= 1) return
                for (i in 0 until tail) {
                    val u = p - i * 0.024f
                    if (u < 0) break
                    drawCircle(color, size * dp * max(0.25f, 1 - i * 0.09f), spot(line, u), (1 - i / tail.toFloat()) * min(1f, p * 8) * min(1f, (1 - p) * 8))
                }
            }
            fun ripple(at: Offset, t: Float, reach: Float, strength: Float, color: Color) {
                if (t <= 0 || t >= 1) return
                val r = (27 + reach * (1 - (1 - t).pow(3))) * dp
                drawOval(color, Offset(at.x - r, at.y - r / 2), Size(r * 2, r), strength * (1 - t).pow(1.5f), Stroke((2.6f - 1.6f * t) * dp))
            }
            stars.forEachIndexed { i, s ->
                val c = town.houses.getOrNull(i) ?: return@forEachIndexed
                val t = s.moving
                if (t != null) for (k in 0..2) {
                    val age = ((now / 1.5f + k / 3f) % 1) * 1.5f
                    val color = if (t.incoming) Green else busy
                    light(if (t.incoming) c.back else c.street, age / 1.05f, 3.1f, 7, color)
                    if (!t.incoming) ripple(c.at, (age - 1.05f) / 0.45f, 10f, 0.5f, violet)
                } else if (s.code in chosen) {
                    val age = ((now / 2f + i * 0.31f) % 1) * 2
                    light(c.street, age / 1.2f, 1.9f, 7, Color.White)
                    ripple(c.at, (age - 1.2f) / 0.75f, 12f, 0.5f, violet)
                } else if (s.linked || s.nearby) {
                    val age = ((now / 3.75f + i * 0.37f) % 1) * 3.75f
                    light(if (i % 2 == 1 || s.nearby) c.back else c.street, age / 1.7f, 2.5f, 6, spark)
                }
            }
            for (s in shots) {
                val c = town.houses.getOrNull(stars.indexOfFirst { it.code == s.code }) ?: continue
                val t = s.age.value
                if (!s.done) {
                    light(c.street, t / 0.42f, 4f, 10, violet)
                    ripple(c.at, (t - 0.38f) / 0.75f, 24f, 0.9f, violet)
                } else {
                    val at = if (s.incoming) grid.mid else c.at
                    for (late in floatArrayOf(0f, 0.16f, 0.32f)) ripple(at, (t - late) / 1f, 34f, 0.9f, Green)
                    val p = (t / 0.9f).coerceIn(0f, 1f)
                    if (p < 1) repeat(12) { k ->
                        val a = k / 12f * TURN + 0.2f
                        val r = (30 + 40 * (1 - (1 - p).pow(3)) * (0.75f + k % 3 * 0.2f)) * dp
                        drawCircle(Green, 3 * dp * (1 - p * 0.6f), at + Offset(cos(a) * r, sin(a) * r / 2 - 14 * dp * sin(p * PI.toFloat())), 1 - p)
                    }
                }
            }
        }

        // The houses, the ones further back first. They rise when the map appears.
        Box(
            Modifier.fillMaxSize().graphicsLayer {
                alpha = grown.value.coerceIn(0f, 1f)
                scaleY = 0.8f + 0.2f * grown.value
                transformOrigin = TransformOrigin(0.5f, grid.mid.y / h)
            }.drawWithCache {
                val path = Path()
                val order = (-1..town.houses.lastIndex).sortedBy { if (it < 0) grid.mid.y else town.houses[it].at.y }
                onDrawBehind {
                    for (i in order) {
                        if (i < 0) {
                            house(grid, grid.mid, HouseKind.Me, 1f, progress, false, dark, path)
                            continue
                        }
                        val s = stars.getOrNull(i) ?: continue
                        house(grid, town.houses[i].at, s.kind, on[i].value, s.moving?.progress, s.moving?.incoming == true, dark, path)
                    }
                }
            },
        )

        Place(
            grid.mid, HouseKind.Me, Icons.Smartphone, progress?.let { "${(it * 100).toInt()}%" }, "This phone", null, on = true, checked = false, quiet = false, sketch = false, big = true,
            Modifier.clearAndSetSemantics {
                contentDescription = if (progress != null) "${(progress * 100).toInt()} percent, show details" else "Show this phone's QR code"
                role = Role.Button
                onClick { onCentre(); true }
            },
            onCentre,
        )
        if (stars.any { it.way?.here == false }) Text(
            "N", Modifier.align(Alignment.TopCenter), style = Type.Small.copy(fontSize = 12.sp, lineHeight = 15.sp, fontWeight = FontWeight.Bold), color = C.accent,
        )
        stars.forEachIndexed { i, s ->
            val c = town.houses.getOrNull(i) ?: return@forEachIndexed
            key(s.code) {
                val picked = s.code in chosen
                Place(
                    c.at, s.kind, deviceIcon(s.platform), null, s.moving?.let { "${s.name.substringBefore(' ')} ${(it.progress * 100).toInt()}%" } ?: s.name, s.way?.text ?: s.text,
                    on = picked, checked = picked, quiet = !s.linked && !s.nearby, sketch = s.nearby, big = false,
                    Modifier.clearAndSetSemantics {
                        contentDescription = when {
                            s.nearby -> "Connect to ${s.name}"
                            s.linked -> "Send to ${s.name}, connected${s.way?.let { ", ${it.text}" }.orEmpty()}"
                            else -> "${s.name}, ${s.text?.lowercase() ?: "not connected"}"
                        }
                        role = if (s.nearby) Role.Button else Role.Checkbox
                        if (!s.nearby) selected = picked
                        onClick { onTap(s); true }
                    },
                ) { onTap(s) }
            }
        }
    }
}

/** What belongs to a house: the sign on a post above it, and its name below. All of it, house included, can be tapped. */
@Composable
private fun Place(at: Offset, kind: HouseKind, icon: ImageVector, text: String?, name: String, far: String?, on: Boolean, checked: Boolean, quiet: Boolean, sketch: Boolean, big: Boolean, modifier: Modifier, onTap: () -> Unit) {
    val dp = LocalDensity.current.density
    val sign: Dp = if (big) 42.dp else 36.dp
    val above = kind.tall + 10 + sign.value
    val born = remember { Animatable(0f) }
    LaunchedEffect(Unit) { born.animateTo(1f, spring(0.55f, 180f)) }
    val turn by animateFloatAsState(if (on) 1f else 0f, tween(220), label = "sign")
    val check by animateFloatAsState(if (checked) 1f else 0f, spring(0.5f, 520f), label = "check")
    val surface = C.surface
    val rim = if (quiet) C.edge else if (C.dark) Color(0xFF8B74FF) else Color(0xFFA594FF)
    val low = if (quiet) C.edge else if (C.dark) Color(0xFF4A3F86) else Color(0xFFB3A3EE)
    Column(
        Modifier.offset { IntOffset((at.x - 50 * dp).toInt(), (at.y - above * dp).toInt()) }.then(modifier).press(onClick = onTap).graphicsLayer {
            scaleX = born.value
            scaleY = born.value
        }.width(100.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(Modifier.size(sign), contentAlignment = Alignment.Center) {
            Box(
                Modifier.fillMaxSize().drawWithCache {
                    val round = CornerRadius(size.width * 0.31f)
                    val dash = Stroke(1.5f * dp, pathEffect = PathEffect.dashPathEffect(floatArrayOf(4 * dp, 3.5f * dp)))
                    onDrawBehind {
                        val mid = size.width / 2
                        drawLine(lerp(rim, VioletEdge, turn), Offset(mid, size.height), Offset(mid, size.height + 11 * dp), 2 * dp)
                        val flat = sketch && turn < 0.5f
                        if (!flat) drawRoundRect(lerp(low, VioletEdge, turn), Offset(0f, 4 * dp), size, round)
                        drawRoundRect(lerp(surface, Violet, turn), cornerRadius = round)
                        if (flat) drawRoundRect(rim, cornerRadius = round, style = dash)
                        else if (turn < 1) drawRoundRect(rim.copy(alpha = 1 - turn), Offset(0.75f * dp, 0.75f * dp), Size(size.width - 1.5f * dp, size.height - 1.5f * dp), round, Stroke(1.5f * dp))
                    }
                },
            )
            if (text != null) Text(text, style = Type.Small.copy(fontSize = 13.sp, lineHeight = 16.sp, fontWeight = FontWeight.Bold), color = Color.White, maxLines = 1, softWrap = false)
            else Icon(icon, null, Modifier.size(if (big) 23.dp else 20.dp), if (on) Color.White else if (quiet) C.muted else C.accent)
            if (check > 0.01f) Box(
                Modifier.align(Alignment.TopEnd).offset(7.dp, (-7).dp).graphicsLayer {
                    scaleX = check
                    scaleY = check
                    rotationZ = (check - 1) * 40
                }.size(21.dp).background(C.page, CircleShape).padding(2.5.dp).background(Green, CircleShape),
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Check, null, Modifier.size(10.dp), Color.White) }
        }
        Spacer(Modifier.height((kind.tall + 24).dp))
        Text(
            name, Modifier.background(C.page.copy(alpha = 0.9f), CircleShape).padding(horizontal = 6.dp),
            style = Type.Small.copy(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Bold),
            color = if (checked) C.accent else if (quiet) C.muted else C.text, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center,
        )
        if (far != null) Text(
            far, Modifier.wrapContentWidth(unbounded = true).background(C.page.copy(alpha = 0.9f), CircleShape).padding(horizontal = 6.dp),
            style = Type.Small.copy(fontSize = 11.sp, lineHeight = 14.sp), color = if (quiet) C.muted else C.ok, maxLines = 1, softWrap = false,
        )
    }
}
