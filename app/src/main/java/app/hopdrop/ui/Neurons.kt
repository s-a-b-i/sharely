package app.hopdrop.ui

import androidx.compose.animation.animateColorAsState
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
import androidx.compose.foundation.layout.fillMaxSize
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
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
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hopdrop.core.Transfer
import app.hopdrop.core.Way
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.random.Random

/** A cell in the network: a saved device, or one found on the same Wi-Fi. */
data class Star(val code: String, val name: String, val platform: String, val linked: Boolean, val nearby: Boolean, val moving: Transfer? = null, val way: Way? = null)

const val MAX_STARS = 8

private const val TURN = 2 * PI.toFloat()

// ---------- shapes, the same as on the website (src/ui/neurons.ts) ----------

/** Points along a nerve from [a] to [b] that bends a little one way and then the other. */
private fun nerve(a: Offset, b: Offset, bend: Float, steps: Int = 40): List<Offset> {
    val d = b - a
    val side = Offset(-d.y, d.x)
    val c1 = a + d * 0.35f + side * bend
    val c2 = a + d * 0.7f - side * (bend * 0.8f)
    return List(steps + 1) { i ->
        val t = i / steps.toFloat()
        val u = 1 - t
        a * (u * u * u) + c1 * (3 * u * u * t) + c2 * (3 * u * t * t) + b * (t * t * t)
    }
}

/** Adds a nerve as a filled shape; [width] gives its half width at 0..1. */
private fun Path.thick(points: List<Offset>, width: (Float) -> Float) {
    val left = ArrayList<Offset>(points.size)
    val right = ArrayList<Offset>(points.size)
    points.forEachIndexed { i, p ->
        val d = points[min(i + 1, points.lastIndex)] - points[max(i - 1, 0)]
        val l = hypot(d.x, d.y).coerceAtLeast(0.01f)
        val n = Offset(-d.y / l, d.x / l) * width(i / points.lastIndex.toFloat())
        left += p + n
        right += p - n
    }
    moveTo(left[0].x, left[0].y)
    for (p in left.drop(1)) lineTo(p.x, p.y)
    for (p in right.asReversed()) lineTo(p.x, p.y)
    close()
}

/** Adds short branches all around a cell, some of them forked. */
private fun Path.branches(c: Offset, inside: Float, length: Float, count: Int, rnd: Random, base: Float) {
    fun at(a: Float, r: Float) = c + Offset(cos(a), sin(a)) * r
    repeat(count) { i ->
        val a = (i + (rnd.nextFloat() - 0.5f) * 0.7f) / count * TURN
        val line = nerve(at(a, inside * 0.7f), at(a + (rnd.nextFloat() - 0.5f) * 0.5f, inside + length * (0.55f + rnd.nextFloat() * 0.45f)), (rnd.nextFloat() - 0.5f) * 0.5f, 12)
        thick(line) { t -> base * (1 - t).pow(1.4f) + base * 0.08f }
        if (rnd.nextFloat() > 0.35f) {
            val s = a + if (rnd.nextBoolean()) 0.75f else -0.75f
            thick(nerve(line[7], line[7] + Offset(cos(s), sin(s)) * (length * 0.42f), 0.15f, 8)) { t -> base * 0.38f * (1 - t) + base * 0.08f }
        }
    }
}

private class Cell(val at: Offset, val line: List<Offset>, val shape: Path) {
    val back = line.asReversed()
}

private class Net(val mid: Offset, val cells: List<Cell>, val tissue: Path, val dots: List<Offset>, val fine: List<List<Offset>>)

/** A device on the map. [kind]: 0 connected, 1 saved, 2 nearby. [deg] and [km] are known when both share their location. */
private data class Spot(val code: String, val kind: Int, val deg: Int?, val km: Float)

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

/**
 * Where everything lies. A device whose place is known lies in its real direction, north is up, and further out the
 * further away it is; the others share out the circle. Sizes in pixels.
 */
private fun grow(stars: List<Spot>, w: Float, h: Float, dp: Float): Net {
    val mid = Offset(w / 2, h / 2 - 4 * dp)
    val rx = w / 2 - 54 * dp
    val ry = h / 2 - 50 * dp
    val angles = FloatArray(stars.size) { i ->
        val s = stars[i]
        val turn = if (s.deg != null) s.deg / 360f - 0.25f else -0.62f + i / stars.size.toFloat() + (Random(s.code.hashCode()).nextFloat() - 0.5f) * 0.045f
        ((turn + 1.5f) % 1 - 0.5f) * TURN
    }
    if (stars.any { it.deg != null }) spread(angles)
    val cells = stars.mapIndexed { i, (code, kind, deg, km) ->
        val own = Random(code.hashCode())
        own.nextFloat()
        val a = angles[i]
        val far = if (deg != null) outAt(km) else when (kind) { 0 -> 0.78f; 1 -> 0.9f; else -> 1f }
        val at = mid + Offset(cos(a) * rx * far, sin(a) * ry * far)
        val line = nerve(mid, at, (if (own.nextBoolean()) 1 else -1) * (0.1f + own.nextFloat() * 0.1f), 60)
        Cell(at, line, Path().apply {
            thick(line) { t -> dp * (1.7f + 2f * (1 - t).pow(5) + 3.8f * t.pow(7)) }
            branches(at, 26 * dp, 30 * dp, 9, own, 4.2f * dp)
        })
    }
    // The fine tissue behind it: one tiny cell in each field of a grid, joined to its nearest neighbours.
    val rnd = Random(7)
    val across = max(1, sqrt(22 * w / h).roundToInt())
    val down = max(1, (22f / across).roundToInt())
    val dots = List(across * down) { i -> Offset((i % across + 0.12f + rnd.nextFloat() * 0.76f) * w / across, (i / across + 0.12f + rnd.nextFloat() * 0.76f) * h / down) }
    val fine = dots.flatMapIndexed { i, p ->
        dots.indices.sortedBy { (dots[it] - p).getDistanceSquared() }.slice(1..min(3, dots.lastIndex)).filter { it > i }.map { nerve(p, dots[it], (rnd.nextFloat() - 0.5f) * 0.5f, 14) }
    }
    val tissue = Path().apply {
        for (l in fine) {
            moveTo(l[0].x, l[0].y)
            for (p in l.drop(1)) lineTo(p.x, p.y)
        }
    }
    return Net(mid, cells, tissue, dots, fine)
}

/** How far out something lies that is [km] away; 1000 km and more lie at the edge. */
private fun outAt(km: Float) = 0.78f + 0.22f * min(1f, log10(1 + km) / 3)

/** A cell's outline: never quite round, and slowly changing its shape with [phase] 0..1. */
private fun DrawScope.soma(color: Color, c: Offset, r: Float, phase: Float, seed: Int, path: Path, stroke: Stroke? = null) {
    path.rewind()
    for (i in 0 until 40) {
        val a = i / 40f * TURN
        val k = r * (1 + 0.035f * sin(2 * a + TURN * phase + seed) + 0.022f * sin(3 * a - TURN * phase + seed * 1.7f))
        val p = c + Offset(cos(a), sin(a)) * k
        if (i == 0) path.moveTo(p.x, p.y) else path.lineTo(p.x, p.y)
    }
    path.close()
    if (stroke == null) drawPath(path, color) else drawPath(path, color, style = stroke)
}

// ---------- what happens once ----------

private class Shot(val code: String, val done: Boolean, val incoming: Boolean) {
    val age = Animatable(0f)
}

/**
 * The heart of the home screen, the same as on the website: the devices as a network of nerve cells on a heat map. This
 * phone is the plain dot in the middle, and a nerve leads to every device. It takes on full colour when the device is chosen and fills
 * up while files go through it. Impulses run along the nerves, quickly and to exactly those devices that get something.
 */
@Composable
fun Neurons(stars: List<Star>, chosen: List<String>, progress: Float?, modifier: Modifier = Modifier, onTap: (Star) -> Unit, onCentre: () -> Unit) {
    BoxWithConstraints(modifier.fillMaxSize()) {
        val dp = LocalDensity.current.density
        val w = constraints.maxWidth.toFloat()
        val h = constraints.maxHeight.toFloat()
        val spots = stars.map { s ->
            val way = s.way?.takeIf { !it.here }
            Spot(s.code, if (s.linked) 0 else if (s.nearby) 2 else 1, way?.let { (it.deg / 5).roundToInt() * 5 }, way?.km?.let { if (it < 10) (it * 10).roundToInt() / 10f else it.roundToInt().toFloat() } ?: 0f)
        }
        val net = remember(spots, w, h) { grow(spots, w, h, dp) }
        val dark = C.dark
        val warm by produceState<ImageBitmap?>(null, net, dark) {
            value = withContext(Dispatchers.Default) { heat(w, h, hills(w, h, net.mid, net.cells.mapIndexed { i, c -> c.at to spots[i].kind }, net.dots), dark, 1.6f / dp) }
        }

        val time = rememberInfiniteTransition(label = "net")
        // One minute that starts over; everything that repeats fits into it. Read only while drawing.
        val clock = time.animateFloat(0f, 60f, infiniteRepeatable(tween(60_000, easing = LinearEasing)), label = "clock")
        val grown = remember { Animatable(0f) }
        LaunchedEffect(Unit) { grown.animateTo(1f, spring(0.62f, 130f)) }

        // An impulse shoots to every device that was just chosen, and bursts where files have just arrived.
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
        val quiet = if (C.dark) Color(0xFF463F6B) else Color(0xFFCDC3F5)
        val far = if (C.dark) Color(0xFF3B3658) else Color(0xFFDAD2F7)
        val off = if (C.dark) Color(0xFF34343A) else Color(0xFFDFDBEA)
        val tissue = if (C.dark) Color(0xFF2A2738) else Color(0xFFE0DAF1)
        val spark = if (C.dark) Color(0xFFA594FF) else Color(0xFF6C4CF5)
        val busy = if (C.dark) Color(0xFFD8CFFF) else Color(0xFF3F22C4)
        val tints = stars.map { s -> animateColorAsState(if (s.code in chosen) violet else if (s.linked) quiet else if (s.nearby) far else off, tween(300), label = "nerve") }

        // What stands still is drawn once and kept.
        Box(
            Modifier.fillMaxSize().graphicsLayer {
                val g = grown.value
                alpha = g.coerceIn(0f, 1f)
                scaleX = 0.4f + 0.6f * g
                scaleY = scaleX
            }.drawWithCache {
                val fills = net.cells.map { c ->
                    Path().apply {
                        moveTo(c.line[0].x, c.line[0].y)
                        for (p in c.line.drop(1)) lineTo(p.x, p.y)
                    }
                }
                val measure = fills.map { PathMeasure().apply { setPath(it, false) } }
                val piece = Path()
                onDrawBehind {
                    warm?.let { drawImage(it, dstSize = IntSize(size.width.toInt(), size.height.toInt()), alpha = 0.55f) }
                    drawPath(net.tissue, tissue, style = Stroke(1.1f * dp))
                    net.dots.forEachIndexed { i, p -> drawCircle(tissue, (2.1f + i % 3 * 0.8f) * dp, p) }
                    net.cells.forEachIndexed { i, c ->
                        drawPath(c.shape, tints.getOrNull(i)?.value ?: quiet)
                        val t = stars.getOrNull(i)?.moving ?: return@forEachIndexed
                        val m = measure[i]
                        val len = m.length * t.progress.coerceIn(0.03f, 1f)
                        piece.rewind()
                        if (t.incoming) m.getSegment(m.length - len, m.length, piece) else m.getSegment(0f, len, piece)
                        drawPath(piece, if (t.incoming) Green else violet, style = Stroke(5 * dp, cap = StrokeCap.Round))
                    }
                }
            },
        )

        // The impulses, and the ripples where they arrive.
        Canvas(Modifier.fillMaxSize()) {
            if (grown.value < 0.9f) return@Canvas
            val now = clock.value
            fun spot(line: List<Offset>, u: Float): Offset {
                val f = u.coerceIn(0f, 1f) * line.lastIndex
                val a = line[f.toInt()]
                return a + (line[min(f.toInt() + 1, line.lastIndex)] - a) * (f % 1)
            }
            fun spark(line: List<Offset>, p: Float, size: Float, tail: Int, color: Color) {
                if (p <= 0 || p >= 1) return
                for (i in 0 until tail) {
                    val u = p - i * 0.024f
                    if (u < 0) break
                    drawCircle(color, size * dp * max(0.25f, 1 - i * 0.09f), spot(line, u), (1 - i / tail.toFloat()) * min(1f, p * 8) * min(1f, (1 - p) * 8))
                }
            }
            fun ripple(at: Offset, t: Float, reach: Float, strength: Float, color: Color) {
                if (t <= 0 || t >= 1) return
                drawCircle(color, (27 + reach * (1 - (1 - t).pow(3))) * dp, at, strength * (1 - t).pow(1.5f), Stroke((2.6f - 1.6f * t) * dp))
            }
            net.fine.forEachIndexed { i, l -> if (i % 5 == 0) spark(l, ((now / 5f + i * 0.23f) % 1) * 5 / 1.5f, 1.7f, 4, quiet) }
            stars.forEachIndexed { i, s ->
                val c = net.cells.getOrNull(i) ?: return@forEachIndexed
                val t = s.moving
                if (t != null) {
                    for (k in 0..2) {
                        val age = ((now / 1.5f + k / 3f) % 1) * 1.5f
                        val color = if (t.incoming) Green else busy
                        spark(if (t.incoming) c.back else c.line, age / 1.05f, 3.6f, 7, color)
                        if (!t.incoming) ripple(c.at, (age - 1.05f) / 0.45f, 10f, 0.5f, color)
                    }
                } else if (s.code in chosen) {
                    val age = ((now / 2f + i * 0.31f) % 1) * 2
                    spark(c.line, age / 1.2f, 2.3f, 7, Color.White)
                    ripple(c.at, (age - 1.2f) / 0.75f, 12f, 0.5f, violet)
                } else if (s.linked || s.nearby) {
                    val age = ((now / 3.75f + i * 0.37f) % 1) * 3.75f
                    spark(if (i % 2 == 1 || s.nearby) c.back else c.line, age / 1.7f, 2.9f, 6, if (s.nearby) quiet else spark)
                }
            }
            for (s in shots) {
                val c = net.cells.getOrNull(stars.indexOfFirst { it.code == s.code }) ?: continue
                val t = s.age.value
                if (!s.done) {
                    spark(c.line, t / 0.42f, 6f, 10, violet)
                    ripple(c.at, (t - 0.38f) / 0.75f, 24f, 0.9f, violet)
                } else {
                    val at = if (s.incoming) net.mid else c.at
                    val r = if (s.incoming) 48f else 27f
                    for (late in floatArrayOf(0f, 0.16f, 0.32f)) ripple(at, (t - late) / 1f, r + 12, 0.9f, Green)
                    val p = (t / 0.9f).coerceIn(0f, 1f)
                    if (p < 1) repeat(12) { k ->
                        val a = k / 12f * TURN + 0.2f
                        drawCircle(Green, 3 * dp * (1 - p * 0.6f), at + Offset(cos(a), sin(a)) * ((r + 36 * (1 - (1 - p).pow(3)) * (0.75f + k % 3 * 0.2f)) * dp), 1 - p)
                    }
                }
            }
        }

        // This phone.
        Box(
            Modifier.offset { IntOffset((net.mid.x - 42 * dp).toInt(), (net.mid.y - 42 * dp).toInt()) }.size(84.dp).clearAndSetSemantics {
                contentDescription = if (progress != null) "${(progress * 100).toInt()} percent, show details" else "Show this phone's QR code"
                role = Role.Button
                onClick { onCentre(); true }
            }.press(onClick = onCentre).drawWithCache {
                val path = Path()
                onDrawBehind {
                    val beat = (clock.value / 3f) % 1
                    val r = 36 * dp
                    drawCircle(violet, r * (1 + 0.6f * (1 - (1 - beat).pow(3))), center, 0.22f * (1 - beat))
                    soma(VioletEdge, center + Offset(0f, 5 * dp), r, clock.value / 10f, 3, path)
                    soma(violet, center, r, clock.value / 10f, 3, path)
                }
            },
            contentAlignment = Alignment.Center,
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                if (progress != null) Text("${(progress * 100).toInt()}%", style = Type.Heading.copy(fontSize = 19.sp, lineHeight = 23.sp), color = Color.White)
                else Icon(Icons.Smartphone, null, Modifier.size(29.dp), Color.White)
            }
        }

        Text(
            "This phone",
            Modifier.offset { IntOffset((net.mid.x - 58 * dp).toInt(), (net.mid.y + 45 * dp).toInt()) }.width(116.dp).wrapContentWidth().background(C.page.copy(alpha = 0.88f), CircleShape).padding(horizontal = 7.dp),
            style = Type.Small.copy(fontSize = 12.5.sp, lineHeight = 17.sp, fontWeight = FontWeight.Bold), color = C.text,
        )
        if (stars.any { it.way?.here == false }) Text(
            "N", Modifier.align(Alignment.TopCenter), style = Type.Small.copy(fontSize = 12.sp, lineHeight = 15.sp, fontWeight = FontWeight.Bold), color = C.accent,
        )

        stars.forEachIndexed { i, s ->
            val c = net.cells.getOrNull(i) ?: return@forEachIndexed
            key(s.code) {
                val on = s.code in chosen
                val born = remember { Animatable(0f) }
                LaunchedEffect(Unit) { born.animateTo(1f, spring(0.55f, 180f)) }
                Column(
                    Modifier.offset { IntOffset((c.at.x - 58 * dp).toInt(), (c.at.y - 27 * dp).toInt()) }.graphicsLayer {
                        scaleX = born.value
                        scaleY = born.value
                    }.width(116.dp).clearAndSetSemantics {
                        contentDescription = when {
                            s.nearby -> "Connect to ${s.name}"
                            s.linked -> "Send to ${s.name}, connected${s.way?.let { ", ${it.text}" }.orEmpty()}"
                            else -> "Send to ${s.name}, not connected"
                        }
                        role = if (s.nearby) Role.Button else Role.Checkbox
                        if (!s.nearby) selected = on
                        onClick { onTap(s); true }
                    },
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    CellBody(s, on, { clock.value }) { onTap(s) }
                    Text(
                        s.moving?.let { "${s.name.substringBefore(' ')} ${(it.progress * 100).toInt()}%" } ?: s.name,
                        Modifier.padding(top = 5.dp).background(C.page.copy(alpha = 0.88f), CircleShape).padding(horizontal = 7.dp),
                        style = Type.Small.copy(fontSize = 12.5.sp, lineHeight = 17.sp, fontWeight = FontWeight.Bold),
                        color = if (on) C.accent else if (s.linked || s.nearby) C.text else C.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center,
                    )
                    if (s.way != null) Text(
                        s.way.text, Modifier.background(C.page.copy(alpha = 0.88f), CircleShape).padding(horizontal = 6.dp),
                        style = Type.Small.copy(fontSize = 11.sp, lineHeight = 14.sp), color = C.ok, maxLines = 1,
                    )
                }
            }
        }
    }
}

@Composable
private fun CellBody(s: Star, on: Boolean, clock: () -> Float, onTap: () -> Unit) {
    val accent = C.accent
    val rim = if (s.linked) (if (C.dark) Color(0xFF8B74FF) else Color(0xFFB9ABF6)) else C.edge
    val low = if (s.linked) (if (C.dark) Color(0xFF4A3F86) else Color(0xFFD3CBEE)) else C.edge
    val face by animateColorAsState(if (on) Violet else C.surface, tween(200), label = "face")
    val grown by animateFloatAsState(if (on) 1.1f else 1f, spring(0.45f, 420f), label = "size")
    val check by animateFloatAsState(if (on) 1f else 0f, spring(0.5f, 520f), label = "check")
    val seed = s.code.hashCode() % 100
    Box(
        Modifier.size(54.dp).graphicsLayer {
            scaleX = grown
            scaleY = grown
        },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier.size(54.dp).press(onClick = onTap).drawWithCache {
                val path = Path()
                val dash = Stroke(2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 5.dp.toPx())))
                val ring = Stroke(2.2.dp.toPx())
                onDrawBehind {
                    val phase = clock() / 12f
                    val r = size.minDimension / 2 - 2.dp.toPx()
                    if (!s.nearby) soma(if (on) VioletEdge else low, center + Offset(0f, 3.dp.toPx()), r, phase, seed, path)
                    soma(face, center, r, phase, seed, path)
                    if (s.nearby) soma(accent, center, r, phase, seed, path, dash) else if (!on) soma(rim, center, r - 1.dp.toPx(), phase, seed, path, ring)
                }
            },
            contentAlignment = Alignment.Center,
        ) { Icon(deviceIcon(s.platform), null, Modifier.size(23.dp), if (on) Color.White else if (s.linked || s.nearby) accent else C.muted) }
        if (check > 0.01f) Box(
            Modifier.align(Alignment.TopEnd).offset(4.dp, (-4).dp).graphicsLayer {
                scaleX = check
                scaleY = check
                rotationZ = (check - 1) * 40
            }.size(23.dp).background(C.page, CircleShape).padding(2.5.dp).background(Green, CircleShape),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Check, null, Modifier.size(11.dp), Color.White) }
    }
}
