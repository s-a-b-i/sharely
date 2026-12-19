package app.hopdrop.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hopdrop.core.Device
import app.hopdrop.core.Event
import app.hopdrop.core.UiState
import kotlin.math.hypot
import kotlin.math.pow
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch

/**
 * What happens between this phone and other devices, shown the same way as on the website (src/ui/Connection.tsx).
 * The first time a device connects: the stage. Reconnects, drops, and files sent or received: the dark island.
 */
private enum class Kind(val text: String) { First("Connected"), On("Connected"), Off("Disconnected"), Sent("Sent"), Received("Received") }

private class News(val key: Int, val kind: Kind, val name: String, val platform: String, val detail: String? = null)

/** A drop shorter than this is a network hiccup: the device coming back is not news. */
private const val HICCUP = 20_000L

/** How long a device must be gone before the drop is shown. */
private const val GONE = 4_000L

/** What the app has already shown, for as long as it runs: turning the phone must not replay it. */
private object Watch {
    class Seen(var linked: Boolean = false, var shown: Boolean = false, var met: Boolean = false, var lostAt: Long = 0)

    val devices = HashMap<String, Seen>()
    var next = 0
}

@Composable
fun ConnectNews(state: UiState, events: Flow<Event>) {
    val queue = remember { mutableStateListOf<News>() }
    val now by rememberUpdatedState(state)

    fun add(kind: Kind, d: Device, detail: String? = null) {
        queue += News(Watch.next++, kind, d.label, d.platform, detail)
        while (queue.size > 3) queue.removeAt(1)
        if ((kind == Kind.On || kind == Kind.First) && now.settings.sounds) Chime.Connected.play()
    }

    LaunchedEffect(state.devices, state.ready) {
        if (!state.ready) return@LaunchedEffect
        val time = System.currentTimeMillis()
        for (d in state.devices) {
            val w = Watch.devices.getOrPut(d.code) { Watch.Seen() }
            if (d.linked && !w.linked) {
                if (!w.shown || time - w.lostAt > HICCUP) add(if (w.met) Kind.On else Kind.First, d)
                w.shown = true
                w.met = true
                w.lostAt = 0
            } else if (!d.linked && w.linked) w.lostAt = time
            w.linked = d.linked
        }
        Watch.devices.keys.retainAll(state.devices.mapTo(HashSet()) { it.code })
    }
    LaunchedEffect(Unit) {
        while (true) {
            delay(500)
            val time = System.currentTimeMillis()
            for (d in now.paired) {
                val w = Watch.devices[d.code] ?: continue
                if (w.shown && !w.linked && w.lostAt > 0 && time - w.lostAt > GONE) {
                    w.shown = false
                    add(Kind.Off, d)
                }
            }
        }
    }
    LaunchedEffect(Unit) {
        events.collect { e ->
            val (kind, t) = when (e) {
                is Event.Sent -> Kind.Sent to e.t
                is Event.Received -> Kind.Received to e.t
                else -> return@collect
            }
            add(kind, now.devices.find { it.code == t.peer } ?: Device(t.peer, t.peerName), t.title)
        }
    }

    val news = queue.firstOrNull() ?: return
    key(news.key) {
        if (news.kind == Kind.First) Stage(news) { queue.remove(news) }
        else Box(Modifier.fillMaxWidth().statusBarsPadding().padding(top = 8.dp, start = 12.dp, end = 12.dp), contentAlignment = Alignment.TopCenter) { Island(news) { queue.remove(news) } }
    }
}

// ---------- the stage ----------

/** One clock for a scene, in seconds. With animations turned off on the phone it shows the result, still. */
@Composable
private fun rememberClock(length: Float, done: () -> Unit, mark: Float, feel: HapticFeedbackType): () -> Float {
    val clock = remember { Animatable(0f) }
    val haptic = LocalHapticFeedback.current
    LaunchedEffect(Unit) {
        val still = (currentCoroutineContext()[MotionDurationScale]?.scaleFactor ?: 1f) == 0f
        launch {
            delay(if (still) 0 else (mark * 1000).toLong())
            haptic.performHapticFeedback(feel)
        }
        if (still) {
            clock.snapTo(length - 0.5f)
            delay(1800)
        } else clock.animateTo(length, tween((length * 1000).toInt(), easing = LinearEasing))
        done()
    }
    return { clock.value }
}

/** Full screen: the plain page colour, then violet that spreads from the check. Touches go through to the app. */
@Composable
private fun Stage(news: News, done: () -> Unit) {
    val time = rememberClock(Times.END, done, Times.CHECK, HapticFeedbackType.Confirm)
    Box(
        Modifier.fillMaxSize().graphicsLayer {
            val t = time()
            val out = ((t - Times.OUT) / 0.45f).coerceIn(0f, 1f)
            alpha = (t / 0.4f).coerceIn(0f, 1f) * (1 - out)
            scaleX = 1 + 0.03f * out
            scaleY = 1 + 0.03f * out
        }.background(C.page).drawBehind {
            val p = ((time() - Times.CHECK) / 0.75f).coerceIn(0f, 1f)
            if (p > 0) drawCircle(Violet, size.run { hypot(width, height) } * 0.62f * (1 - (1 - p).pow(3)), center - Offset(0f, 50.dp.toPx()))
        }.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
        contentAlignment = Alignment.Center,
    ) {
        ThreadScene(time, Scene.Stage, deviceIcon(news.platform), Modifier.offset(y = (-50).dp), wash = true)
        Column(
            Modifier.offset(y = 96.dp).padding(horizontal = 28.dp).graphicsLayer {
                val p = ((time() - Times.TEXT) / 0.8f).coerceIn(0f, 1f)
                val out = 1 - (1 - p).pow(4)
                alpha = out
                translationY = (1 - out) * 24.dp.toPx()
            },
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(news.kind.text, style = Type.Title.copy(fontSize = 34.sp, lineHeight = 40.sp), color = Color.White)
            Text(news.name, Modifier.padding(top = 4.dp), style = Type.Item.copy(fontSize = 18.sp, lineHeight = 24.sp), color = Color.White.copy(alpha = 0.85f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

// ---------- the island ----------

@Composable
private fun Island(news: News, done: () -> Unit) {
    val off = news.kind == Kind.Off
    val file = news.kind == Kind.Sent || news.kind == Kind.Received
    val length = if (off) 2.7f else 3.6f
    val time = rememberClock(length, done, if (off) 0.75f else Times.CHECK, if (off) HapticFeedbackType.Reject else HapticFeedbackType.Confirm)
    Row(
        Modifier
            .graphicsLayer {
                val t = time()
                val open = (1 - settle(t, 7f, 8f)).coerceAtLeast(0f)
                val out = ((t - length + 0.4f) / 0.4f).coerceIn(0f, 1f).pow(2)
                alpha = (t / 0.2f).coerceIn(0f, 1f) * (1 - out)
                scaleX = (0.5f + 0.5f * open) * (1 - 0.3f * out)
                scaleY = scaleX
                translationY = ((open - 1f) * 40 - 36 * out).dp.toPx()
                transformOrigin = TransformOrigin(0.5f, 0f)
            }
            .background(Ink, CircleShape).clip(CircleShape)
            .border(1.dp, Color.White.copy(alpha = 0.14f), CircleShape)
            .padding(start = 12.dp, end = 22.dp, top = 11.dp, bottom = 11.dp)
            .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ThreadScene(time, Scene.Island, deviceIcon(news.platform), file = file, back = news.kind == Kind.Received, broken = off)
        Column(Modifier.padding(start = 13.dp).widthIn(max = 138.dp), verticalArrangement = Arrangement.Center) {
            Text(news.name, style = Type.Item.copy(fontSize = 15.sp, lineHeight = 20.sp), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(news.detail?.let { "${news.kind.text} $it" } ?: news.kind.text, style = Type.Small, color = if (off) Color(0xFFBDBDC4) else Mint, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
