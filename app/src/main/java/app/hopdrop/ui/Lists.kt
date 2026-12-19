package app.hopdrop.ui

import android.content.Intent
import android.net.Uri
import android.util.LruCache
import android.util.Size as PixelSize
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hopdrop.BuildConfig
import app.hopdrop.core.Codes
import app.hopdrop.core.DEFAULT_SITE
import app.hopdrop.core.Engine
import app.hopdrop.core.Format
import app.hopdrop.core.Settings
import app.hopdrop.core.TFile
import app.hopdrop.core.TState
import app.hopdrop.core.Transfer
import app.hopdrop.core.UiState
import app.hopdrop.core.cleanSite
import app.hopdrop.files.Open
import app.hopdrop.files.mimeOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// ---------- Files ----------

private enum class Show(val text: String) { All("All"), Received("Received"), Sent("Sent") }

@Composable
fun FilesScreen(state: UiState, engine: Engine) {
    val context = LocalContext.current
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    var show by rememberSaveable { mutableStateOf(Show.All) }
    val active = state.transfers.firstOrNull { it.state == TState.Active }
    val list = state.transfers.filter { it.id != active?.id && (show == Show.All || it.incoming == (show == Show.Received)) }
    Box(Modifier.fillMaxSize().background(C.page).statusBarsPadding().navigationBarsPadding(), contentAlignment = Alignment.TopCenter) {
        LazyColumn(Modifier.widthIn(max = 620.dp).fillMaxSize(), contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 10.dp, bottom = BAR_SPACE + 10.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Row(Modifier.padding(start = 4.dp).heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Files", Modifier.weight(1f), style = Type.Title, color = C.text)
                    if (state.transfers.any { it.state.finished }) LinkText("Clear") { engine.clearHistory() }
                }
            }
            if (active != null) item(key = "active") { Box(Modifier.animateItem()) { ActiveCard(active) { engine.cancel(active.id) } } }
            item {
                Row(Modifier.padding(bottom = 2.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Show.entries.forEach { s ->
                        Text(
                            s.text, Modifier.raised(if (show == s) Violet else C.surface, if (show == s) VioletEdge else C.edge, 30.dp, 4.dp) { show = s }.padding(horizontal = 17.dp, vertical = 10.dp),
                            style = Type.Small.copy(fontWeight = Type.Item.fontWeight), color = if (show == s) Color.White else C.text,
                        )
                    }
                    Box(Modifier.weight(1f))
                    RoundButton(Icons.Folder, "Open Downloads", back = C.surface, size = 42.dp, edge = C.edge) { context.launch(Open.downloads()) }
                }
            }
            if (list.isEmpty() && active == null) item {
                Column(Modifier.fillMaxWidth().padding(top = 60.dp, start = 24.dp, end = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Badge(Icons.Files, 40.dp, C.muted)
                    Text("Nothing here yet", Modifier.padding(top = 18.dp), style = Type.Heading, color = C.text)
                    Text("Files and texts you send and receive show up here. Received files are in Downloads, in the DropKiwi folder.", Modifier.padding(top = 6.dp), style = Type.Body, color = C.muted, textAlign = TextAlign.Center)
                }
            }
            items(list, key = { it.id }) { t -> Box(Modifier.animateItem()) { TransferRow(t, engine) { open = t.id } } }
        }
    }
    state.transfers.find { it.id == open }?.let { TransferSheet(it, engine) { open = null } }
}

/** The transfer that is running, big. */
@Composable
private fun ActiveCard(t: Transfer, onCancel: () -> Unit) {
    Column(Modifier.fillMaxWidth().raised(C.surface, C.edge, 32.dp, 6.dp).padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box {
            Liquid(t.progress, 148.dp, Type.Title.copy(fontSize = Type.Title.fontSize * 1.15f), C.line, C.text, SolidColor(Violet), Color.White)
            Way(t.incoming, 42.dp, Modifier.align(Alignment.BottomEnd).background(C.surface, CircleShape).padding(3.dp))
        }
        Text("${if (t.incoming) "Receiving from" else "Sending to"} ${t.peerName}", Modifier.padding(top = 16.dp), style = Type.Heading, color = C.text, textAlign = TextAlign.Center)
        Text(t.title, Modifier.padding(top = 3.dp), style = Type.Body, color = C.muted, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
        Text(status(t), style = Type.Small, color = C.muted, textAlign = TextAlign.Center)
        Pill("Cancel", Modifier.fillMaxWidth().padding(top = 16.dp), look = Look.Soft, height = 48.dp, onClick = onCancel)
    }
}

/** What kind of thing it is, as an icon. */
private fun kind(t: Transfer): ImageVector {
    if (t.text != null) return (if (Format.isUrl(t.text)) Icons.Link else Icons.Type)
    if (t.files.size != 1) return Icons.Folder
    val mime = mimeOf(t.files[0].name).let { if (it == "application/octet-stream") t.files[0].mime.ifBlank { it } else it }
    return when {
        mime.startsWith("image/") -> Icons.Image
        mime.startsWith("video/") -> Icons.Video
        mime.startsWith("audio/") -> Icons.Music
        mime.contains("zip") || mime.contains("rar") || mime.contains("tar") || mime.contains("7z") -> Icons.Archive
        mime.contains("android.package") -> Icons.Package
        else -> Icons.Text
    }
}

/** Small previews of pictures and videos, kept while the app runs. */
private val previews = LruCache<String, ImageBitmap>(80)

/** The picture itself where there is one, with the direction on its corner; else the direction alone. */
@Composable
private fun Face(t: Transfer, f: TFile?, size: Dp) {
    val context = LocalContext.current
    val uri = f?.uri
    val seen = uri != null && mimeOf(f.name).let { it.startsWith("image/") || it.startsWith("video/") }
    val picture by produceState<ImageBitmap?>(uri?.let { previews[it] }, uri) {
        if (seen && uri != null && value == null) value = withContext(Dispatchers.IO) {
            runCatching { context.contentResolver.loadThumbnail(Uri.parse(uri), PixelSize(160, 160), null).asImageBitmap() }.getOrNull()
        }?.also { previews.put(uri, it) }
    }
    val shown = picture
    if (shown == null) Way(t.incoming, size)
    else Box(Modifier.size(size)) {
        Image(shown, null, Modifier.size(size).clip(RoundedCornerShape(size * 0.34f)), contentScale = ContentScale.Crop)
        Way(t.incoming, size * 0.46f, Modifier.align(Alignment.BottomEnd).offset(5.dp, 4.dp).background(C.surface, CircleShape).padding(2.dp))
    }
}

/** Room for the cards that show below a stack. */
private val UNDER = 17.dp

/** The edges of two more cards underneath. */
private fun Modifier.stacked(face: Color, edge: Color) = drawBehind {
    for (i in 2 downTo 1) {
        val inset = 14.dp.toPx() * i
        val bottom = size.height - UNDER.toPx() + 8.5.dp.toPx() * i
        val box = Size(size.width - 2 * inset, 60.dp.toPx())
        val r = CornerRadius(26.dp.toPx())
        drawRoundRect(edge, Offset(inset, bottom - box.height), box, r)
        val w = 1.dp.toPx()
        drawRoundRect(face, Offset(inset + w, bottom - box.height - 4.dp.toPx()), Size(box.width - 2 * w, box.height), r)
    }
}.padding(bottom = UNDER)

/** One transfer as a raised pill. Several files at once are one stack; tapping it shows them all. */
@Composable
private fun TransferRow(t: Transfer, engine: Engine, onClick: () -> Unit) {
    val many = t.files.size > 1
    Column(
        (if (many) Modifier.stacked(C.surface, C.edge) else Modifier).fillMaxWidth()
            .raised(C.surface, C.edge, label = if (many) "Show all files" else "Details", onClick = onClick).padding(start = 12.dp, end = 8.dp, top = 11.dp, bottom = 11.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Face(t, t.files.singleOrNull(), 48.dp)
            Column(Modifier.weight(1f).padding(start = 14.dp, end = 6.dp)) {
                Text(t.title, style = Type.Item, color = C.text, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
                Text(
                    when {
                        t.state == TState.Done -> if (t.incoming) "Received from" else "Sent to"
                        else -> if (t.incoming) "From" else "To"
                    } + " ${t.peerName}",
                    style = Type.Small.copy(fontWeight = FontWeight.Bold), color = if (t.incoming) C.ok else C.accent, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                Text(status(t), style = Type.Small, color = if (t.state == TState.Failed) C.bad else C.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            when {
                !t.state.finished && t.state != TState.Requested -> RoundButton(Icons.Close, "Cancel", tint = C.muted) { engine.cancel(t.id) }
                t.canRetry && t.state != TState.Done -> RoundButton(Icons.Retry, "Try again", tint = C.accent) { engine.retry(t.id) }
                t.state == TState.Done -> Icon(kind(t), null, Modifier.padding(horizontal = 10.dp).size(20.dp), C.muted)
            }
        }
        if (t.state == TState.Paused || t.state == TState.Active) Progress(t.progress, Modifier.padding(top = 12.dp, end = 6.dp), paused = t.state == TState.Paused)
    }
}

private fun status(t: Transfer): String {
    return when (t.state) {
        TState.Queued -> "Waiting for ${t.peerName}"
        TState.Offered -> "Waiting for ${t.peerName} to accept"
        TState.Requested -> "Waiting for you"
        TState.Active -> {
            val speed = if (t.speed > 0) ", ${Format.bytes(t.speed.toLong())}/s" else ""
            val left = Format.eta(t.total - t.done, t.speed).let { if (it.isEmpty()) "" else ", $it" }
            "${Format.bytes(t.done)} of ${Format.bytes(t.total)}$speed$left"
        }
        TState.Paused -> t.error ?: "Paused"
        TState.Done -> "${Format.ago(t.createdAt)}${if (t.text == null) ", ${Format.bytes(t.total)}" else ""}"
        TState.Failed, TState.Cancelled, TState.Declined -> t.error ?: if (t.state == TState.Failed) "Failed" else if (t.state == TState.Declined) "Declined" else "Cancelled"
    }
}

@Composable
private fun TransferSheet(t: Transfer, engine: Engine, close: () -> Unit) {
    val context = LocalContext.current
    Sheet(close) {
        Row(Modifier.padding(bottom = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Face(t, t.files.singleOrNull(), 56.dp)
            Column(Modifier.padding(start = 16.dp)) {
                Text(if (t.text != null) (if (t.incoming) "Text from ${t.peerName}" else "Text to ${t.peerName}") else t.title, style = Type.Heading, color = C.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (t.text == null) Text("${if (t.incoming) "From" else "To"} ${t.peerName}", style = Type.Small.copy(fontWeight = FontWeight.Bold), color = if (t.incoming) C.ok else C.accent)
                Text(status(t), style = Type.Small, color = if (t.state == TState.Failed) C.bad else C.muted)
            }
        }
        if (t.text != null) {
            SelectionContainer(Modifier.fillMaxWidth().heightIn(max = 320.dp).raised(C.surface, C.edge).verticalScroll(rememberScrollState()).padding(18.dp)) { Text(t.text, style = Type.Body, color = C.text) }
            Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                val link = Format.isUrl(t.text)
                Pill("Copy", Modifier.weight(1f), Icons.Copy, if (link) Look.Soft else Look.Strong) {
                    context.copy(t.text)
                    close()
                }
                if (link) Pill("Open", Modifier.weight(1f), Icons.Open) { context.launch(Intent(Intent.ACTION_VIEW, Uri.parse(t.text.trim()))) }
            }
        } else {
            val got = t.files.filter { it.uri != null }
            if (t.files.size > 1) LazyColumn(Modifier.heightIn(max = 380.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(t.files) { f ->
                    Row(
                        Modifier.fillMaxWidth().raised(C.surface, C.edge, 24.dp, 4.dp, onClick = f.uri?.let { u -> { context.launch(Open.view(u, f.name)) } }).padding(start = 10.dp, end = 16.dp, top = 8.dp, bottom = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Face(t, f, 38.dp)
                        Text(f.name, Modifier.weight(1f).padding(start = 14.dp), style = Type.Item, color = C.text, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
                        Text(Format.bytes(f.size), Modifier.padding(start = 12.dp), style = Type.Small, color = C.muted)
                    }
                }
            }
            if (got.isNotEmpty()) Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Pill("Share", Modifier.weight(1f), Icons.Share, Look.Soft) {
                    context.launch(Open.share(got.take(100).map { it.uri!! }, if (got.size == 1) mimeOf(got[0].name) else "*/*"))
                }
                Pill("Open", Modifier.weight(1f), Icons.Open) { context.launch(if (got.size == 1) Open.view(got[0].uri!!, got[0].name) else Open.downloads()) }
            }
        }
        LinkText(if (t.state.finished) "Remove from the list" else "Cancel", Modifier.align(Alignment.CenterHorizontally).padding(top = 8.dp), C.bad) {
            if (t.state.finished) engine.forget(t.id) else engine.cancel(t.id)
            close()
        }
    }
}

// ---------- Settings ----------

/** What a settings row opens in a sheet. */
private enum class Edit { Name, Website, Server, Code }

@Composable
fun SettingsScreen(state: UiState, engine: Engine) {
    val s = state.settings
    var edit by rememberSaveable { mutableStateOf<Edit?>(null) }
    val close = { edit = null }
    Box(Modifier.fillMaxSize().background(C.page).statusBarsPadding().navigationBarsPadding(), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier.widthIn(max = 620.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 18.dp, end = 18.dp, top = 10.dp, bottom = BAR_SPACE + 10.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(Modifier.padding(start = 4.dp).heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) { Text("Settings", style = Type.Title, color = C.text) }
            Row(Modifier.fillMaxWidth().raised(C.surface, C.edge, 32.dp, 6.dp, label = "Change the name") { edit = Edit.Name }.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(58.dp).drawBehind { puck(Violet, VioletEdge, Color.White) }, contentAlignment = Alignment.Center) { Icon(Icons.Smartphone, null, Modifier.size(26.dp), Color.White) }
                Column(Modifier.weight(1f).padding(start = 16.dp)) {
                    Text(state.me.name, style = Type.Heading, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(Codes.format(state.me.code), style = Type.Code.copy(fontSize = 16.sp), color = C.muted)
                }
                Icon(Icons.Edit, null, Modifier.padding(end = 6.dp).size(20.dp), C.muted)
            }
            Group {
                Toggle("Accept from saved devices", "Unknown devices always have to ask", s.autoAccept, Icons.Shield) { v -> engine.update { it.copy(autoAccept = v) } }
                Divider()
                Toggle("Receive in the background", "Stays connected while the app is closed. Uses some battery", s.background, Icons.Down) { v -> engine.update { it.copy(background = v) } }
                Divider()
                val locate = rememberLocationSwitch(engine) { engine.update { it.copy(location = false) } }
                Toggle("Distances on the map", "Uses your location. Only connected devices see it, never a server", s.location, Icons.Place) { v -> if (v) locate() else engine.update { it.copy(location = false) } }
                Divider()
                Toggle("Show on this Wi-Fi", "Nearby devices can ask to connect", s.discoverable, Icons.Wifi) { v -> engine.update { it.copy(discoverable = v) } }
                Divider()
                Toggle("Sounds", "A chime when something connects or arrives", s.sounds, Icons.Bell) { v -> engine.update { it.copy(sounds = v) } }
            }
            Group {
                Choice("DropKiwi website", s.site.removePrefix("https://").ifBlank { "Not set" }, Icons.Globe) { edit = Edit.Website }
                Divider()
                Choice("Connection server", s.signalHost.ifBlank { "The public one" }, Icons.Server) { edit = Edit.Server }
                Divider()
                Choice("New code for this phone", "Saved devices then have to add it again", Icons.Qr) { edit = Edit.Code }
            }
            Text("DropKiwi ${BuildConfig.VERSION_NAME}. Files go from device to device and are never stored on a server.", Modifier.padding(horizontal = 6.dp), style = Type.Small, color = C.muted)
        }
    }
    when (edit) {
        Edit.Name -> Sheet(close) {
            SavedField("Name of this phone", s.deviceName, state.me.name) { v ->
                engine.update { it.copy(deviceName = v.trim().take(60)) }
                close()
            }
        }
        Edit.Website -> Sheet(close) {
            SavedField(
                "DropKiwi website", s.site, DEFAULT_SITE.removePrefix("https://"), KeyboardType.Uri,
                hint = "Lets the iPhone camera open this phone's QR code, and finds devices on the same Wi-Fi.",
                check = { if (it.isBlank()) null else engine.checkSite(it) },
            ) { v ->
                engine.update { it.copy(site = cleanSite(v) ?: DEFAULT_SITE) }
                close()
            }
        }
        Edit.Server -> Sheet(close) {
            Column(Modifier.verticalScroll(rememberScrollState()).imePadding(), verticalArrangement = Arrangement.spacedBy(14.dp)) { Server(s, engine, close) }
        }
        Edit.Code -> Sheet(close) {
            Text("Make a new code?", style = Type.Heading, color = C.text)
            Text("Devices that saved this phone have to add it again with the new code.", Modifier.padding(top = 6.dp, bottom = 20.dp), style = Type.Body, color = C.muted)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Pill("Keep it", Modifier.weight(1f), look = Look.Soft, onClick = close)
                Pill("New code", Modifier.weight(1f)) {
                    engine.newCode()
                    close()
                }
            }
        }
        null -> Unit
    }
}

/** Settings that belong together, on one raised card. */
@Composable
private fun Group(content: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxWidth().raised(C.surface, C.edge, 30.dp, 6.dp).padding(horizontal = 18.dp, vertical = 5.dp), content = content)

@Composable
private fun Choice(title: String, hint: String, icon: ImageVector, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).padding(vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
        Badge(icon, 22.dp, C.muted)
        Column(Modifier.weight(1f).padding(start = 16.dp)) {
            Text(title, style = Type.Item, color = C.text)
            Text(hint, style = Type.Small, color = C.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun Server(s: Settings, engine: Engine, close: () -> Unit) {
    Text("Connection server", style = Type.Heading, color = C.text)
    Text("Every device you connect must use the same server. Leave the address empty for the public one.", style = Type.Small, color = C.muted)
    var host by rememberSaveable { mutableStateOf(s.signalHost) }
    var port by rememberSaveable { mutableStateOf(s.signalPort.toString()) }
    var path by rememberSaveable { mutableStateOf(s.signalPath) }
    var key by rememberSaveable { mutableStateOf(s.signalKey) }
    var secure by rememberSaveable { mutableStateOf(s.signalSecure) }
    var ice by rememberSaveable { mutableStateOf(s.iceServers) }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Field(host, { host = it.trim() }, "Address", Modifier.weight(2f), keyboard = KeyboardOptions(keyboardType = KeyboardType.Uri))
        Field(port, { port = it.filter(Char::isDigit).take(5) }, "Port", Modifier.weight(1f), keyboard = KeyboardOptions(keyboardType = KeyboardType.Number))
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Field(path, { path = it.trim() }, "Path", Modifier.weight(1f))
        Field(key, { key = it.trim() }, "Key", Modifier.weight(1f))
    }
    Toggle("Secure connection", "Off only for a server on your own network", secure) { secure = it }
    Field(ice, { ice = it }, "turn:host:port|user|password", Modifier.fillMaxWidth(), lines = 2)
    Pill("Save server", Modifier.fillMaxWidth()) {
        engine.update {
            it.copy(
                signalHost = host, signalPort = port.toIntOrNull()?.takeIf { p -> p in 1..65535 } ?: 443, signalPath = path.ifBlank { "/" },
                signalKey = key.ifBlank { "peerjs" }, signalSecure = secure, iceServers = ice,
            )
        }
        close()
    }
}

/** A text setting with a Save button that appears once it is changed. */
@Composable
private fun SavedField(label: String, value: String, placeholder: String, type: KeyboardType = KeyboardType.Text, hint: String? = null, check: suspend (String) -> String? = { null }, save: (String) -> Unit) {
    var text by rememberSaveable(value) { mutableStateOf(value) }
    var problem by remember(value) { mutableStateOf<String?>(null) }
    var checking by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    Column {
        Text(label, Modifier.padding(start = 2.dp, bottom = 14.dp), style = Type.Heading, color = C.text)
        Row(Modifier.imePadding(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Field(text, { text = it; problem = null }, placeholder, Modifier.weight(1f), keyboard = KeyboardOptions(keyboardType = type))
            if (text.trim() != value) Pill(if (checking) "Checking" else "Save", enabled = !checking) {
                scope.launch {
                    checking = true
                    problem = check(text)
                    checking = false
                    if (problem == null) save(text)
                }
            }
        }
        (problem ?: hint)?.let { Text(it, Modifier.padding(top = 8.dp, start = 4.dp, end = 4.dp), style = Type.Small, color = if (problem != null) C.bad else C.muted) }
    }
}

@Composable
private fun Toggle(title: String, hint: String, on: Boolean, icon: ImageVector? = null, change: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().toggleable(on, role = Role.Switch, onValueChange = change).padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) Badge(icon, 22.dp, C.muted)
        Column(Modifier.weight(1f).padding(start = if (icon != null) 16.dp else 2.dp, end = 14.dp)) {
            Text(title, style = Type.Item, color = C.text)
            Text(hint, style = Type.Small, color = C.muted)
        }
        Switch(on, null, colors = SwitchDefaults.colors(checkedTrackColor = Violet, checkedThumbColor = Color.White, uncheckedTrackColor = C.page, uncheckedBorderColor = C.line, uncheckedThumbColor = C.muted))
    }
}
