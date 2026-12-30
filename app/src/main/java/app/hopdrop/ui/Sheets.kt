package app.hopdrop.ui

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.hopdrop.core.Codes
import app.hopdrop.core.DEFAULT_SITE
import app.hopdrop.core.isOldSite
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

/** The saved devices as pills to switch on and off; the chosen ones fill with colour and get a check. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Who(state: UiState, codes: List<String>, toggle: (String) -> Unit) {
    FlowRow(Modifier.padding(bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(9.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        state.paired.forEach { d ->
            val on = d.code in codes
            val face by animateColorAsState(if (on) Violet else C.surface, tween(200), label = "face")
            val edge by animateColorAsState(if (on) VioletEdge else C.edge, tween(200), label = "edge")
            val pop by animateFloatAsState(if (on) 1f else 0f, spring(0.5f, 520f), label = "pop")
            Row(
                Modifier.semantics { selected = on }.raised(face, edge, 26.dp, 4.dp, role = Role.Checkbox) { toggle(d.code) }.padding(start = 7.dp, end = 15.dp, top = 6.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp),
            ) {
                Box(Modifier.size(32.dp).background(if (on) Color.White else C.page, CircleShape), contentAlignment = Alignment.Center) {
                    if (pop > 0.5f) Icon(
                        Icons.Check, null,
                        Modifier.graphicsLayer {
                            scaleX = pop
                            scaleY = pop
                            rotationZ = (pop - 1) * 60
                        }.size(17.dp),
                        Violet,
                    ) else Icon(deviceIcon(d.platform), null, Modifier.size(17.dp), if (d.linked) C.accent else C.muted)
                }
                Text(d.label, Modifier.widthIn(max = 190.dp), style = Type.Item, color = if (on) Color.White else C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (!d.linked) Text(d.short, style = Type.Small, color = if (on) Color.White.copy(alpha = 0.75f) else C.muted)
            }
        }
    }
    val chosen = state.paired.filter { it.code in codes }
    when {
        chosen.isEmpty() -> Text("Tap one or more devices.", Modifier.padding(top = 4.dp, start = 4.dp, bottom = 8.dp), style = Type.Body, color = C.muted)
        chosen.any { !it.linked } -> Text("Offline devices get it as soon as they are back.", Modifier.padding(start = 4.dp), style = Type.Small, color = C.muted)
    }
}

@Composable
/** [held]: something from another app is waiting already, so only who is asked. [close] gets whether anything was sent. */
fun SendSheet(state: UiState, codes: List<String>, engine: Engine, toggle: (String) -> Unit, held: (() -> Unit)?, close: (Boolean) -> Unit) {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    var preparing by remember { mutableStateOf(false) }
    var writing by rememberSaveable { mutableStateOf(false) }
    var options by remember { mutableStateOf(false) }
    var text by rememberSaveable { mutableStateOf("") }

    fun send(load: () -> List<Source>) {
        val to = codes
        preparing = true
        scope.launch {
            val list = withContext(Dispatchers.IO) { runCatching(load).getOrDefault(emptyList()) }
            if (list.isEmpty()) Toast.makeText(context, "Nothing there to send", Toast.LENGTH_SHORT).show() else engine.sendFiles(to, list)
            close(true)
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

    val one = state.paired.singleOrNull { it.code in codes && codes.size == 1 }
    Sheet({ close(false) }) {
        Row(Modifier.padding(bottom = 12.dp, start = 4.dp).heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Send to", Modifier.weight(1f), style = Type.Heading, color = C.text)
            if (one != null) RoundButton(Icons.Edit, "Rename ${one.label}", tint = C.muted) { options = true }
        }
        if (!preparing) Who(state, codes, toggle)
        when {
            preparing -> Row(Modifier.padding(vertical = 34.dp).align(Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(Modifier.size(22.dp), Violet, strokeWidth = 3.dp)
                Text("Getting the files ready…", Modifier.padding(start = 12.dp), style = Type.Body, color = C.muted)
            }
            writing -> Column(Modifier.imePadding()) {
                Field(text, { text = it }, "Write or paste a link or text", Modifier.fillMaxWidth(), lines = 4)
                Pill("Send", Modifier.fillMaxWidth().padding(top = 14.dp), Icons.Send, enabled = text.isNotBlank()) {
                    engine.sendText(codes, text)
                    close(true)
                }
            }
            codes.isEmpty() -> Unit
            held != null -> Pill(if (codes.size > 1) "Send to ${codes.size} devices" else "Send", Modifier.fillMaxWidth().padding(top = 12.dp), Icons.Send, onClick = held)
            else -> Column(Modifier.padding(top = 10.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(11.dp)) {
                What(0, "Photos", Icons.Image) { media.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
                What(1, "Videos", Icons.Video) { media.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly)) }
                What(2, "Files", Icons.Files) { files.launch(arrayOf("*/*")) }
                What(3, "Music", Icons.Music) { files.launch(arrayOf("audio/*")) }
                What(4, "A whole folder", Icons.Folder) { folder.launch(null) }
                What(5, "Text or link", Icons.Type) { writing = true }
            }
        }
    }
    if (options && one != null) DeviceName(one, engine) { options = false }
}

@Composable
private fun What(index: Int, text: String, icon: ImageVector, onClick: () -> Unit) {
    Row(Modifier.popIn(index).fillMaxWidth().raised(C.surface, C.edge, onClick = onClick).padding(horizontal = 22.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Badge(icon)
        Text(text, Modifier.padding(start = 16.dp), style = Type.Item, color = C.text)
    }
}

/** Gives a device another name on this phone. */
@Composable
fun DeviceName(d: Device, engine: Engine, close: () -> Unit) {
    var name by remember { mutableStateOf(d.label) }
    Sheet(close) {
        Text("Name of this device", style = Type.Heading, color = C.text)
        Text("Only this phone shows it.", Modifier.padding(top = 2.dp, bottom = 16.dp), style = Type.Small, color = C.muted)
        Field(name, { name = it.take(60) }, d.name, Modifier.fillMaxWidth())
        Pill("Save name", Modifier.fillMaxWidth().padding(top = 14.dp)) {
            engine.renameDevice(d.code, if (name.trim() == d.name) "" else name)
            close()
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
            Codes.siteOf(input)?.let { site -> if (state.settings.site == DEFAULT_SITE && !isOldSite(site)) engine.update { it.copy(site = site) } }
            engine.addDevice(code)
            null
        }
    }
}

@Composable
fun ConnectSheet(state: UiState, engine: Engine, start: String?, close: () -> Unit) {
    val context = LocalContext.current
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
                "Point the iPhone camera at this, or scan it from DropKiwi on the other device. You then accept it here.",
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
            Pill("Scan its QR code", Modifier.fillMaxWidth().padding(top = 12.dp), Icons.ScanQr, Look.Soft) {
                scan(context, found = {
                    problem = join(it, state, engine)
                    if (problem == null) close()
                }, failed = { problem = it })
            }
            problem?.let { Text(it, Modifier.padding(top = 10.dp), style = Type.Small, color = C.bad, textAlign = TextAlign.Center) }
        }
    }
}

@Composable
fun rememberQr(state: UiState): ImageBitmap {
    val text = Codes.qr(state.settings.site, state.me.code)
    return remember(text) {
        val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, mapOf(EncodeHintType.MARGIN to 0))
        val px = IntArray(m.width * m.height) { if (m[it % m.width, it / m.width]) 0xFF17142B.toInt() else 0xFFFFFFFF.toInt() }
        Bitmap.createBitmap(px, m.width, m.height, Bitmap.Config.ARGB_8888).asImageBitmap()
    }
}

/** Opens Google's scanner. Whatever goes wrong in it is said in words; it must not take the app down. */
fun scan(context: Context, found: (String) -> Unit, failed: (String) -> Unit, tries: Int = 4) {
    runCatching {
        val options = GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).enableAutoZoom().build()
        GmsBarcodeScanning.getClient(context, options).startScan()
            .addOnSuccessListener { it.rawValue?.let(found) }
            .addOnFailureListener {
                // The first time on a phone, Google Play services still has to get the scanner: a few seconds.
                if (tries == 4) Toast.makeText(context, "Getting the scanner ready…", Toast.LENGTH_LONG).show()
                if (tries > 1) Handler(Looper.getMainLooper()).postDelayed({ scan(context, found, failed, tries - 1) }, 2500)
                else failed("The scanner is not ready yet: Google Play services is still getting it. Type the code for now.")
            }
    }.onFailure { failed("The scanner does not work on this phone. Type the code instead.") }
}
