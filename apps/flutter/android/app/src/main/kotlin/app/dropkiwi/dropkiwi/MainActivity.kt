package app.dropkiwi.dropkiwi

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.DocumentsContract
import android.widget.Toast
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
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "dropkiwi/screen").apply {
            setMethodCallHandler { call, result ->
                when (call.method) {
                    "pick" -> pick(call.argument<String>("what") ?: "files", result)
                    "scan" -> scan(result)
                    "askNotifications" -> askNotifications(result)
                    "askAllFiles" -> askAllFiles(result)
                    "askNearby" -> askNearby(result)
                    "askMedia" -> askMedia(result)
                    "askInstall" -> askInstall(result)
                    "media" -> off(result) { Media.list(this@MainActivity, call.argument<String>("kind") ?: "visual", call.argument<Int>("offset") ?: 0, call.argument<Int>("limit") ?: 60) }
                    "thumb" -> off(result) { Media.thumb(this@MainActivity, call.argument<String>("uri")!!, call.argument<Int>("px") ?: 240) }
                    "apps" -> off(result) { Media.apps(this@MainActivity) }
                    "appIcon" -> off(result) { Media.appIcon(this@MainActivity, call.argument<String>("package")!!, call.argument<Int>("px") ?: 96) }
                    "install" -> off(result) { Media.install(this@MainActivity, call.argument<List<String>>("paths") ?: emptyList()) }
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

    /** Reading the phone's lists takes a moment: off the main thread, with the answer back on it. */
    private val readers = Executors.newFixedThreadPool(3)

    private fun off(result: MethodChannel.Result, work: () -> Any?) {
        readers.execute {
            val r = try {
                Result.success(work())
            } catch (e: Exception) {
                Result.failure(e)
            }
            runOnUiThread {
                r.fold({ result.success(it) }, { result.error("failed", it.message, null) })
            }
        }
    }

    // ---------- permissions ----------
    // Asked from the app's own screens, each when it is needed and after saying why, never straight away at launch.

    private var permissionWait: MethodChannel.Result? = null
    private var settingsWait: MethodChannel.Result? = null

    private fun askNotifications(result: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            return result.success(true)
        }
        permissionWait?.success(false)
        permissionWait = result
        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), ASK_NOTES)
    }

    /** What a phone needs to make its own hotspot: Nearby devices on Android 13+, Location before. */
    private fun askNearby(result: MethodChannel.Result) {
        val need = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.NEARBY_WIFI_DEVICES else Manifest.permission.ACCESS_FINE_LOCATION
        if (checkSelfPermission(need) == PackageManager.PERMISSION_GRANTED) return result.success(true)
        permissionWait?.success(false)
        permissionWait = result
        requestPermissions(arrayOf(need), ASK_NEARBY)
    }

    /** Photos, videos and music for the Send drawer. Android 14 lets the user pick only some photos: that counts too. */
    private fun askMedia(result: MethodChannel.Result) {
        val need = when {
            Build.VERSION.SDK_INT >= 34 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_AUDIO, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)
            Build.VERSION.SDK_INT >= 33 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_AUDIO)
            else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
        if (mediaAllowed()) return result.success(true)
        permissionWait?.success(false)
        permissionWait = result
        requestPermissions(need, ASK_MEDIA)
    }

    private fun mediaAllowed(): Boolean {
        fun has(p: String) = checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
        return when {
            Build.VERSION.SDK_INT >= 34 -> has(Manifest.permission.READ_MEDIA_IMAGES) || has(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) || has(Manifest.permission.READ_MEDIA_AUDIO)
            Build.VERSION.SDK_INT >= 33 -> has(Manifest.permission.READ_MEDIA_IMAGES) || has(Manifest.permission.READ_MEDIA_AUDIO)
            else -> has(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
    }

    /** Installing an app that came from another phone: Android's "Install unknown apps" page, once. */
    private fun askInstall(result: MethodChannel.Result) {
        if (Media.canInstall(this)) return result.success(true)
        settingsWait?.success(false)
        settingsCheck = { Media.canInstall(this) }
        settingsWait = result
        startActivity(Media.installSettings(this))
    }

    /** What the settings page that was opened decides, read when the user is back. */
    private var settingsCheck: () -> Boolean = { false }

    /**
     * Access for DropKiwi's own file browser (App.filesAccess): the storage permission before Android 11, the photo,
     * video and music permissions after. No "All files access": Google Play does not allow it for this kind of app.
     */
    private fun askAllFiles(result: MethodChannel.Result) {
        if (app.filesAccess()) return result.success(true)
        if (Build.VERSION.SDK_INT >= 30) return askMedia(result)
        permissionWait?.success(false)
        permissionWait = result
        requestPermissions(arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE), ASK_FILES)
    }

    override fun onResume() {
        super.onResume()
        settingsWait?.let { settingsWait = null; it.success(settingsCheck()) }
    }

    @Deprecated("The Flutter embedding still delivers results here")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != ASK_NOTES && requestCode != ASK_FILES && requestCode != ASK_NEARBY && requestCode != ASK_MEDIA) return
        val ok = if (requestCode == ASK_MEDIA) mediaAllowed() else grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }
        permissionWait?.let { permissionWait = null; it.success(ok) }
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

    /**
     * Google's scanner: it needs no camera permission, the camera runs in Google Play services. The first time on a
     * phone, Play services still has to fetch it, which takes a few seconds: try again before giving up. Whatever goes
     * wrong in it is said in words; it must not take the app down.
     */
    private fun scan(result: MethodChannel.Result, tries: Int = 4) {
        if (isFinishing || isDestroyed) return result.success(null)
        try {
            openScanner(result, tries)
        } catch (e: Exception) {
            result.error("scanner", "The scanner does not work on this device. Type the code instead.", null)
        }
    }

    private fun openScanner(result: MethodChannel.Result, tries: Int) {
        val options = GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).enableAutoZoom().build()
        GmsBarcodeScanning.getClient(this, options).startScan()
            .addOnSuccessListener { result.success(it.rawValue) }
            .addOnCanceledListener { result.success(null) }
            .addOnFailureListener {
                if (tries == 4) Toast.makeText(this, "Getting the scanner ready…", Toast.LENGTH_LONG).show()
                if (tries > 1) window.decorView.postDelayed({ scan(result, tries - 1) }, 2500)
                else result.error("scanner", "The scanner is not ready yet: Google Play services is still getting it. Type the code for now.", null)
            }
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
        private const val ASK_NOTES = 7100
        private const val ASK_FILES = 7102
        private const val ASK_NEARBY = 7103
        private const val ASK_MEDIA = 7104
    }
}
