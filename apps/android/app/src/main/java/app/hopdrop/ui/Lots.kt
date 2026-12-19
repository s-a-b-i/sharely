package app.hopdrop.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.random.Random

// The shapes of the city and everything in it that stands still, the same as on the website (src/ui/lots.ts, City.tsx):
// a grid of lots seen from above at an angle, with streets between them.

/** A place on the grid. Whole numbers are the middles of lots, the halves between them are streets. */
data class Lot(val i: Float, val j: Float)

/** The grid on the screen: [mid] is this phone's lot, [a] and [b] are half the width and half the height of a lot. */
class Grid(val mid: Offset, val a: Float, val b: Float) {
    fun at(l: Lot) = Offset(mid.x + (l.i - l.j) * a, mid.y + (l.i + l.j) * b)
    fun near(p: Offset): Lot {
        val x = (p.x - mid.x) / a
        val y = (p.y - mid.y) / b
        return Lot(((x + y) / 2).roundToInt().toFloat(), ((y - x) / 2).roundToInt().toFloat())
    }

    /** The faces of a house on [c] that covers [f] of its lot and is [high]: two walls and the roof, four corners each. */
    fun box(c: Offset, f: Float, high: Float, up: Float = 0f): Faces {
        val w = 2 * a * f
        val d = 2 * b * f
        val y = c.y - up
        val left = Offset(c.x - w, y)
        val front = Offset(c.x, y + d)
        val right = Offset(c.x + w, y)
        val back = Offset(c.x, y - d)
        val lift = Offset(0f, high)
        return Faces(listOf(left, front, front - lift, left - lift), listOf(front, right, right - lift, front - lift), listOf(left - lift, front - lift, right - lift, back - lift))
    }
}

class Faces(val left: List<Offset>, val right: List<Offset>, val roof: List<Offset>)

/** A part of a wall: from [u0] to [u1] across and from [v0] to [v1] up, each 0..1. */
fun pane(wall: List<Offset>, u0: Float, u1: Float, v0: Float, v1: Float): List<Offset> {
    val across = wall[1] - wall[0]
    val up = wall[3] - wall[0]
    fun at(u: Float, v: Float) = wall[0] + across * u + up * v
    return listOf(at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1))
}

/** The way from this phone to a lot: out of the house, along the streets, into the other house. */
fun route(l: Lot): List<Lot> {
    val si = if (l.i < 0) -1 else 1
    val sj = if (l.j < 0) -1 else 1
    return listOf(Lot(0f, 0f), Lot(0f, sj / 2f), Lot(l.i - si / 2f, sj / 2f), Lot(l.i - si / 2f, l.j), l)
}

/** Rounds the corners of a way and puts points on it at even distances, so that everything on it moves evenly. */
fun smooth(points: List<Offset>, round: Float, steps: Int = 70): List<Offset> {
    var p = points.filterIndexed { i, q -> i == 0 || (q - points[i - 1]).getDistance() > 0.5f }
    repeat(3) {
        p = p.flatMapIndexed { i, q ->
            val n = p.getOrNull(i + 1) ?: return@flatMapIndexed listOf(q)
            val cut = min(0.25f, round / max((n - q).getDistance(), 1f))
            listOf(if (i == 0) q else q + (n - q) * cut, q + (n - q) * (if (i == p.size - 2) 1f else 1 - cut))
        }
    }
    val far = FloatArray(p.size)
    for (i in 1 until p.size) far[i] = far[i - 1] + (p[i] - p[i - 1]).getDistance()
    var at = 0
    return List(steps + 1) { k ->
        val want = far.last() * k / steps
        while (at < p.size - 2 && far[at + 1] < want) at++
        p[at] + (p[at + 1] - p[at]) * ((want - far[at]) / max(0.01f, far[at + 1] - far[at])).coerceAtMost(1f)
    }
}

/** Walls, roofs, ground and windows far away from any device, and right beside one: the city is a heat map. */
private class Tones(val roof: Int, val left: Int, val right: Int, val lot: Int, val glass: Int)

private val COOL = Tones(0xF7F5FD, 0xE5E0F5, 0xD8D1EF, 0xEFECF9, 0xC9C0E8)
private val WARM = Tones(0xDED4FC, 0xBEAEF4, 0xA794EC, 0xDED6F9, 0x8B74E4)
private val COOL_DARK = Tones(0x2A2836, 0x211F2B, 0x1A1822, 0x1C1B24, 0x3A3650)
private val WARM_DARK = Tones(0x4A3F78, 0x392F62, 0x2C2450, 0x262137, 0x7A68C8)

private fun mix(a: Int, b: Int, t: Float): Int {
    fun part(at: Int) = ((a shr at and 255) * (1 - t) + (b shr at and 255) * t).toInt() shl at
    return (255 shl 24) or part(16) or part(8) or part(0)
}

/**
 * The city behind the devices: lots, streets, small houses with windows, trees and parks. Houses near a device ([homes])
 * are taller and warmer. Nothing tall stands in front of a device or its street ([streets]). [unit] is the size of small
 * details in pixels. Drawn once for each arrangement, away from the main thread.
 */
fun city(w: Int, h: Int, grid: Grid, homes: List<Lot>, streets: List<List<Lot>>, dark: Boolean, unit: Float): ImageBitmap {
    val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val g = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val path = Path()
    val cool = if (dark) COOL_DARK else COOL
    val warm = if (dark) WARM_DARK else WARM
    fun add(p: List<Offset>) {
        path.moveTo(p[0].x, p[0].y)
        for (k in 1 until p.size) path.lineTo(p[k].x, p[k].y)
        path.close()
    }

    // The lots beside the streets in use stay low, so that the street can be seen, and so do those where a name is.
    val open = HashSet<Lot>()
    for (s in streets) for (k in 1 until s.size) {
        val n = max(1, (max(abs(s[k].i - s[k - 1].i), abs(s[k].j - s[k - 1].j)) * 2).roundToInt())
        for (m in 0..n) open += Lot(ceil(s[k - 1].i + (s[k].i - s[k - 1].i) * m / n) + 0f, ceil(s[k - 1].j + (s[k].j - s[k - 1].j) * m / n) + 0f)
    }
    for (o in homes) for ((x, y) in listOf(1 to 0, 0 to 1, 1 to 1, 2 to 1, 1 to 2, 2 to 2)) open += Lot(o.i + x, o.j + y)

    val reach = ceil(max(w / grid.a, h / grid.b) / 2).toInt() + 2
    val all = ArrayList<Triple<Lot, Offset, Float>>()
    for (i in -reach..reach) for (j in -reach..reach) {
        val c = grid.at(Lot(i.toFloat(), j.toFloat()))
        if (c.x < grid.a || c.x > w - grid.a || c.y < grid.b + 14 * unit || c.y > h - grid.b) continue
        // The city ends in a rounded, uneven edge.
        val out = (abs(c.x / w - 0.5f) * 2).pow(2.6f) + (abs(c.y / h - 0.5f) * 2).pow(2.6f)
        val rim = 1 - out - Random(i * 7919 + j * 104729).nextFloat() * 0.22f
        if (rim > 0) all += Triple(Lot(i.toFloat(), j.toFloat()), c, rim)
    }
    all.sortBy { it.second.y }

    for ((l, c, rim) in all) {
        val rnd = Random(l.i.toInt() * 15485863 + l.j.toInt() * 32452843)
        val near = homes.indices.minOf { hypot(homes[it].i - l.i, homes[it].j - l.j) + if (it == 0) 0.6f else 0f }
        val heat = max(0f, 1 - near / 4.6f).pow(1.1f)
        val alpha = (min(1f, rim * 4) * 255).toInt()
        val roof = mix(cool.roof, warm.roof, heat)
        val left = mix(cool.left, warm.left, heat)
        val right = mix(cool.right, warm.right, heat)
        fun fill(p: List<Offset>, color: Int) {
            path.rewind()
            add(p)
            paint.color = color
            paint.alpha = alpha
            g.drawPath(path, paint)
        }
        fun fill(f: Faces) {
            fill(f.left, left)
            fill(f.right, right)
            fill(f.roof, roof)
        }
        fill(grid.box(c, 0.43f, 0f).roof, mix(cool.lot, warm.lot, heat))
        if (l in homes) continue
        val kind = rnd.nextFloat()
        val low = l in open
        if (kind < if (low) 0.5f else 0.2f) {
            // A park: a few trees.
            repeat(1 + rnd.nextInt(3)) {
                val x = c.x + (rnd.nextFloat() - 0.5f) * grid.a
                val y = c.y + (rnd.nextFloat() - 0.5f) * grid.b * 0.8f
                val r = (3.6f + rnd.nextFloat() * 2) * unit
                fun dot(dx: Float, dy: Float, size: Float, color: Int) {
                    paint.color = color
                    paint.alpha = alpha
                    g.drawCircle(x + dx, y + dy, size, paint)
                }
                paint.color = right
                paint.alpha = alpha
                g.drawRect(x - 0.6f * unit, y - 4 * unit, x + 0.6f * unit, y, paint)
                dot(0f, -4 * unit - r * 0.8f, r, left)
                dot(-r * 0.25f, -4 * unit - r * 1.05f, r * 0.55f, roof)
            }
            continue
        }
        if (low && kind < 0.8f) continue
        val size = 0.24f + rnd.nextFloat() * 0.13f
        val high = (if (low) 5 + rnd.nextFloat() * 4 else 9 + rnd.nextFloat() * 16 + heat * rnd.nextFloat() * 20) * unit
        val house = grid.box(c, size, high)
        fill(house)
        // Windows, in rows; a few houses have none.
        val rows = (high / (6.5f * unit)).toInt()
        if (rnd.nextFloat() > 0.15f && rim > 0.12f) {
            path.rewind()
            for (r in 0 until rows) for (k in 0..2) for (wall in listOf(house.left, house.right)) {
                if (rnd.nextFloat() < 0.25f) continue
                val v = (r + 0.32f) / rows
                add(pane(wall, 0.14f + k * 0.27f, 0.32f + k * 0.27f, v, v + 0.4f / rows))
            }
            paint.color = mix(cool.glass, warm.glass, heat)
            paint.alpha = alpha
            g.drawPath(path, paint)
        }
        // Something on the roof: a box for the lift, or a smaller floor.
        if (high > 12 * unit && rnd.nextFloat() > 0.45f) fill(grid.box(c, size * 0.42f, 4 * unit, high))
    }
    return bitmap.asImageBitmap()
}
