package app.hopdrop.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hopdrop.R
import kotlinx.coroutines.delay

/** The one accent, the same as on the website: for what can be tapped, and for progress. Everything else is neutral. */
val Violet = Color(0xFF6C4CF5)
val VioletEdge = Color(0xFF4628C7)
val Ink = Color(0xFF18181B)
val Green = Color(0xFF16A35A)
val Mint = Color(0xFF4ADE80)

data class Palette(
    val page: Color, val surface: Color, val edge: Color, val line: Color, val text: Color, val muted: Color,
    val accent: Color, val ok: Color, val warn: Color, val bad: Color, val dark: Boolean,
)

private val Light = Palette(
    page = Color(0xFFF4F4F7), surface = Color.White, edge = Color(0xFFD2D2DA), line = Color(0xFFE3E3E8), text = Ink, muted = Color(0xFF63636C),
    accent = Color(0xFF5B3BE0), ok = Color(0xFF14804A), warn = Color(0xFF9A6200), bad = Color(0xFFC92F45), dark = false,
)
private val Dark = Palette(
    page = Color(0xFF121213), surface = Color(0xFF1E1E21), edge = Color(0xFF3B3B42), line = Color(0xFF313135), text = Color(0xFFF4F4F5), muted = Color(0xFFA6A6AE),
    accent = Color(0xFFA594FF), ok = Mint, warn = Color(0xFFFFC861), bad = Color(0xFFFF8A98), dark = true,
)

private val LocalPalette = staticCompositionLocalOf { Light }
val C: Palette @Composable get() = LocalPalette.current

@OptIn(ExperimentalTextApi::class)
private val Jakarta = FontFamily(
    listOf(400, 500, 600, 700, 800).map { w ->
        Font(R.font.jakarta, FontWeight(w), variationSettings = FontVariation.Settings(FontVariation.weight(w)))
    },
)

object Type {
    val Title = TextStyle(fontFamily = Jakarta, fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-1).sp)
    val Heading = TextStyle(fontFamily = Jakarta, fontSize = 21.sp, lineHeight = 27.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.5).sp)
    val Item = TextStyle(fontFamily = Jakarta, fontSize = 15.5.sp, lineHeight = 21.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.2).sp)
    val Body = TextStyle(fontFamily = Jakarta, fontSize = 15.sp, lineHeight = 22.sp, fontWeight = FontWeight.Medium)
    val Small = TextStyle(fontFamily = Jakarta, fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.Medium)
    val Code = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 19.sp, lineHeight = 26.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
}

@Composable
fun HopTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val p = if (dark) Dark else Light
    val base = if (dark) darkColorScheme() else lightColorScheme()
    MaterialTheme(
        colorScheme = base.copy(
            primary = Violet, onPrimary = Color.White, background = p.page, onBackground = p.text, surface = p.surface, onSurface = p.text,
            surfaceContainerLow = p.surface, surfaceContainerHigh = p.surface, onSurfaceVariant = p.muted, outline = p.line,
        ),
        typography = Typography(bodyLarge = Type.Body, bodyMedium = Type.Body, labelLarge = Type.Item, titleLarge = Type.Heading),
    ) { CompositionLocalProvider(LocalPalette provides p, content = content) }
}

/** Shrinks a little under the finger. */
fun Modifier.press(enabled: Boolean = true, label: String? = null, onClick: () -> Unit) = composed {
    val touch = remember { MutableInteractionSource() }
    val down by touch.collectIsPressedAsState()
    val scale by animateFloatAsState(if (down) 0.95f else 1f, label = "press")
    graphicsLayer {
        scaleX = scale
        scaleY = scale
    }.clickable(touch, null, enabled, label, Role.Button, onClick = onClick)
}

/** How far raised things stand out: the height of the solid edge below them. */
val RAISE = 5.dp

/**
 * A raised pill: a flat face on a solid edge, the same as the cards on the website. Under the finger it sinks onto its
 * edge. No shadows or gradients, so it costs nothing to scroll.
 */
fun Modifier.raised(
    face: Color, edge: Color, radius: Dp = 28.dp, raise: Dp = RAISE, rim: Boolean = true, enabled: Boolean = true, label: String? = null, role: Role = Role.Button, onClick: (() -> Unit)? = null,
) = composed {
    val touch = remember { MutableInteractionSource() }
    val down by touch.collectIsPressedAsState()
    val sink by animateFloatAsState(if (down && onClick != null) 1f else 0f, spring(0.6f, 900f), label = "sink")
    drawBehind {
        val r = CornerRadius(radius.toPx().coerceAtMost((size.height - raise.toPx()) / 2))
        val high = raise.toPx()
        val top = high * sink.coerceIn(0f, 1f)
        val box = Size(size.width, size.height - high)
        drawRoundRect(edge, Offset(0f, high), box, r)
        drawRoundRect(if (rim) edge else face, Offset(0f, top), box, r)
        if (rim) {
            val w = 1.dp.toPx()
            drawRoundRect(face, Offset(w, top + w), Size(box.width - 2 * w, box.height - 2 * w), CornerRadius((r.x - w).coerceAtLeast(0f)))
        }
    }
        .then(if (onClick != null) Modifier.clickable(touch, null, enabled, label, role, onClick = onClick) else Modifier)
        .graphicsLayer { translationY = raise.toPx() * sink.coerceIn(0f, 1f) }
        .padding(bottom = raise)
}

enum class Look { Strong, Soft }

@Composable
fun Pill(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, look: Look = Look.Strong, enabled: Boolean = true, height: Dp = 54.dp, onClick: () -> Unit) {
    val ink = when (look) {
        Look.Strong -> Color.White
        Look.Soft -> C.text
    }
    val back = when (look) {
        Look.Strong -> Modifier.raised(Violet, VioletEdge, height, rim = false, enabled = enabled, onClick = onClick)
        Look.Soft -> Modifier.raised(C.surface, C.edge, height, enabled = enabled, onClick = onClick)
    }
    Row(
        modifier.alpha(if (enabled) 1f else 0.4f).then(back).defaultMinSize(minHeight = height).padding(horizontal = 22.dp),
        horizontalArrangement = Arrangement.spacedBy(9.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Icon(icon, null, Modifier.size(19.dp), ink)
        Text(text, style = Type.Item, color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
fun RoundButton(icon: ImageVector, label: String, modifier: Modifier = Modifier, tint: Color = C.text, back: Color = Color.Transparent, size: Dp = 44.dp, edge: Color? = null, onClick: () -> Unit) {
    Box(
        (if (edge != null) modifier.size(size, size + 3.dp).raised(back, edge, size, 3.dp, onClick = onClick) else modifier.size(size).press(onClick = onClick).background(back, CircleShape)).semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, null, Modifier.size(size * 0.45f), tint) }
}

@Composable
fun LinkText(text: String, modifier: Modifier = Modifier, color: Color = C.accent, onClick: () -> Unit) {
    Text(text, modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 14.dp, vertical = 12.dp), style = Type.Item.copy(fontSize = 14.5.sp), color = color)
}

/** Comes up from below a moment after the one before it, and settles with a small bounce. */
fun Modifier.popIn(index: Int) = composed {
    val up = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        delay(60L + 45L * index)
        up.animateTo(1f, spring(0.58f, 320f))
    }
    graphicsLayer {
        alpha = up.value.coerceIn(0f, 1f)
        translationY = (1 - up.value) * 56.dp.toPx()
        scaleX = 0.92f + 0.08f * up.value
        scaleY = scaleX
    }
}

/** Which way something went: green and down for what arrived, violet and up for what was sent. */
@Composable
fun Way(incoming: Boolean, size: Dp = 46.dp, modifier: Modifier = Modifier) {
    Box(modifier.size(size).background(if (incoming) Green else Violet, CircleShape), contentAlignment = Alignment.Center) {
        Icon(if (incoming) Icons.Down else Icons.Up, if (incoming) "Received" else "Sent", Modifier.size(size * 0.5f), Color.White)
    }
}

/** The icon at the start of a row. */
@Composable
fun Badge(icon: ImageVector, size: Dp = 24.dp, tint: Color = C.text) = Icon(icon, null, Modifier.size(size), tint)

@Composable
fun Divider() = Spacer(Modifier.fillMaxWidth().height(1.dp).background(C.line))

@Composable
fun Progress(value: Float, modifier: Modifier = Modifier, paused: Boolean = false) {
    Box(modifier.fillMaxWidth().height(6.dp).background(C.line, CircleShape)) {
        Box(Modifier.fillMaxWidth(value.coerceIn(0f, 1f)).height(6.dp).background(if (paused) C.muted else Violet, CircleShape))
    }
}

@Composable
fun Field(
    value: String, onChange: (String) -> Unit, hint: String, modifier: Modifier = Modifier, style: TextStyle = Type.Body, lines: Int = 1,
    keyboard: KeyboardOptions = KeyboardOptions.Default, actions: KeyboardActions = KeyboardActions.Default,
) {
    @Suppress("DEPRECATION") // the state-based field has no simple way to filter what is typed
    BasicTextField(
        value, onChange, modifier, textStyle = style.copy(color = C.text), cursorBrush = SolidColor(Violet), singleLine = lines == 1, minLines = lines, maxLines = if (lines == 1) 1 else 8,
        keyboardOptions = keyboard, keyboardActions = actions,
        decorationBox = { inner ->
            Box(
                Modifier.background(C.edge, RoundedCornerShape(if (lines == 1) 27.dp else 22.dp)).padding(start = 1.dp, top = 1.dp, end = 1.dp, bottom = 3.dp)
                    .background(C.surface, RoundedCornerShape(if (lines == 1) 27.dp else 22.dp)).defaultMinSize(minHeight = 54.dp).padding(horizontal = 20.dp, vertical = 15.dp),
                contentAlignment = if (lines == 1) Alignment.CenterStart else Alignment.TopStart,
            ) {
                if (value.isEmpty()) Text(hint, style = style, color = C.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                inner()
            }
        },
    )
}

fun deviceIcon(platform: String): ImageVector = if (Regex("android|ios|iphone|ipad", RegexOption.IGNORE_CASE).containsMatchIn(platform)) Icons.Smartphone else Icons.Laptop
