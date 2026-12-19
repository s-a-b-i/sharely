package app.hopdrop.ui

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sqrt
import kotlin.random.Random

/** A warm spot on the map: how high it is and how far it reaches. */
class Hill(val at: Offset, val high: Float, val reach: Float)

private val LIGHT = intArrayOf(0xF0ECFC, 0xE7E1FA, 0xDCD3F8, 0xCFC3F6, 0xC0B0F3, 0xB09DF0)
private val DARK = intArrayOf(0x1D1A2B, 0x242036, 0x2C2643, 0x342C52, 0x3D3363, 0x473A75)
private const val RISE = 0.8f

/** The hills of the map: around every device, the most around connected ones, and low ground everywhere else. */
fun hills(w: Float, h: Float, mid: Offset, devices: List<Pair<Offset, Int>>, low: List<Offset>): List<Hill> {
    val reach = sqrt(w * h) * 0.115f
    val rnd = Random(11)
    return listOf(Hill(mid, 2.7f, reach)) +
        devices.map { (at, kind) -> if (kind == 0) Hill(at, 4.5f, reach * 0.88f) else Hill(at, if (kind == 2) 2.9f else 1.6f, reach * 0.8f) } +
        low.map { Hill(it, 0.5f + rnd.nextFloat() * 1.2f, reach * (0.5f + rnd.nextFloat() * 0.45f)) }
}

/**
 * The map behind the network, the same as on the website (src/ui/Heat.tsx): a heat map in clear steps, like the heights
 * on a hiking map. Drawn once for each arrangement, at [scale] of the real size.
 */
fun heat(w: Float, h: Float, hills: List<Hill>, dark: Boolean, scale: Float): ImageBitmap {
    val wide = max(1, (w * scale).roundToInt())
    val high = max(1, (h * scale).roundToInt())
    val steps = if (dark) DARK else LIGHT
    val ink = if (dark) 0x6A58B8 else 0x9682E0
    // Worked out on a coarse grid and filled in between.
    val step = max(w, h) / 110
    val gx = ceil(w / step).toInt() + 2
    val gy = ceil(h / step).toInt() + 2
    val field = FloatArray(gx * gy)
    for (y in 0 until gy) for (x in 0 until gx) {
        val px = x * step
        val py = y * step
        var v = 0f
        for (b in hills) {
            val dx = px - b.at.x
            val dy = py - b.at.y
            val one = b.high * exp(-(dx * dx + dy * dy) / (2 * b.reach * b.reach))
            // Squared, so that devices close together keep their own hills and do not melt into one dark spot.
            v += one * one
        }
        v = sqrt(v) * 1.12f
        // It fades out towards the edge, round rather than square.
        val out = (abs(px / w - 0.5f) * 2).pow(3.4f) + (abs(py / h - 0.5f) * 2).pow(3.4f)
        field[y * gx + x] = v * max(0f, 1 - out).pow(0.7f)
    }
    val pixels = IntArray(wide * high)
    for (y in 0 until high) {
        val fy = y / scale / step
        val iy = fy.toInt()
        val v = fy - iy
        for (x in 0 until wide) {
            val fx = x / scale / step
            val ix = fx.toInt()
            val u = fx - ix
            val i = iy * gx + ix
            val a = field[i]
            val b = field[i + 1]
            val c = field[i + gx]
            val d = field[i + gx + 1]
            val level = ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v) / RISE
            // How far the nearest step is, in pixels.
            val up = level.roundToInt()
            var line = 0f
            if (up in 1..steps.size) {
                val slope = hypot(b - a + d - c, c - a + d - b) / 2 / step / scale
                line = max(0f, 1 - abs(level - up) * RISE / max(slope, 0.0008f) * 0.8f) * 0.55f
            }
            val n = min(steps.size, level.toInt())
            pixels[y * wide + x] = if (n > 0) mix(steps[n - 1], ink, line) else if (line > 0) ((line * 255).toInt() shl 24) or ink else 0
        }
    }
    return android.graphics.Bitmap.createBitmap(pixels, wide, high, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
}

private fun mix(a: Int, b: Int, t: Float): Int {
    fun part(at: Int) = ((a shr at and 255) * (1 - t) + (b shr at and 255) * t).toInt() shl at
    return (255 shl 24) or part(16) or part(8) or part(0)
}
