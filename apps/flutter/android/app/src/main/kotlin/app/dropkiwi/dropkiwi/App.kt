package app.dropkiwi.dropkiwi

import android.Manifest
import android.app.Application
import android.app.DownloadManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.UiModeManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.media.MediaScannerConnection
import android.media.ThumbnailUtils
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.StatFs
import android.os.storage.StorageManager
import android.os.ParcelFileDescriptor
import android.os.PowerManager
import android.provider.OpenableColumns
import android.util.Size
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import io.flutter.FlutterInjector
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.embedding.engine.FlutterEngineCache
import io.flutter.embedding.engine.dart.DartExecutor
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.util.concurrent.Executors

/**
 * Runs the Flutter app in its own engine, owned by the application instead of the screen, so that DropKiwi keeps
 * receiving while the app is closed (the same as HopService in the Kotlin app, apps/android). Everything that needs no
 * screen is answered here: files from content URIs, thumbnails, the service and the notifications.
 */
class App : Application() {
    lateinit var engine: FlutterEngine
    lateinit var channel: MethodChannel
    private val worker = Executors.newFixedThreadPool(2)
    private val main = Handler(Looper.getMainLooper())

    /** A file being sent. [keep]: it stays open until it is released, as the permission to open it again may be gone. */
    private class Held(val fd: ParcelFileDescriptor, val keep: Boolean, val temp: File? = null) {
        val stream = FileInputStream(fd.fileDescriptor)

        /** Reads going on now: the same file can go to several devices at once. */
        var users = 0
        var gone = false
    }

    /** Open files, read in blocks while they are sent. */
    private val open = HashMap<String, Held>()

    /** The local link's native half: sealing, multicast lock, hotspots. */
    lateinit var local: Local

    /** What another app shared, until the Dart side takes it. */
    var shared: Map<String, Any?>? = null

    override fun onCreate() {
        super.onCreate()
        Notes.channels(this)
        engine = FlutterEngine(this)
        channel = MethodChannel(engine.dartExecutor.binaryMessenger, "dropkiwi/native")
        local = Local(this, engine.dartExecutor.binaryMessenger)
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "kind" -> result.success(kind())
                "model" -> result.success(model())
                "volumes" -> worker.execute { val v = runCatching { volumes() }.getOrDefault(emptyList()); main.post { result.success(v) } }
                "allFiles" -> result.success(allFiles())
                "filesAccess" -> result.success(filesAccess())
                "anywhere" -> result.success(Build.VERSION.SDK_INT < 30 || Environment.isExternalStorageManager())
                "notificationsOn" -> result.success(NotificationManagerCompat.from(this).areNotificationsEnabled())
                "buzz" -> {
                    buzz()
                    result.success(null)
                }
                "canOpen" -> result.success(canOpen(call.argument<String>("mime") ?: "*/*"))
                "downloadsDir" -> result.success(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)?.absolutePath)
                "scanFile" -> {
                    call.argument<String>("path")?.let { MediaScannerConnection.scanFile(this, arrayOf(it), null, null) }
                    result.success(null)
                }
                "read" -> {
                    val uri = call.argument<String>("uri")!!
                    val offset = (call.argument<Number>("offset") ?: 0).toLong()
                    val length = (call.argument<Number>("length") ?: 0).toInt()
                    off(result) { read(uri, offset, length) }
                }
                "release" -> {
                    (call.argument<List<String>>("uris") ?: emptyList()).forEach(::release)
                    result.success(null)
                }
                "thumb" -> {
                    val path = call.argument<String>("path")!!
                    off(result) { thumb(path) }
                }
                "takeShared" -> {
                    result.success(shared)
                    shared = null
                }
                "service" -> {
                    if (call.argument<Boolean>("on") == true) HopService.start(this) else HopService.stop(this)
                    result.success(null)
                }
                "ongoing" -> {
                    Notes.summary = Notes.Summary(call.argument("title") ?: "", call.argument("text") ?: "", call.argument("percent"), call.argument("moving") ?: false)
                    HopService.current?.update()
                    result.success(null)
                }
                "notify" -> {
                    Notes.event(this, call.argument("key")!!, call.argument("title")!!, call.argument("text"), call.argument("yes"), call.argument("no"), call.argument("open"))
                    result.success(null)
                }
                "clearNotes" -> {
                    Notes.clear(this)
                    result.success(null)
                }
                "openDownloads" -> result.success(launch(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)))
                else -> result.notImplemented()
            }
        }
        worker.execute { cacheDir.listFiles { f -> f.name.startsWith(TEMP) }?.forEach { it.delete() } }
        watchNetwork()
        // Start the app now: it may be running for the service alone, with no screen yet.
        engine.dartExecutor.executeDartEntrypoint(DartExecutor.DartEntrypoint(FlutterInjector.instance().flutterLoader().findAppBundlePath(), "main"))
        FlutterEngineCache.getInstance().put(ENGINE, engine)
    }

    /** Connections do not survive a move to another network, but look open for minutes: tell the Dart side at once. */
    private fun watchNetwork() {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        var last: Network? = cm.activeNetwork
        runCatching {
            cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    if (network == last) return
                    last = network
                    tell("network")
                }

                override fun onLost(network: Network) {
                    if (network == last) last = null
                }
            })
        }
    }

    private fun <T> off(result: MethodChannel.Result, work: () -> T) {
        worker.execute {
            val out = runCatching(work)
            main.post { out.fold({ result.success(it) }, { result.error("io", it.message ?: "Could not read it", null) }) }
        }
    }

    private fun launch(i: Intent): Boolean = runCatching { startActivity(i) }.isSuccess

    /** "Haier MatrixTV CE", not "Haier Haier MatrixTV CE": the maker is added only when the model leaves it out. */
    private fun model(): String {
        val maker = Build.MANUFACTURER.replaceFirstChar { it.uppercase() }
        val model = Build.MODEL.trim()
        return if (model.startsWith(maker, ignoreCase = true)) model else "$maker $model"
    }

    /**
     * The storage this device has: its own, and any memory card or USB drive that is in. [path] is the folder DropKiwi
     * can write to there: the whole card only with "All files access" (which the Play version does not have); otherwise
     * a card lets an app write to its own folder on it, which Android removes with the app.
     */
    private fun volumes(): List<Map<String, Any?>> {
        val sm = getSystemService(StorageManager::class.java) ?: return emptyList()
        val own = getExternalFilesDirs(null).filterNotNull()
        return sm.storageVolumes.filter { it.state == Environment.MEDIA_MOUNTED }.mapNotNull { v ->
            val root = if (Build.VERSION.SDK_INT >= 30) v.directory else runCatching {
                File(v.javaClass.getMethod("getPath").invoke(v) as String)
            }.getOrNull()
            root ?: return@mapNotNull null
            val path = if (v.isRemovable && (Build.VERSION.SDK_INT < 30 || !Environment.isExternalStorageManager())) own.firstOrNull { it.absolutePath.startsWith(root.absolutePath) } ?: return@mapNotNull null else root
            val st = runCatching { StatFs(path.absolutePath) }.getOrNull()
            mapOf(
                "path" to path.absolutePath,
                "label" to (v.getDescription(this) ?: if (v.isRemovable) "Memory card" else "This device"),
                "removable" to v.isRemovable,
                "primary" to v.isPrimary,
                "free" to (st?.availableBytes ?: 0L),
                "total" to (st?.totalBytes ?: 0L),
            )
        }
    }

    /**
     * What DropKiwi's own file browser can show. Android 11 and later: photos, videos and music (and always its own
     * files); older Android: all storage, with the storage permission.
     */
    fun filesAccess(): Boolean {
        fun has(p: String) = checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
        return when {
            Build.VERSION.SDK_INT >= 30 && Environment.isExternalStorageManager() -> true
            Build.VERSION.SDK_INT >= 34 -> has(Manifest.permission.READ_MEDIA_IMAGES) || has(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) || has(Manifest.permission.READ_MEDIA_AUDIO)
            Build.VERSION.SDK_INT >= 33 -> has(Manifest.permission.READ_MEDIA_IMAGES) || has(Manifest.permission.READ_MEDIA_AUDIO)
            Build.VERSION.SDK_INT >= 30 -> has(Manifest.permission.READ_EXTERNAL_STORAGE)
            else -> has(Manifest.permission.WRITE_EXTERNAL_STORAGE)
        }
    }

    /** Whether DropKiwi may read and write files anywhere in storage. */
    fun allFiles(): Boolean = if (Build.VERSION.SDK_INT >= 30) Environment.isExternalStorageManager()
    else checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED

    /**
     * Whether an app here really opens this kind of file. Android TV answers many of them with placeholder screens
     * that only say it is not supported; those do not count.
     */
    private fun canOpen(mime: String): Boolean {
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse("content://app.dropkiwi.dropkiwi/x"), mime)
        val r = packageManager.resolveActivity(i, 0) ?: return false
        return r.activityInfo?.packageName?.contains("frameworkpackagestubs") != true
    }

    private fun kind(): String {
        val ui = getSystemService(UiModeManager::class.java).currentModeType
        return when {
            packageManager.hasSystemFeature(PackageManager.FEATURE_WATCH) || ui == Configuration.UI_MODE_TYPE_WATCH -> "watch"
            packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK) || ui == Configuration.UI_MODE_TYPE_TELEVISION -> "tv"
            else -> "phone"
        }
    }

    @Synchronized
    private fun take(uri: String): Held {
        val h = open.getOrPut(uri) { Held(contentResolver.openFileDescriptor(Uri.parse(uri), "r") ?: error("It is no longer there"), false) }
        h.users++
        return h
    }

    /** One read is over. [done]: it was the file's last block. */
    @Synchronized
    private fun give(uri: String, h: Held, done: Boolean) {
        h.users--
        // Let it go after the last block, or a folder of thousands of files runs out of file handles. Another device
        // may be reading the same file right now; a later read (a resume) opens it again.
        if (h.users == 0 && (h.gone || (done && !h.keep))) drop(uri, h)
    }

    private fun drop(uri: String, h: Held) {
        if (open[uri] === h) open.remove(uri)
        runCatching { h.stream.close() }
        runCatching { h.fd.close() }
        h.temp?.delete()
    }

    /** Nobody needs this file any more. */
    @Synchronized
    private fun release(uri: String) {
        val h = open[uri] ?: return
        h.gone = true
        if (h.users == 0) drop(uri, h)
    }

    private fun read(uri: String, offset: Long, length: Int): ByteArray {
        val h = take(uri)
        var done = true
        try {
            val buf = ByteBuffer.allocate(length)
            var at = offset
            while (buf.hasRemaining()) {
                val n = h.stream.channel.read(buf, at)
                if (n <= 0) break
                at += n
            }
            val size = h.fd.statSize
            done = buf.hasRemaining() || (size >= 0 && at >= size)
            return if (buf.hasRemaining()) buf.array().copyOf(buf.position()) else buf.array()
        } finally {
            give(uri, h, done)
        }
    }

    /** A small picture of a received photo or video, as PNG. */
    private fun thumb(path: String): ByteArray? {
        val f = File(path)
        if (!f.exists() || Build.VERSION.SDK_INT < 29) return null
        val size = Size(160, 160)
        val name = f.name.lowercase()
        val bmp = runCatching {
            if (Regex("\\.(mp4|mkv|webm|mov|3gp|avi|m4v)$").containsMatchIn(name)) ThumbnailUtils.createVideoThumbnail(f, size, null)
            else ThumbnailUtils.createImageThumbnail(f, size, null)
        }.getOrNull() ?: return null
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.PNG, 90, out)
        return out.toByteArray()
    }

    /** Name, size and type of a content URI. */
    fun describe(uri: Uri, dir: String = "", keep: Boolean = false): Map<String, Any?>? = runCatching {
        // Another app could hand over a path into this app's own private files; never send those.
        if (uri.scheme == "file" && File(uri.path.orEmpty()).canonicalPath.startsWith(dataDir.canonicalPath)) return null
        var name: String? = null
        var size = -1L
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                name = c.getString(0)
                if (!c.isNull(1)) size = c.getLong(1)
            }
        }
        val mime = contentResolver.getType(uri) ?: ""
        val label = name ?: uri.lastPathSegment ?: "file"
        fun entry(at: Uri, bytes: Long) = mapOf("uri" to at.toString(), "name" to label, "size" to bytes, "mime" to mime, "dir" to dir)
        val fd = runCatching { contentResolver.openFileDescriptor(uri, "r") }.getOrNull()
        // The file itself knows its size best: what the other app says about it can be old.
        val real = fd?.statSize ?: -1L
        if (fd != null && real >= 0) {
            if (keep) hold(uri.toString(), fd) else fd.close()
            return entry(uri, real)
        }
        runCatching { fd?.close() }
        // Some cloud apps (Google Drive) only offer a stream, which cannot be read in blocks or continued: copy it first.
        val temp = File.createTempFile(TEMP, null, cacheDir)
        try {
            (contentResolver.openInputStream(uri) ?: error("Cannot open it")).use { i -> temp.outputStream().use { i.copyTo(it, 1 shl 20) } }
            val at = Uri.fromFile(temp)
            hold(at.toString(), ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY), temp)
            entry(at, temp.length())
        } catch (e: Exception) {
            temp.delete()
            throw e
        }
    }.getOrNull()

    @Synchronized
    private fun hold(uri: String, fd: ParcelFileDescriptor, temp: File? = null) {
        // Not without end: each takes a file handle, and Android gives an app a limited number.
        if (temp == null && (open.size >= KEEP_OPEN || uri in open)) {
            open[uri]?.gone = false
            return fd.close()
        }
        open[uri] = Held(fd, true, temp)
    }

    /** Tells the Dart side something happened outside it (a notification button, a share from another app). */
    /** One short buzz, for the "Vibrate" alert setting. */
    private fun buzz() {
        val v = if (android.os.Build.VERSION.SDK_INT >= 31) {
            getSystemService(android.os.VibratorManager::class.java)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(android.os.Vibrator::class.java)
        } ?: return
        if (android.os.Build.VERSION.SDK_INT >= 26) {
            v.vibrate(android.os.VibrationEffect.createWaveform(longArrayOf(0, 60, 80, 90), -1))
        } else {
            @Suppress("DEPRECATION")
            v.vibrate(150)
        }
    }

    fun tell(method: String, args: Any? = null) = main.post { channel.invokeMethod(method, args) }

    companion object {
        const val ENGINE = "main"
        private const val TEMP = "out-"
        private const val KEEP_OPEN = 200
    }
}

/** Keeps DropKiwi connected while it is not on the screen, and shows what is going on. */
class HopService : Service() {
    private var cpu: PowerManager.WakeLock? = null
    private var wifi: WifiManager.WifiLock? = null
    private val main = Handler(Looper.getMainLooper())
    private var shown: Notes.Summary? = null
    private var waiting = false

    /** The lock ends by itself; on a quiet day nothing else would renew it. */
    private val stayAwake = Runnable { update() }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        current = this
        cpu = getSystemService(PowerManager::class.java)?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dropkiwi:transfer")?.apply { setReferenceCounted(false) }
        // Android 14 made the high-performance lock do nothing; its low-latency one keeps Wi-Fi out of power saving while
        // DropKiwi is on screen, which is when a TV or phone sits idle with a device connected.
        @Suppress("DEPRECATION")
        val mode = if (Build.VERSION.SDK_INT >= 34) WifiManager.WIFI_MODE_FULL_LOW_LATENCY else WifiManager.WIFI_MODE_FULL_HIGH_PERF
        wifi = getSystemService(WifiManager::class.java)?.createWifiLock(mode, "dropkiwi:connected")?.apply { setReferenceCounted(false) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val type = if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE else 0
        ServiceCompat.startForeground(this, Notes.ONGOING, Notes.ongoing(this, Notes.summary), type)
        shown = Notes.summary
        update()
        return START_STICKY
    }

    /**
     * Follows the summary the app sends. Wi-Fi stays fully awake as long as DropKiwi is connected: in power-save mode
     * an idle phone or TV holds back packets for seconds at a time, and connections to other devices broke and came
     * back again and again.
     */
    fun update() {
        val s = Notes.summary
        if (wifi?.isHeld == false) wifi?.acquire()
        // While this service runs the phone promises to be reachable. A sleeping processor stops reporting to the
        // connection server, which then drops this phone after a minute. It ends with the service, which the app stops
        // once nothing has happened for a while (Hop.idleFor in app.dart), unless it is to stay reachable all day.
        cpu?.acquire(AWAKE)
        main.removeCallbacks(stayAwake)
        main.postDelayed(stayAwake, AWAKE / 2)
        if (s == shown || waiting) return
        // Android drops notifications that change faster than this.
        waiting = true
        main.postDelayed({
            waiting = false
            shown = Notes.summary
            getSystemService(NotificationManager::class.java)?.notify(Notes.ONGOING, Notes.ongoing(this, Notes.summary))
        }, 900)
    }

    private fun letGo() {
        if (cpu?.isHeld == true) cpu?.release()
        if (wifi?.isHeld == true) wifi?.release()
    }

    override fun onDestroy() {
        if (current == this) current = null
        main.removeCallbacksAndMessages(null)
        letGo()
        super.onDestroy()
    }

    companion object {
        private const val AWAKE = 2 * 60 * 60 * 1000L
        var current: HopService? = null

        fun start(context: Context) {
            // Refused only when the app is no longer on screen, where the running service is enough.
            runCatching { ContextCompat.startForegroundService(context, Intent(context, HopService::class.java)) }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, HopService::class.java))
        }
    }
}

/** Buttons on notifications: handed to the Dart side, which owns the connection. */
class Actions : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext as App
        val id = intent.getStringExtra("id").orEmpty()
        val key = intent.getStringExtra("key").orEmpty()
        if (intent.action == "stop") HopService.stop(app)
        app.tell("action", mapOf("name" to intent.action, "id" to id))
        if (key.isNotEmpty()) context.getSystemService(NotificationManager::class.java)?.cancel(key, Notes.EVENT)
    }
}

object Notes {
    const val ONGOING = 1
    const val EVENT = 2
    private const val QUIET = "status"
    private const val LOUD = "events"

    /** One line and an optional percentage for the ongoing notification. */
    data class Summary(val title: String, val text: String, val percent: Int?, val moving: Boolean)

    var summary = Summary("Connecting…", "Files arrive once this phone is back online", null, false)

    fun channels(c: Context) {
        c.getSystemService(NotificationManager::class.java)?.createNotificationChannels(
            listOf(
                NotificationChannel(QUIET, "Connection", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Shown while DropKiwi can receive in the background"
                    setShowBadge(false)
                },
                NotificationChannel(LOUD, "Files and requests", NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null) },
            ),
        )
    }

    private fun open(c: Context) = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)

    private fun action(c: Context, name: String, id: String = "", key: String = ""): PendingIntent =
        PendingIntent.getBroadcast(
            c, (name + id).hashCode(), Intent(c, Actions::class.java).setAction(name).putExtra("id", id).putExtra("key", key),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    private fun base(c: Context, channel: String) = NotificationCompat.Builder(c, channel)
        .setSmallIcon(R.drawable.icon_note).setColor(c.getColor(R.color.brand)).setContentIntent(open(c))

    fun ongoing(c: Context, s: Summary): Notification = base(c, QUIET)
        .setContentTitle(s.title).setContentText(s.text).setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .apply { if (s.percent != null) setProgress(100, s.percent, false) else addAction(0, "Go offline", action(c, "stop")) }
        .build()

    /** [yes] and [no]: the actions of the two buttons, as "name:id". [view]: a received file to open on a tap. */
    fun event(c: Context, key: String, title: String, text: String?, yes: String?, no: String?, view: String?) {
        val b = base(c, LOUD).setAutoCancel(true).setContentTitle(title)
        if (text != null) b.setContentText(text)
        fun button(label: String, spec: String) {
            val (name, id) = spec.split(":", limit = 2).let { it[0] to it.getOrElse(1) { "" } }
            b.addAction(0, label, action(c, name, id, key))
        }
        yes?.let { button("Accept", it) }
        no?.let { button("Decline", it) }
        if (view != null) viewIntent(c, view, key)?.let { b.setContentIntent(it) }
        c.getSystemService(NotificationManager::class.java)?.notify(key, EVENT, b.build())
    }

    private fun viewIntent(c: Context, path: String, key: String): PendingIntent? {
        val f = File(path)
        if (!f.exists()) return null
        val uri = runCatching { androidx.core.content.FileProvider.getUriForFile(c, "${c.packageName}.notes", f) }.getOrNull() ?: return null
        val type = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(f.extension.lowercase()) ?: "*/*"
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        if (i.resolveActivity(c.packageManager) == null) return null
        return PendingIntent.getActivity(c, key.hashCode(), i, PendingIntent.FLAG_IMMUTABLE)
    }

    fun clear(c: Context) {
        val m = c.getSystemService(NotificationManager::class.java) ?: return
        m.activeNotifications.filter { it.id == EVENT }.forEach { m.cancel(it.tag, it.id) }
    }
}
