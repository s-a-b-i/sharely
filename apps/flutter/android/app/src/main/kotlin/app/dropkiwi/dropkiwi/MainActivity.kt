package app.dropkiwi.dropkiwi

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.DocumentsContract
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.IntentCompat
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.util.concurrent.Executors

/**
 * The screen. It shows the engine the application runs (see App), so closing it does not stop the app. It answers
 * what needs a screen: the pickers, the QR scanner, and files or text shared from another app.
 */
class MainActivity : FlutterActivity() {
    private val app get() = application as App
    private var channel: MethodChannel? = null
    private var waiting: MethodChannel.Result? = null
    private var asked: String? = null
    private val worker = Executors.newSingleThreadExecutor()

    override fun getCachedEngineId() = App.ENGINE
    override fun shouldDestroyEngineWithHost() = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) takeShared(intent)
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7100)
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "dropkiwi/screen").apply {
            setMethodCallHandler { call, result ->
                when (call.method) {
                    "pick" -> pick(call.argument<String>("what") ?: "files", result)
                    "scan" -> scan(result)
                    else -> result.notImplemented()
                }
            }
        }
    }

    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        channel?.setMethodCallHandler(null)
        channel = null
        waiting?.success(null)
        waiting = null
        super.cleanUpFlutterEngine(flutterEngine)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        takeShared(intent)
    }

    // ---------- pickers ----------

    private fun pick(what: String, result: MethodChannel.Result) {
        if (waiting != null) return result.error("busy", "A picker is open already", null)
        val i = when (what) {
            "image", "video" -> ActivityResultContracts.PickMultipleVisualMedia().createIntent(
                this,
                PickVisualMediaRequest(if (what == "image") ActivityResultContracts.PickVisualMedia.ImageOnly else ActivityResultContracts.PickVisualMedia.VideoOnly),
            )
            "folder" -> ActivityResultContracts.OpenDocumentTree().createIntent(this, null)
            else -> ActivityResultContracts.OpenMultipleDocuments().createIntent(this, arrayOf(if (what == "audio") "audio/*" else "*/*"))
        }
        waiting = result
        asked = what
        try {
            startActivityForResult(i, PICK)
        } catch (e: Exception) {
            waiting = null
            result.error("none", "No app on this device can pick files", null)
        }
    }

    @Deprecated("The Flutter embedding still delivers results here")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != PICK) return
        val result = waiting ?: return
        val what = asked
        waiting = null
        if (resultCode != RESULT_OK || data == null) return result.success(emptyList<Any>())
        worker.execute {
            val list = runCatching {
                if (what == "folder") folder(data.data ?: return@runCatching emptyList())
                else uris(data).mapNotNull {
                    runCatching { contentResolver.takePersistableUriPermission(it, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                    app.describe(it, keep = true)
                }
            }.getOrDefault(emptyList())
            runOnUiThread { result.success(list) }
        }
    }

    private fun uris(data: Intent): List<Uri> {
        val clip = data.clipData
        if (clip != null) return (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
        return listOfNotNull(data.data)
    }

    /** Every file in a folder the user picked, with its path inside the folder (the folder's own name first). */
    private fun folder(tree: Uri): List<Map<String, Any?>> {
        // Lasts until the transfer is over, even if the app is swiped away meanwhile.
        runCatching { contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
        val out = ArrayList<Map<String, Any?>>()
        val rootId = DocumentsContract.getTreeDocumentId(tree)
        val rootName = contentResolver.query(DocumentsContract.buildDocumentUriUsingTree(tree, rootId), arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)
            ?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "Folder"
        fun walk(id: String, dir: String) {
            val kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, id)
            val cols = arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE)
            contentResolver.query(kids, cols, null, null, null)?.use { c ->
                while (c.moveToNext()) {
                    val doc = c.getString(0)
                    val name = c.getString(1) ?: continue
                    val mime = c.getString(2) ?: ""
                    if (name.startsWith(".")) continue
                    if (mime == DocumentsContract.Document.MIME_TYPE_DIR) walk(doc, "$dir/$name")
                    else if (out.size < 10_000) out.add(mapOf("uri" to DocumentsContract.buildDocumentUriUsingTree(tree, doc).toString(), "name" to name, "size" to c.getLong(3), "mime" to mime, "dir" to dir))
                }
            }
        }
        walk(rootId, rootName)
        return out
    }

    // ---------- the QR scanner ----------

    /** Google's scanner: it needs no camera permission, the camera runs in Google Play services. */
    private fun scan(result: MethodChannel.Result) {
        val options = GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).enableAutoZoom().build()
        GmsBarcodeScanning.getClient(this, options).startScan()
            .addOnSuccessListener { result.success(it.rawValue) }
            .addOnCanceledListener { result.success(null) }
            .addOnFailureListener { result.error("scanner", "The scanner is not ready yet: Google Play services is still getting it. Type the code for now.", null) }
    }

    // ---------- shared from another app ----------

    /** Files, links or text from another app's Share button: kept until the app takes them. */
    private fun takeShared(i: Intent?) {
        val uris = when (i?.action) {
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(i, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(i, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            else -> return
        }
        val text = i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.takeIf { it.isNotBlank() && uris.isEmpty() }
        worker.execute {
            // Opened now: the permission to read them ends with this screen.
            val files = uris.mapNotNull { app.describe(it, keep = true) }
            runOnUiThread {
                if (files.isEmpty() && text == null && uris.isEmpty()) return@runOnUiThread
                app.shared = mapOf("files" to files, "text" to text, "missing" to uris.size - files.size)
                app.tell("shared")
            }
        }
    }

    companion object {
        private const val PICK = 7101
    }
}
