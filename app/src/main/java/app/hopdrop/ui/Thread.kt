package app.hopdrop.ui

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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin

/**
 * DropKiwi's one animation, with the same numbers as on the website (src/ui/Thread.tsx): a thread leaves a device,
 * loops and tangles through the air, reaches the other one and is pulled tight like soft elastic, drawing the two
 * together; then a check settles on it, the devices hop and bits of paper fly. On the stage flat violet washes over the
 * whole screen from that check (Connect.kt). An arrow leads the thread when devices connect, a sheet of paper for a
 * file. When a device drops, it snaps. Everything follows from one clock and springs, so nothing starts or stops abruptly.
 */
object Times {
    const val DRAW = 0.35f
    const val DRAW_FOR = 1.05f
    const val PULL = 1.4f
    const val CHECK = 1.78f
    const val TEXT = 2f
    const val OUT = 3.5f
    const val END = 3.95f
}

data class Scene(val dev: Dp, val from: Dp, val to: Dp, val loop: Dp, val line: Dp, val mark: Dp, val bits: Dp) {
    companion object {
        val Stage = Scene(84.dp, 122.dp, 92.dp, 104.dp, 7.dp, 54.dp, 230.dp)
        val Island = Scene(42.dp, 54.dp, 54.dp, 17.dp, 3.5.dp, 26.dp, 0.dp)
    }
}

/** From 1 to 0 like a soft spring: starts gently, swings a little past 0 and settles. */
fun settle(t: Float, speed: Float = 5f, swing: Float = 8f) = if (t <= 0) 1f else exp(-speed * t) * (cos(swing * t) + speed / swing * sin(swing * t))
private fun glide(p: Float) = if (p < 0.5f) 4 * p * p * p else 1 - (-2 * p + 2).pow(3) / 2

/** A point of the thread, [s] from 0 (first device) to 1. [tangle] 1 = two loops, 0 = a straight line. */
private fun point(s: Float, tangle: Float, gap: Float, loop: Float): Offset {
    val a = 4 * PI.toFloat() * s
    return Offset(-gap + 2 * gap * s + tangle * 0.36f * gap * sin(a), -tangle * loop * (1 - cos(a)) * (if (s < 0.5f) 1f else -0.82f) / 2)
}

/** A bit of paper: direction in turns, distance, size and colour. The same on the website. */
private class Bit(val turn: Float, val far: Float, val size: Float, val color: Color)

private val Bits = List(18) { i -> Bit(i / 18f + ((i * 7) % 5) * 0.011f, 0.5f + ((i * 11) % 10) / 20f, 0.7f + ((i * 5) % 4) * 0.2f, listOf(Color.White, Color(0xFFB9A9FF), Color(0xFFFFD166))[i % 3]) }

/** [time] in seconds, read only while drawing. [back]: the other device sends. [broken]: the connection was lost. */
@Composable
fun ThreadScene(time: () -> Float, look: Scene, other: ImageVector, modifier: Modifier = Modifier, file: Boolean = false, back: Boolean = false, broken: Boolean = false, wash: Boolean = false) {
    val path = remember { Path() }
    val base = if (broken) Color(0xFF77777F) else if (wash) C.accent else Color(0xFFA594FF) // the island is always dark
    fun gap(t: Float) = if (broken) look.to.value else look.to.value + (look.from.value - look.to.value) * settle(t - Times.PULL, 5.5f, 7f)

    Box(modifier.width(look.from * 2 + look.dev).height(look.dev), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val t = time()
            // White once the violet is behind it.
            val ink = if (wash && t - Times.CHECK > 0.07f) Color.White else base
            val g = gap(t).dp.toPx()
            val loop = look.loop.toPx()
            val dir = if (back) -1f else 1f
            path.rewind()
            var tip: Offset? = null
            var angle = 0f
            var size = 0f
            if (broken) {
                val cut = if (t < 0.5f) 0f else 1 - exp(-6 * (t - 0.5f))
                for (side in listOf(-1f, 1f)) for (i in 0..15) {
                    val u = i / 15f
                    val x = center.x + side * g * (1 - u * (1 - cut * 0.62f))
                    val y = center.y + cut * loop * 0.7f * u * u
                    if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
                }
            } else {
                val reach = glide(((t - Times.DRAW) / Times.DRAW_FOR).coerceIn(0f, 1f))
                val tangle = settle(t - Times.PULL)
                val n = max(2, ceil(96 * reach).toInt())
                for (i in 0..n) {
                    val p = point(i / n.toFloat() * reach, tangle, g, loop)
                    if (i == 0) path.moveTo(center.x + p.x * dir, center.y + p.y) else path.lineTo(center.x + p.x * dir, center.y + p.y)
                }
                val p = point(reach, tangle, g, loop)
                val q = point(max(0f, reach - 0.012f), tangle, g, loop)
                tip = Offset(center.x + p.x * dir, center.y + p.y)
                angle = atan2(p.y - q.y, (p.x - q.x) * dir) * 180 / PI.toFloat()
                size = (reach * 9).coerceIn(0f, 1f) * ((1 - reach) * 12).coerceIn(0f, 1f) * look.dev.value / 84
                if (file) angle = sin(reach * 12) * 14
            }
            drawPath(path, ink, style = Stroke(look.line.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            // The check sends out one soft ring.
            val bloom = if (broken) 0f else ((t - Times.CHECK) / 1.1f).coerceIn(0f, 1f)
            if (bloom > 0f && bloom < 1f) {
                val out = 1 - (1 - bloom).pow(3)
                val r = look.dev.toPx() * 0.75f
                drawCircle(ink.copy(alpha = 0.7f * (1 - bloom)), r * (0.5f + 1.5f * out), center, style = Stroke(2.dp.toPx()))
            }
            val since = t - Times.CHECK
            if (look.bits > 0.dp && !broken && since > 0 && since < 1.25f) {
                val p = since / 1.25f
                val fall = look.bits.toPx() * 0.35f * p * p
                for (b in Bits) {
                    val r = look.dev.toPx() * 0.3f + look.bits.toPx() * b.far * (1 - (1 - p).pow(3))
                    val a = b.turn * 2 * PI.toFloat()
                    val s = (since * 12).coerceAtMost(1f) * (1 - p.pow(3)) * b.size * look.dev.value / 84
                    withTransform({
                        translate(center.x + cos(a) * r, center.y + sin(a) * r * 0.85f + fall)
                        rotate(b.turn * 720 + p * 260, Offset.Zero)
                        scale(s, s, Offset.Zero)
                    }) { drawRoundRect(b.color, Offset(-8.dp.toPx(), -5.dp.toPx()), Size(16.dp.toPx(), 10.dp.toPx()), CornerRadius(4.dp.toPx())) }
                }
            }
            tip?.let { at ->
                if (size > 0.01f) withTransform({
                    translate(at.x, at.y)
                    rotate(angle, Offset.Zero)
                    scale(size, size, Offset.Zero)
                }) { if (file) paper() else arrow(ink) }
            }
        }

        fun swell(t: Float, from: Float) = if (broken) 1f else max(0f, 1 - settle(t - from, 7f, 9f))
        fun knock(t: Float) = (t - Times.PULL).let { if (it > 0 && !broken) 1 + 0.13f * exp(-6 * it) * sin(15 * it) else 1f }
        // Both hop for joy, one after the other.
        fun hop(t: Float, late: Float) = if (broken) 0f else -look.dev.value * (if (look.bits > 0.dp) 0.24f else 0.07f) * sin(PI.toFloat() * ((t - Times.CHECK - late) / 0.42f).coerceIn(0f, 1f))
        for (side in 0..1) Box(
            Modifier.offset { IntOffset(((if (side == 0) -1 else 1) * gap(time()).dp.toPx()).toInt(), hop(time(), if (side == 0) 0.05f else 0.16f).dp.toPx().toInt()) }.graphicsLayer {
                val t = time()
                val s = swell(t, if (side == 0) 0.04f else 0.16f) * (if ((side == 0) == back) knock(t) else 1f)
                scaleX = s
                scaleY = s
            }.size(look.dev)
                .drawBehind { puck(if (side == 0) Violet else Color.White, if (side == 0) VioletEdge else Color(0xFFC9C9D2), if (side == 0) Color.White else Color(0xFFC9C9D2), if (broken && side == 1) 0.5f else 1f) },
            contentAlignment = Alignment.Center,
        ) { Icon(if (side == 0) Icons.Smartphone else other, null, Modifier.size(look.dev * 0.44f), if (side == 0) Color.White else Ink) }
        Box(
            Modifier.graphicsLayer {
                val since = time() - (if (broken) 0.75f else Times.CHECK)
                val s = if (since <= 0) 0f else 1 - settle(since, 8f, 12f)
                scaleX = s
                scaleY = s
            }.size(look.mark).drawBehind {
                if (wash) drawCircle(VioletEdge, center = center + Offset(0f, 5.dp.toPx()))
                drawCircle(if (broken) Color(0xFF77777F) else if (wash) Color.White else Green)
            },
            contentAlignment = Alignment.Center,
        ) { Icon(if (broken) Icons.Close else Icons.Check, null, Modifier.size(look.mark * 0.56f), if (wash) Violet else Color.White) }
    }
}

/** A device as a solid raised disc. */
fun DrawScope.puck(face: Color, edge: Color, rim: Color, alpha: Float = 1f) {
    val r = size.minDimension / 2
    val w = (r * 0.07f).coerceAtLeast(1.5.dp.toPx())
    drawCircle(edge, r, center + Offset(0f, r * 0.2f), alpha)
    drawCircle(rim, r, center, alpha)
    drawCircle(face, r - w, center, alpha)
}

private fun DrawScope.arrow(color: Color) {
    val p = Path().apply {
        moveTo(-13.dp.toPx(), -13.dp.toPx())
        lineTo(6.dp.toPx(), 0f)
        lineTo(-13.dp.toPx(), 13.dp.toPx())
    }
    drawPath(p, color, style = Stroke(8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
}

/** A sheet of paper, centred on the origin. */
private fun DrawScope.paper() {
    val w = 32.dp.toPx()
    val h = 40.dp.toPx()
    drawRoundRect(Color.White, Offset(-w / 2, -h / 2), Size(w, h), CornerRadius(8.dp.toPx()))
    drawRoundRect(Violet, Offset(-w / 2, -h / 2), Size(w, h), CornerRadius(8.dp.toPx()), Stroke(2.5.dp.toPx()))
    for ((y, to) in listOf(-7 to 8, 1 to 8, 9 to 2)) drawLine(Violet, Offset(-8.dp.toPx(), y.dp.toPx()), Offset(to.dp.toPx(), y.dp.toPx()), 3.dp.toPx(), StrokeCap.Round)
}

// ---------- the cord between this phone and a connected device ----------

/**
 * A soft cord that sways a little. While a file is on its way, light glides along it in the direction of travel and a
 * sheet of paper rides on it. [phase] runs from 0 to 1 over and over.
 */
fun DrawScope.cord(from: Offset, to: Offset, phase: Float, color: Color, moving: Boolean, incoming: Boolean, strong: Boolean = false) {
    val line = to - from
    val length = line.getDistance()
    if (length < 1f) return
    val side = Offset(-line.y, line.x) / length
    val turn = 2 * PI.toFloat()
    val mid = (from + to) / 2f + side * (length * 0.2f * sin(turn * phase) + length * 0.06f)
    fun at(u: Float) = from * ((1 - u) * (1 - u)) + mid * (2 * u * (1 - u)) + to * (u * u)
    val path = Path().apply {
        moveTo(from.x, from.y)
        quadraticTo(mid.x, mid.y, to.x, to.y)
    }
    drawPath(path, color, if (moving) 0.3f else if (strong) 1f else 0.4f, Stroke((if (strong) 5 else 3).dp.toPx(), cap = StrokeCap.Round))
    if (!moving) return
    // Light: a long tail that fades out behind a bright head.
    val steps = 22
    for (n in 0..1) {
        val head = ((phase * 3 + n * 0.5f) % 1f) * 1.45f
        for (i in 0 until steps) {
            val a = head - i * 0.45f / steps
            val b = head - (i + 1) * 0.45f / steps
            if (a > 1f || b < 0f) continue
            val fade = (1 - i / steps.toFloat()).pow(1.6f)
            drawLine(color.copy(alpha = fade), at(if (incoming) 1 - a else a), at(if (incoming) 1 - b else b), (2 + 4.5f * fade).dp.toPx(), StrokeCap.Round)
        }
    }
    val u = glide((phase * 1.5f) % 1f)
    val size = sin(PI.toFloat() * u).coerceAtLeast(0f).pow(0.6f) * 0.62f
    val p = at(if (incoming) 1 - u else u)
    withTransform({
        translate(p.x, p.y)
        rotate(sin(turn * u) * 12, Offset.Zero)
        scale(size, size, Offset.Zero)
    }) { paper() }
}

// ---------- progress as a liquid ----------

/** A circle that fills up like a glass. The text is light where the liquid covers it and [dry] above. */
@Composable
fun Liquid(progress: Float, size: Dp, style: TextStyle, empty: Color, dry: Color, full: Brush, wet: Color, modifier: Modifier = Modifier) {
    val level by animateFloatAsState(progress, spring(dampingRatio = 0.75f, stiffness = 45f), label = "level")
    val wave = rememberInfiniteTransition(label = "wave").animateFloat(0f, 1f, infiniteRepeatable(tween(2600, easing = LinearEasing)), label = "wave")
    val text = "${(progress * 100).toInt()}%"
    val surface = remember { Path() }

    fun DrawScope.fill(shift: Float, height: Float) {
        val w = this.size.width
        val h = this.size.height
        // Calm when empty or full, so it never spills over the edge.
        val swell = h * height * (4 * level * (1 - level)).coerceIn(0.15f, 1f)
        val top = h * (1 - level)
        surface.rewind()
        surface.moveTo(0f, h)
        for (i in 0..24) {
            val x = w * i / 24
            surface.lineTo(x, top + swell * sin(2 * PI.toFloat() * (i / 24f * 1.1f + wave.value + shift)))
        }
        surface.lineTo(w, h)
        surface.close()
    }

    Box(modifier.size(size).clip(CircleShape).background(empty), contentAlignment = Alignment.Center) {
        Text(text, style = style, color = dry)
        Canvas(Modifier.fillMaxSize()) {
            fill(0.45f, 0.055f)
            drawPath(surface, full, 0.35f)
        }
        Box(
            Modifier.fillMaxSize().drawWithContent {
                fill(0f, 0.045f)
                clipPath(surface) { this@drawWithContent.drawContent() }
            }.background(full),
            contentAlignment = Alignment.Center,
        ) { Text(text, style = style, color = wet) }
    }
}
