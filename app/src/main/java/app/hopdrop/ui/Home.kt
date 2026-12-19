package app.hopdrop.ui

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.hopdrop.App
import app.hopdrop.R
import app.hopdrop.Shared
import app.hopdrop.core.Codes
import app.hopdrop.core.Engine
import app.hopdrop.core.Format
import app.hopdrop.core.Status
import app.hopdrop.core.TState
import app.hopdrop.core.UiState

enum class Screen { Home, Devices, Files, Settings }

/** Room the floating bar takes at the bottom of every screen. */
val BAR_SPACE = 100.dp

/** Icons on the dark bar. */
private val BarFace = Color(0xFF232327)
private val Haze = Color(0xFFBDBDC4)

@Composable
fun Main(app: App) {
    val state by app.engine.state.collectAsStateWithLifecycle()
    val shared by app.shared.collectAsStateWithLifecycle()
    var screen by rememberSaveable { mutableStateOf(Screen.Home) }
    var sending by rememberSaveable { mutableStateOf(false) }
    // null: nobody has chosen yet, so a device that is alone is chosen.
    var picks by rememberSaveable { mutableStateOf<ArrayList<String>?>(null) }
    var connecting by rememberSaveable { mutableStateOf(false) }
    var problem by rememberSaveable { mutableStateOf<String?>(null) }
    val context = LocalContext.current
    val engine = app.engine
    KeepPlace(state.settings.location, engine)
    val night = C.dark

    BackHandler(screen != Screen.Home) { screen = Screen.Home }
    LaunchedEffect(shared) { if (shared != null) screen = Screen.Home }
    val view = LocalView.current
    SideEffect {
        (view.context as? Activity)?.window?.let {
            WindowCompat.getInsetsController(it, view).apply {
                isAppearanceLightStatusBars = !night
                isAppearanceLightNavigationBars = !night
            }
        }
    }

    val only = state.paired.filter { it.linked }.singleOrNull() ?: state.paired.singleOrNull()
    val locate = rememberLocationSwitch(engine) { Toast.makeText(context, "Allow your location in the app's settings to see distances", Toast.LENGTH_LONG).show() }
    val codes = state.paired.filter { !it.asked }.map { it.code }.filter { picks?.contains(it) ?: (it == only?.code) }
    fun toggle(code: String) {
        picks = ArrayList(if (code in codes) codes - code else codes + code)
    }

    /** The Send buttons: what another app shared goes out, otherwise ask who and what. */
    fun send() {
        val s = shared
        when {
            state.paired.isEmpty() -> connecting = true
            s == null || codes.isEmpty() -> sending = true
            else -> {
                if (s.text != null) engine.sendText(codes, s.text) else engine.sendFiles(codes, s.sources)
                app.shared.value = null
                sending = false
                picks = null
            }
        }
    }

    Box(Modifier.fillMaxSize().background(C.page)) {
        if (!state.ready) Box(Modifier.fillMaxSize().background(C.page))
        else {
            AnimatedContent(
                screen, label = "screen",
                transitionSpec = {
                    // Slides a little towards where the button is, and settles softly.
                    val way = if (targetState.ordinal > initialState.ordinal) 1 else -1
                    (slideInHorizontally(spring(0.85f, 320f)) { it / 7 * way } + fadeIn(tween(240))) togetherWith (slideOutHorizontally(spring(0.85f, 320f)) { -it / 9 * way } + fadeOut(tween(160)))
                },
            ) { s ->
                when (s) {
                    Screen.Home -> Home(
                        state, shared, codes,
                        onStar = {
                            if (it.nearby) {
                                engine.addDevice(it.code)
                                picks = ArrayList(codes + it.code)
                            } else toggle(it.code)
                        },
                        onSend = ::send,
                        onCentre = { if (state.moving) screen = Screen.Files else connecting = true },
                        onQr = { connecting = true },
                        onLocate = { if (state.settings.location) engine.update { it.copy(location = false) } else locate() },
                        onDropShared = {
                            shared?.sources?.forEach { it.release() }
                            app.shared.value = null
                        },
                    )
                    Screen.Devices -> DevicesScreen(state, engine) { connecting = true }
                    Screen.Files -> FilesScreen(state, engine)
                    Screen.Settings -> SettingsScreen(state, engine)
                }
            }
            BottomBar(
                screen, state.moving && screen != Screen.Files, Modifier.align(Alignment.BottomCenter), { screen = it },
                onSend = ::send,
                onScan = {
                    scan(context, found = {
                        problem = join(it, state, engine)
                        connecting = problem != null
                    }, failed = {
                        problem = it
                        connecting = true
                    })
                },
            )
        }
        ConnectNews(state, engine.events)
    }

    if (sending) SendSheet(state, codes, engine, ::toggle, held = if (shared != null) ::send else null) { sent ->
        sending = false
        if (sent) picks = null
    }
    if (connecting) ConnectSheet(state, engine, problem) {
        connecting = false
        problem = null
    }
    // Once something connects, the sheet with the code has done its job.
    val linked = state.devices.count { it.linked }
    LaunchedEffect(linked) { if (linked > 0) connecting = false }
    Requests(state, engine)
    val declined = state.devices.find { it.declined }
    LaunchedEffect(declined?.code) { if (declined != null) Toast.makeText(context, "${declined.label} declined", Toast.LENGTH_LONG).show() }
}

// ---------- Home ----------

@Composable
private fun Home(state: UiState, shared: Shared?, codes: List<String>, onStar: (Star) -> Unit, onSend: () -> Unit, onCentre: () -> Unit, onQr: () -> Unit, onDropShared: () -> Unit, onLocate: () -> Unit) {
    val running = state.transfers.filter { it.state == TState.Active }
    val active = running.firstOrNull()
    val chosen = state.paired.filter { it.code in codes }
    val all = state.paired.map { d -> Star(d.code, d.label, d.platform, d.linked, false, state.transfers.firstOrNull { it.peer == d.code && it.state == TState.Active }, if (d.linked) null else d.short, d.place?.let { state.me.place?.to(it) }) } +
        state.nearby.map { Star(it.code, it.name, it.platform, linked = false, nearby = true) }
    val linked = all.count { it.linked }
    val more = all.size - MAX_STARS
    /** Asked to connect, and it has not answered yet. */
    val asked = state.paired.find { it.asked }

    Column(Modifier.fillMaxSize().background(C.page).statusBarsPadding().navigationBarsPadding(), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.widthIn(max = 620.dp).fillMaxWidth().height(60.dp).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
            Logo(Modifier.weight(1f))
            val (text, color) = when (state.me.status) {
                Status.Online -> "Online" to C.ok
                Status.Starting -> "Connecting…" to C.warn
                else -> "Offline" to C.bad
            }
            // Only worth saying when it is not so.
            if (state.me.status != Status.Online) Text(text, style = Type.Small, color = color)
            else Row(
                Modifier.raised(C.surface, C.edge, 18.dp, 3.dp, role = Role.Button, onClick = onLocate).padding(start = 10.dp, end = 13.dp, top = 7.dp, bottom = 7.dp),
                horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Place, null, Modifier.size(15.dp), C.accent)
                Text(if (state.settings.location) "Hide distances" else "Show distances", style = Type.Small.copy(fontWeight = FontWeight.Bold), color = C.accent)
            }
        }
        CityMap(all.take(MAX_STARS), chosen = codes,
            progress = if (running.isEmpty()) null else running.sumOf { it.done }.toFloat() / running.sumOf { it.total }.coerceAtLeast(1), Modifier.weight(1f), onStar, onCentre)
        if (shared != null) SharedCard(shared, onDropShared)
        else Column(Modifier.padding(horizontal = 28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                when {
                    active != null -> (if (active.incoming) "Receiving from " else "Sending to ") + (if (running.size == 1) active.peerName else "${running.distinctBy { it.peer }.size} devices")
                    chosen.size > 1 -> "${chosen.size} devices selected"
                    chosen.isNotEmpty() -> "Ready to send to ${chosen[0].label}"
                    linked > 0 -> "Who gets it?"
                    asked != null -> "Waiting for ${asked.label}"
                    all.any { it.nearby } -> "Tap a device to connect"
                    state.paired.size == 1 -> state.paired[0].label
                    all.isNotEmpty() -> "Your devices"
                    else -> "Connect a device"
                },
                style = Type.Heading, color = C.text, textAlign = TextAlign.Center,
            )
            Text(
                state.me.error ?: when {
                    active != null -> active.title + Format.eta(active.total - active.done, active.speed).let { if (it.isEmpty()) "" else ", $it" }
                    chosen.size > 1 -> chosen.joinToString { it.label }
                    chosen.size == 1 && chosen[0].linked && state.me.place != null -> chosen[0].place?.let { "${state.me.place.to(it).text}" } ?: "It has not shared its location yet"
                    chosen.isNotEmpty() && all.count { !it.nearby } == 1 -> "Photos, videos, files or a link"
                    linked > 0 -> "Tap one or more devices" + if (more > 0) ", $more more under the + button" else if (all.any { it.nearby }) ". Dashed ones are nearby: tap to connect." else ""
                    asked != null -> "${asked.status(state.me)}. Tap Accept on it"
                    all.isEmpty() -> "Scan its QR code, or let it scan this one"
                    state.paired.size == 1 -> state.paired[0].status(state.me)
                    else -> "None of them is connected. Open DropKiwi on one"
                },
                Modifier.padding(top = 2.dp), style = Type.Small, color = C.muted, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
        }
        // Once somebody is chosen, the way on is right below.
        AnimatedVisibility(codes.isNotEmpty(), enter = expandVertically(spring(0.7f, 400f)) + scaleIn(spring(0.6f, 400f), 0.8f) + fadeIn(), exit = shrinkVertically() + scaleOut(targetScale = 0.8f) + fadeOut()) {
            Pill(if (codes.size > 1) "Send to ${codes.size} devices" else "Send files", Modifier.padding(top = 12.dp), Icons.Send, height = 46.dp, onClick = onSend)
        }
        ThisPhone(state, onQr)
        Spacer(Modifier.height(BAR_SPACE))
    }
}

/** The kiwi and the name, with a violet drop for the dot of the first i, as on the website. */
@Composable
private fun Logo(modifier: Modifier) {
    var dot by remember { mutableStateOf<Rect?>(null) }
    Row(modifier.clearAndSetSemantics { contentDescription = "DropKiwi" }, verticalAlignment = Alignment.CenterVertically) {
        Image(painterResource(R.drawable.kiwi), null, Modifier.size(38.dp, 34.dp))
        Text(
            "dropk\u0131wi",
            Modifier.padding(start = 9.dp).drawBehind {
                val i = dot ?: return@drawBehind
                val w = 5.2.dp.toPx()
                val top = i.top + i.height * 0.08f
                val x = i.center.x
                val drop = Path().apply {
                    moveTo(x, top)
                    cubicTo(x + w * 0.2f, top + w * 0.3f, x + w / 2, top + w * 0.6f, x + w / 2, top + w * 0.85f)
                    arcTo(Rect(x - w / 2, top + w * 0.35f, x + w / 2, top + w * 1.35f), 0f, 180f, false)
                    cubicTo(x - w / 2, top + w * 0.6f, x - w * 0.2f, top + w * 0.3f, x, top)
                }
                drawPath(drop, Violet)
            },
            style = Type.Heading.copy(fontSize = 25.sp, lineHeight = 30.sp), color = C.text, onTextLayout = { dot = it.getBoundingBox(5) },
        )
    }
}

/** This phone's QR code and name on a raised card, always in reach of the other device's camera. */
@Composable
private fun ThisPhone(state: UiState, onQr: () -> Unit) {
    val context = LocalContext.current
    val code = Codes.format(state.me.code)
    Row(
        Modifier.padding(start = 18.dp, end = 18.dp, top = 14.dp).widthIn(max = 480.dp).fillMaxWidth()
            .raised(C.surface, C.edge, 32.dp, 6.dp, label = "Show it larger", onClick = onQr).padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(rememberQr(state), "QR code of this phone", Modifier.background(Color.White, RoundedCornerShape(20.dp)).padding(11.dp).size(88.dp), filterQuality = FilterQuality.None)
        Column(Modifier.weight(1f).padding(start = 15.dp)) {
            Text(state.me.name, style = Type.Item.copy(fontSize = 18.sp, lineHeight = 24.sp), color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(code, Modifier.padding(top = 3.dp), style = Type.Code, color = C.muted)
        }
        RoundButton(Icons.Copy, "Copy code", tint = C.text, back = C.surface, size = 44.dp, edge = C.edge) { context.copy(code) }
    }
}

@Composable
private fun SharedCard(s: Shared, onDrop: () -> Unit) {
    Row(
        Modifier.padding(horizontal = 18.dp).widthIn(max = 480.dp).fillMaxWidth().raised(C.surface, C.edge, 32.dp)
            .padding(start = 20.dp, top = 11.dp, bottom = 11.dp, end = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text("Choose who gets it", style = Type.Item, color = C.text)
            Text(
                s.text ?: "${s.sources.singleOrNull()?.name ?: "${s.sources.size} files"}, ${Format.bytes(s.sources.sumOf { it.size })}",
                style = Type.Small, color = C.muted, maxLines = 1, overflow = TextOverflow.MiddleEllipsis,
            )
        }
        RoundButton(Icons.Close, "Don't send", tint = C.muted, onClick = onDrop)
    }
}

// ---------- the floating bar ----------

@Composable
private fun BottomBar(screen: Screen, busy: Boolean, modifier: Modifier, go: (Screen) -> Unit, onSend: () -> Unit, onScan: () -> Unit) {
    Row(modifier.navigationBarsPadding().padding(bottom = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        // The white circle slides to the chosen screen; Send sits in the middle.
        val slide by animateDpAsState(listOf(0, 50, 152, 202)[screen.ordinal].dp, spring(0.68f, 380f), label = "slide")
        Row(
            Modifier.height(66.dp).background(BarFace, CircleShape).padding(horizontal = 7.dp).drawBehind { drawCircle(Color.White, 24.dp.toPx(), Offset(slide.toPx() + 24.dp.toPx(), size.height / 2)) },
            horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically,
        ) {
            BarItem("Home", Icons.House, screen == Screen.Home) { go(Screen.Home) }
            BarItem("Devices", Icons.Devices, screen == Screen.Devices) { go(Screen.Devices) }
            Box(Modifier.size(50.dp).press(onClick = onSend).background(Violet, CircleShape).semantics { contentDescription = "Send" }, contentAlignment = Alignment.Center) {
                Icon(Icons.Plus, null, Modifier.size(25.dp), Color.White)
            }
            Box {
                BarItem("Files", Icons.Folder, screen == Screen.Files) { go(Screen.Files) }
                if (busy) Box(Modifier.align(Alignment.TopEnd).padding(9.dp)) { Spacer(Modifier.size(9.dp).background(Violet, CircleShape)) }
            }
            BarItem("Settings", Icons.Sliders, screen == Screen.Settings) { go(Screen.Settings) }
        }
        Box(Modifier.size(66.dp).press(onClick = onScan).background(BarFace, CircleShape).semantics { contentDescription = "Scan a QR code" }, contentAlignment = Alignment.Center) {
            Icon(Icons.ScanQr, null, Modifier.size(27.dp), Color.White)
        }
    }
}

@Composable
private fun BarItem(text: String, icon: ImageVector, selected: Boolean, onClick: () -> Unit) {
    val ink by animateColorAsState(if (selected) Violet else Haze, label = "ink")
    Box(
        Modifier.size(48.dp).selectable(selected, remember { MutableInteractionSource() }, null, role = Role.Tab, onClick = onClick)
            .semantics { contentDescription = text },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, null, Modifier.size(22.dp), ink) }
}

// ---------- shared pieces ----------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(onClose: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(
        onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = C.page, contentColor = C.text,
        shape = RoundedCornerShape(topStart = 36.dp, topEnd = 36.dp),
    ) { Column(Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, bottom = 24.dp), content = content) }
}

fun Context.copy(text: String) {
    getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("DropKiwi", text))
    if (Build.VERSION.SDK_INT < 33) Toast.makeText(this, "Copied", Toast.LENGTH_SHORT).show()
}

/** Starts another app's screen, with a message when nothing on the phone can open it. */
fun Context.launch(i: Intent, missing: String = "No app on this phone can open it") {
    runCatching { startActivity(i) }.onFailure { Toast.makeText(this, missing, Toast.LENGTH_SHORT).show() }
}

/** Devices and files waiting for a yes or no, one at a time. */
@Composable
private fun Requests(state: UiState, engine: Engine) {
    var later by remember { mutableStateOf(emptySet<String>()) }
    val t = state.requests.lastOrNull { it.id !in later }
    val d = state.asking.firstOrNull { it.code !in later }
    if (t != null) {
        val known = state.devices.find { it.code == t.peer }?.paired == true
        Ask(
            if (t.text != null) Icons.Text else Icons.Down,
            "${t.peerName} wants to send you ${if (t.text != null) "a text" else t.title}",
            if (t.text != null) "It is shown once you accept." else "${Format.bytes(t.total)}, saved in Downloads in the DropKiwi folder.",
            "Decline", "Accept", { engine.respond(t.id, false) }, { engine.respond(t.id, true) }, { later = later + t.id },
            extra = if (known) null else "Accept and save this device" to { engine.respond(t.id, true, pair = true) },
        )
    } else if (d != null) Ask(
        deviceIcon(d.platform), "${d.label} wants to connect",
        "${d.platform}. Accept it only if it is yours or someone you know: its files then arrive without asking.",
        "Decline", "Accept", { engine.removeDevice(d.code) }, { engine.addDevice(d.code) }, { later = later + d.code },
    ) else {
        // A connected device shows how far away it is: offer to do the same, once. Both have to, or neither sees it.
        val context = LocalContext.current
        val prefs = remember { context.getSharedPreferences("ui", Context.MODE_PRIVATE) }
        var no by remember { mutableStateOf(prefs.getBoolean("place-no", false)) }
        val share = rememberLocationSwitch(engine) { Toast.makeText(context, "Allow your location in the app's settings to see distances", Toast.LENGTH_LONG).show() }
        fun never() {
            prefs.edit().putBoolean("place-no", true).apply()
            no = true
        }
        val p = state.wantsPlace
        if (p != null && !no) Ask(
            Icons.Place, "${p.label} wants to see how far away you are",
            "Your connected devices then see your distance, and you see theirs. It never goes to a server.",
            "Not now", "Share", ::never, { never(); share() }, ::never,
        )
    }
}

@Composable
private fun Ask(
    icon: ImageVector, title: String, text: String, no: String, yes: String, onNo: () -> Unit, onYes: () -> Unit, close: () -> Unit,
    extra: Pair<String, () -> Unit>? = null,
) = Sheet(close) {
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Badge(icon, 40.dp)
        Text(title, Modifier.padding(top = 16.dp), style = Type.Heading, color = C.text, textAlign = TextAlign.Center)
        Text(text, Modifier.padding(top = 6.dp, bottom = 22.dp), style = Type.Body, color = C.muted, textAlign = TextAlign.Center)
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Pill(no, Modifier.weight(1f), look = Look.Soft, onClick = onNo)
            Pill(yes, Modifier.weight(1f), onClick = onYes)
        }
        if (extra != null) LinkText(extra.first, Modifier.padding(top = 6.dp), onClick = extra.second)
    }
}
