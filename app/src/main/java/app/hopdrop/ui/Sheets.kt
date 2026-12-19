package app.hopdrop.ui

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.hopdrop.core.Codes
import app.hopdrop.core.DEFAULT_SITE
import app.hopdrop.core.Device
import app.hopdrop.core.Engine
import app.hopdrop.core.Format
import app.hopdrop.core.UiState
import app.hopdrop.files.Source
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// ---------- Send ----------

/** All saved devices, for when there are several. */
@Composable
fun PickSheet(state: UiState, engine: Engine, choose: (String) -> Unit, close: () -> Unit) = Sheet(close) {
    var options by remember { mutableStateOf<String?>(null) }
    Text("Send to", Modifier.padding(bottom = 14.dp), style = Type.Heading, color = C.text)
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(11.dp)) {
        state.paired.forEachIndexed { i, d ->
                Row(Modifier.popIn(i).fillMaxWidth().raised(C.surface, C.edge, label = "Send to ${d.label}") { choose(d.code) }.padding(start = 20.dp, end = 8.dp, top = 13.dp, bottom = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                    Badge(deviceIcon(d.platform), 25.dp, if (d.linked) C.accent else C.muted)
                    Column(Modifier.weight(1f).padding(start = 16.dp)) {
                        Text(d.label, style = Type.Item, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        DeviceStatus(d)
                    }
                    RoundButton(Icons.More, "Options for ${d.label}", tint = C.muted) { options = d.code }
                }
        }
    }
    state.devices.find { it.code == options }?.let { DeviceOptions(it, engine) { options = null } }
}

@Composable
private fun DeviceStatus(d: Device) {
    val (text, color) = when {
        d.linked -> "Connected" to C.ok
        d.online -> "Waiting for it to accept" to C.warn
        else -> "Not connected" to C.muted
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = Type.Small, color = color)
        if (d.platform.isNotBlank()) Text(d.platform, Modifier.padding(start = 9.dp), style = Type.Small, color = C.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
fun SendSheet(d: Device, engine: Engine, close: () -> Unit) {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    var preparing by remember { mutableStateOf(false) }
    var writing by rememberSaveable { mutableStateOf(false) }
    var options by remember { mutableStateOf(false) }
    var text by rememberSaveable { mutableStateOf("") }

    fun send(load: () -> List<Source>) {
        preparing = true
        scope.launch {
            val list = withContext(Dispatchers.IO) { runCatching(load).getOrDefault(emptyList()) }
            if (list.isEmpty()) Toast.makeText(context, "Nothing there to send", Toast.LENGTH_SHORT).show() else engine.sendFiles(d.code, list)
            close()
        }
    }

    val media = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia()) { if (it.isNotEmpty()) send { Source.from(context, it, keepOpen = true) } }
    val files = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { if (it.isNotEmpty()) send { Source.from(context, it, keepOpen = true) } }
    val folder = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { tree: Uri? ->
        if (tree != null) send {
            // Lasts until the transfer is over, even if the app is swiped away meanwhile.
            runCatching { context.contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            Source.fromFolder(context, tree)
        }
    }

    Sheet(close) {
        Row(Modifier.padding(bottom = 18.dp), verticalAlignment = Alignment.CenterVertically) {
            Badge(deviceIcon(d.platform), 28.dp)
            Column(Modifier.weight(1f).padding(start = 14.dp)) {
                Text(d.label, style = Type.Heading, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (d.online) DeviceStatus(d) else Text("Not connected. Sending starts when it is back.", style = Type.Small, color = C.muted)
            }
            RoundButton(Icons.More, "Options for ${d.label}", tint = C.muted) { options = true }
        }
        when {
            preparing -> Row(Modifier.padding(vertical = 34.dp).align(Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(Modifier.size(22.dp), Violet, strokeWidth = 3.dp)
                Text("Getting the files ready…", Modifier.padding(start = 12.dp), style = Type.Body, color = C.muted)
            }
            writing -> Column(Modifier.imePadding()) {
                Field(text, { text = it }, "Write or paste a link or text", Modifier.fillMaxWidth(), lines = 4)
                Pill("Send", Modifier.fillMaxWidth().padding(top = 14.dp), Icons.Send, enabled = text.isNotBlank()) {
                    engine.sendText(d.code, text)
                    close()
                }
            }
            else -> Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(11.dp)) {
                What(0, "Photos", Icons.Image) { media.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
                What(1, "Videos", Icons.Video) { media.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly)) }
                What(2, "Files", Icons.Files) { files.launch(arrayOf("*/*")) }
                What(3, "Music", Icons.Music) { files.launch(arrayOf("audio/*")) }
                What(4, "A whole folder", Icons.Folder) { folder.launch(null) }
                What(5, "Text or link", Icons.Type) { writing = true }
            }
        }
    }
    if (options) DeviceOptions(d, engine) { options = false }
}

@Composable
private fun What(index: Int, text: String, icon: ImageVector, onClick: () -> Unit) {
    Row(Modifier.popIn(index).fillMaxWidth().raised(C.surface, C.edge, onClick = onClick).padding(horizontal = 22.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Badge(icon)
        Text(text, Modifier.padding(start = 16.dp), style = Type.Item, color = C.text)
    }
}

@Composable
private fun DeviceOptions(d: Device, engine: Engine, close: () -> Unit) {
    var name by remember { mutableStateOf(d.label) }
    var sure by remember { mutableStateOf(false) }
    Sheet(close) {
        Text(d.label, style = Type.Heading, color = C.text)
        val seen = if (d.online) "online now" else if (d.lastSeen > 0) "last seen ${Format.ago(d.lastSeen)}" else "not seen yet"
        Text("${d.platform.ifBlank { "Device" }}, $seen", Modifier.padding(top = 2.dp, bottom = 18.dp), style = Type.Small, color = C.muted)
        Text("Its name on this phone", Modifier.padding(start = 6.dp, bottom = 8.dp), style = Type.Small, color = C.muted)
        Field(name, { name = it.take(60) }, d.name, Modifier.fillMaxWidth())
        Pill("Save name", Modifier.fillMaxWidth().padding(top = 14.dp)) {
            engine.renameDevice(d.code, if (name.trim() == d.name) "" else name)
            close()
        }
        LinkText(if (sure) "Tap again to remove it" else "Remove this device", Modifier.align(Alignment.CenterHorizontally).padding(top = 8.dp), C.bad) {
            if (sure) {
                engine.removeDevice(d.code)
                close()
            } else sure = true
        }
    }
}

// ---------- Connect ----------

/** Adds the device from a typed code or a scanned QR code. Returns what is wrong with it, or null. */
fun join(input: String, state: UiState, engine: Engine): String? {
    val code = Codes.normalize(input)
    return when (code) {
        null -> "That is not a DropKiwi code. A code has 8 letters and numbers, like K7QM-2XPA."
        state.me.code -> "That is this phone's own code. Use the one on the other device."
        else -> {
            // A scanned code can also tell this phone where the website is, for its own QR code and nearby devices.
            Codes.siteOf(input)?.let { site -> if (state.settings.site == DEFAULT_SITE) engine.update { it.copy(site = site) } }
            engine.addDevice(code, Codes.keyOf(input))
            null
        }
    }
}

@Composable
fun ConnectSheet(state: UiState, engine: Engine, start: String?, close: () -> Unit) {
    var typed by rememberSaveable { mutableStateOf("") }
    var problem by remember(start) { mutableStateOf(start) }
    fun add() {
        problem = join(typed, state, engine)
        if (problem == null) close()
    }
    Sheet(close) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding(), horizontalAlignment = Alignment.CenterHorizontally) {
            Text("Connect a device", style = Type.Heading, color = C.text)
            Text(
                "Point the iPhone camera at this, or scan it from DropKiwi on the other device.",
                Modifier.padding(top = 4.dp, bottom = 18.dp, start = 12.dp, end = 12.dp), style = Type.Small, color = C.muted, textAlign = TextAlign.Center,
            )
            Image(rememberQr(state), "QR code of this phone", Modifier.raised(Color.White, if (C.dark) Color(0xFF9A9AA4) else C.edge, 36.dp, 7.dp).padding(22.dp).size(208.dp), filterQuality = FilterQuality.None)
            Text(Codes.format(state.me.code), Modifier.padding(top = 14.dp, bottom = 20.dp), style = Type.Code.copy(fontSize = Type.Title.fontSize * 0.9f, lineHeight = Type.Title.lineHeight), color = C.text)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                Field(
                    typed, { typed = it.uppercase().take(120); problem = null }, "Or type its code here", Modifier.weight(1f),
                    keyboard = KeyboardOptions(KeyboardCapitalization.Characters, autoCorrectEnabled = false, keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Done),
                    actions = KeyboardActions(onDone = { add() }),
                )
                Pill("Add", enabled = typed.isNotBlank()) { add() }
            }
            problem?.let { Text(it, Modifier.padding(top = 10.dp), style = Type.Small, color = C.bad, textAlign = TextAlign.Center) }
        }
    }
}

@Composable
fun rememberQr(state: UiState): ImageBitmap {
    val text = Codes.qr(state.settings.site, state.me.code, state.me.key)
    return remember(text) {
        val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, mapOf(EncodeHintType.MARGIN to 0))
        val px = IntArray(m.width * m.height) { if (m[it % m.width, it / m.width]) 0xFF17142B.toInt() else 0xFFFFFFFF.toInt() }
        Bitmap.createBitmap(px, m.width, m.height, Bitmap.Config.ARGB_8888).asImageBitmap()
    }
}

fun scan(context: Context, found: (String) -> Unit, failed: (String) -> Unit) {
    val options = GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).enableAutoZoom().build()
    GmsBarcodeScanning.getClient(context, options).startScan()
        .addOnSuccessListener { it.rawValue?.let(found) }
        .addOnFailureListener { failed("The scanner is not ready yet: Google Play services is still getting it. Type the code for now.") }
}
