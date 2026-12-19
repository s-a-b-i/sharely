package app.hopdrop.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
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
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/** Something on the home screen's orbits: a saved device, or one found on the same Wi-Fi. */
data class Star(val code: String, val name: String, val platform: String, val linked: Boolean, val nearby: Boolean, val moving: Transfer? = null)

const val MAX_STARS = 7

/**
 * The heart of the home screen: this phone in the middle, the devices it knows circling around it. Connected ones
 * are on the inner orbit with a beam to the middle; the others, and new ones on this Wi-Fi, on the outer one.
 * A tap chooses a device: it fills with colour, gets a check, and its line to the middle lights up. While files go to
 * a device, a ring around it shows how far that one is. Everything here is flat: soft filled circles like a radar, with a slow wave only while the phone is looking.
 */
@Composable
fun Orbit(stars: List<Star>, searching: Boolean, chosen: List<String>, progress: Float?, modifier: Modifier = Modifier, onTap: (Star) -> Unit, onCentre: () -> Unit) {
    val time = rememberInfiniteTransition(label = "orbit")
    // Read only while drawing and placing, so the screen is not rebuilt for every frame.
    val turn = time.animateFloat(0f, 1f, infiniteRepeatable(tween(140_000, easing = LinearEasing)), label = "turn")
    val pulse = time.animateFloat(0f, 1f, infiniteRepeatable(tween(5200, easing = LinearEasing)), label = "pulse")

    BoxWithConstraints(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val outer: Dp = minOf(maxWidth / 2 - 50.dp, maxHeight / 2 - 48.dp, 190.dp)
        val inner = if (stars.all { it.linked } || stars.none { it.linked }) outer * 0.84f else outer * 0.76f
        fun angle(i: Int) = (-PI / 2 + PI / 5 + 2 * PI * i / stars.size.coerceAtLeast(1)).toFloat()
        fun radius(s: Star) = if (s.linked) inner else if (stars.none { it.linked }) inner else outer

        val ring = C.accent
        val track = C.line
        Canvas(Modifier.fillMaxSize()) {
            val mid = Offset(size.width / 2, size.height / 2)
            val o = outer.toPx()
            // Each circle lies on the one before, so they get deeper towards the middle.
            for (r in floatArrayOf(o * 1.28f, o * 0.9f, o * 0.54f)) drawCircle(track.copy(alpha = 0.38f), r, mid)
            if (searching) {
                val p = (pulse.value * 2) % 1f
                val out = 1 - (1 - p) * (1 - p)
                drawCircle(track.copy(alpha = 0.6f * (1 - p) * min(1f, p * 6)), 42.dp.toPx() + (o * 1.28f - 42.dp.toPx()) * out, mid)
            }
            stars.forEachIndexed { i, s ->
                val on = s.code in chosen
                if (!s.linked && !on) return@forEachIndexed
                val a = angle(i) + turn.value * 2 * PI.toFloat()
                val to = mid + Offset(cos(a), sin(a)) * radius(s).toPx()
                cord(mid, to, pulse.value, ring, s.moving != null, s.moving?.incoming == true, strong = on)
            }
        }

        // This phone, or how far the current transfer is.
        Box(
            Modifier.size(112.dp).clearAndSetSemantics {
                contentDescription = if (progress != null) "${(progress * 100).toInt()} percent, show details" else "Show this phone's QR code"
                role = Role.Button
                onClick { onCentre(); true }
            },
            contentAlignment = Alignment.Center,
        ) {
            AnimatedContent(
                progress != null, label = "centre",
                transitionSpec = { (scaleIn(spring(0.55f, 260f), 0.6f) + fadeIn(tween(160))) togetherWith (scaleOut(tween(200), 0.6f) + fadeOut(tween(160))) using null },
            ) { busy ->
                val round = Modifier.press(onClick = onCentre)
                if (busy) Liquid(progress ?: 1f, 88.dp, Type.Heading, C.line, C.text, SolidColor(Violet), Color.White, round)
                else Box(round.size(88.dp).background(Violet, CircleShape), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(Icons.Smartphone, null, Modifier.size(31.dp), Color.White)
                        Text("You", style = Type.Small.copy(fontSize = 12.sp, lineHeight = 15.sp, fontWeight = FontWeight.Bold), color = Color.White)
                    }
                }
            }
        }

        stars.forEachIndexed { i, s ->
            key(s.code) {
                val r by animateFloatAsState(radius(s).value, spring(0.6f, 90f), label = "radius")
                val born = remember { Animatable(0f) }
                LaunchedEffect(Unit) { born.animateTo(1f, spring(0.55f, 180f)) }
                Column(
                    Modifier.offset {
                        val a = angle(i) + turn.value * 2 * PI.toFloat()
                        // The circle sits on the orbit; its name hangs below it.
                        IntOffset((cos(a) * r.dp.toPx()).toInt(), (sin(a) * r.dp.toPx() + 13.dp.toPx()).toInt())
                    }.graphicsLayer {
                        scaleX = born.value
                        scaleY = born.value
                    }.width(112.dp).clearAndSetSemantics {
                        contentDescription = when {
                            s.nearby -> "Connect to ${s.name}"
                            s.linked -> "Send to ${s.name}, connected"
                            else -> "Send to ${s.name}, not connected"
                        }
                        role = if (s.nearby) Role.Button else Role.Checkbox
                        if (!s.nearby) selected = s.code in chosen
                        onClick { onTap(s); true }
                    },
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    val on = s.code in chosen
                    val label by animateColorAsState(if (on) Violet else C.surface, tween(200), label = "label")
                    StarCircle(s, on) { onTap(s) }
                    Text(s.moving?.let { "${s.name.substringBefore(' ')} ${(it.progress * 100).toInt()}%" } ?: s.name, Modifier.background(label, CircleShape).padding(horizontal = 9.dp, vertical = 2.dp), style = Type.Small.copy(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Bold), color = if (on) Color.White else if (s.linked || s.nearby) C.text else C.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
                }
            }
        }
    }
}

@Composable
private fun StarCircle(s: Star, on: Boolean, onTap: () -> Unit) {
    val edge = C.accent
    val track = C.line
    val back by animateColorAsState(if (on) Violet else C.surface, tween(200), label = "face")
    val size by animateFloatAsState(if (on) 1.1f else 1f, spring(0.45f, 420f), label = "size")
    val check by animateFloatAsState(if (on) 1f else 0f, spring(0.5f, 520f), label = "check")
    // One soft ring leaves a device when it is chosen.
    val ripple = remember { Animatable(1f) }
    LaunchedEffect(on) {
        if (on) {
            ripple.snapTo(0f)
            ripple.animateTo(1f, tween(650, easing = LinearOutSlowInEasing))
        }
    }
    val part by animateFloatAsState(s.moving?.progress ?: 0f, spring(0.9f, 60f), label = "part")
    Box(Modifier.size(58.dp).graphicsLayer {
        scaleX = size
        scaleY = size
    }, contentAlignment = Alignment.Center) {
        Box(
            Modifier.size(58.dp).press(onClick = onTap).drawBehind {
                val r = this.size.minDimension / 2
                if (ripple.value < 1f) drawCircle(Violet.copy(alpha = 0.8f * (1 - ripple.value)), r * (1 + 0.6f * ripple.value), style = Stroke(2.dp.toPx()))
                drawCircle(back)
                when {
                    s.nearby -> drawCircle(edge, r, style = Stroke(2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 5.dp.toPx()))))
                    s.linked && !on -> drawCircle(Violet, r - 1.25.dp.toPx(), style = Stroke(2.5.dp.toPx()))
                }
                if (s.moving != null) {
                    val w = 3.5.dp.toPx()
                    val o = r + w * 1.1f
                    drawCircle(track, o, style = Stroke(w))
                    drawArc(Green, -90f, 360 * part.coerceIn(0.01f, 1f), false, center - Offset(o, o), Size(o * 2, o * 2), style = Stroke(w, cap = StrokeCap.Round))
                }
            },
            contentAlignment = Alignment.Center,
        ) { Icon(deviceIcon(s.platform), null, Modifier.size(25.dp), if (on) Color.White else if (s.linked || s.nearby) edge else C.muted) }
        if (s.nearby) Box(Modifier.align(Alignment.BottomEnd).padding(1.dp).size(20.dp).background(Violet, CircleShape), contentAlignment = Alignment.Center) { Icon(Icons.Plus, null, Modifier.size(13.dp), Color.White) }
        if (check > 0.01f) Box(
            Modifier.align(Alignment.TopEnd).offset(4.dp, (-4).dp).graphicsLayer {
                scaleX = check
                scaleY = check
                rotationZ = (check - 1) * 40
            }.size(24.dp).background(C.page, CircleShape).padding(2.5.dp).background(Green, CircleShape),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Check, null, Modifier.size(12.dp), Color.White) }
    }
}
