package app.dropkiwi.dropkiwi

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Size
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream

/**
 * What the Send drawer shows: the photos, videos and music on the phone, and the apps on it, each with a small
 * picture. And installing an app that came from another phone. Every call here reads; run it off the main thread.
 */
object Media {
    /** Photos and videos ("visual") or music ("audio"), newest first, [limit] from [offset]. */
    fun list(c: Context, kind: String, offset: Int, limit: Int): List<Map<String, Any?>> {
        val audio = kind == "audio"
        val table = if (Build.VERSION.SDK_INT >= 29) MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL) else MediaStore.Files.getContentUri("external")
        val cols = mutableListOf(
            MediaStore.Files.FileColumns._ID,
            MediaStore.Files.FileColumns.DISPLAY_NAME,
            MediaStore.Files.FileColumns.SIZE,
            MediaStore.Files.FileColumns.MIME_TYPE,
            MediaStore.Files.FileColumns.MEDIA_TYPE,
            MediaStore.Files.FileColumns.DATE_MODIFIED,
        )
        if (Build.VERSION.SDK_INT >= 29) cols += MediaStore.Files.FileColumns.DURATION
        if (audio) cols += MediaStore.Audio.AudioColumns.ARTIST
        val types = if (audio) "${MediaStore.Files.FileColumns.MEDIA_TYPE_AUDIO}" else "${MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE},${MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO}"
        val where = "${MediaStore.Files.FileColumns.MEDIA_TYPE} IN ($types) AND ${MediaStore.Files.FileColumns.SIZE} > 0"
        val order = "${MediaStore.Files.FileColumns.DATE_MODIFIED} DESC"
        val out = mutableListOf<Map<String, Any?>>()
        val cursor = if (Build.VERSION.SDK_INT >= 26) {
            val args = android.os.Bundle().apply {
                putString(android.content.ContentResolver.QUERY_ARG_SQL_SELECTION, where)
                putString(android.content.ContentResolver.QUERY_ARG_SQL_SORT_ORDER, order)
                putInt(android.content.ContentResolver.QUERY_ARG_LIMIT, limit)
                putInt(android.content.ContentResolver.QUERY_ARG_OFFSET, offset)
            }
            c.contentResolver.query(table, cols.toTypedArray(), args, null)
        } else {
            c.contentResolver.query(table, cols.toTypedArray(), where, null, "$order LIMIT $limit OFFSET $offset")
        }
        cursor?.use { k ->
            val id = k.getColumnIndexOrThrow(MediaStore.Files.FileColumns._ID)
            val name = k.getColumnIndexOrThrow(MediaStore.Files.FileColumns.DISPLAY_NAME)
            val size = k.getColumnIndexOrThrow(MediaStore.Files.FileColumns.SIZE)
            val mime = k.getColumnIndexOrThrow(MediaStore.Files.FileColumns.MIME_TYPE)
            val type = k.getColumnIndexOrThrow(MediaStore.Files.FileColumns.MEDIA_TYPE)
            val date = k.getColumnIndexOrThrow(MediaStore.Files.FileColumns.DATE_MODIFIED)
            val dur = if (Build.VERSION.SDK_INT >= 29) k.getColumnIndex(MediaStore.Files.FileColumns.DURATION) else -1
            val artist = if (audio) k.getColumnIndex(MediaStore.Audio.AudioColumns.ARTIST) else -1
            while (k.moveToNext()) {
                val t = k.getInt(type)
                val base = when (t) {
                    MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                    MediaStore.Files.FileColumns.MEDIA_TYPE_AUDIO -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
                    else -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                }
                out += mapOf(
                    "uri" to ContentUris.withAppendedId(base, k.getLong(id)).toString(),
                    "name" to (k.getString(name) ?: "file"),
                    "size" to k.getLong(size),
                    "mime" to (k.getString(mime) ?: ""),
                    "video" to (t == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO),
                    "date" to k.getLong(date) * 1000,
                    "duration" to (if (dur >= 0) k.getLong(dur) else 0L),
                    "artist" to (if (artist >= 0) k.getString(artist) else null),
                )
            }
        }
        return out
    }

    /** A small JPEG of a photo or video, or null. */
    fun thumb(c: Context, uri: String, px: Int): ByteArray? {
        val u = Uri.parse(uri)
        val bmp = try {
            if (Build.VERSION.SDK_INT >= 29) {
                c.contentResolver.loadThumbnail(u, Size(px, px), null)
            } else {
                val id = ContentUris.parseId(u)
                if (uri.contains("/video/")) {
                    @Suppress("DEPRECATION")
                    MediaStore.Video.Thumbnails.getThumbnail(c.contentResolver, id, MediaStore.Video.Thumbnails.MINI_KIND, null)
                } else {
                    @Suppress("DEPRECATION")
                    MediaStore.Images.Thumbnails.getThumbnail(c.contentResolver, id, MediaStore.Images.Thumbnails.MINI_KIND, null)
                }
            }
        } catch (_: Exception) {
            null
        } ?: return null
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 82, out)
        bmp.recycle()
        return out.toByteArray()
    }

    /**
     * The apps someone installed that can be opened, by name. Each with every file it is made of: one APK, or a base
     * APK and its parts (an app from the Play Store is often split by screen size, language and processor).
     */
    fun apps(c: Context): List<Map<String, Any?>> {
        val pm = c.packageManager
        val launch = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val names = pm.queryIntentActivities(launch, 0).map { it.activityInfo.packageName }.toSet()
        val out = mutableListOf<Map<String, Any?>>()
        for (pkg in names) {
            if (pkg == c.packageName) continue
            val info = try {
                pm.getApplicationInfo(pkg, 0)
            } catch (_: PackageManager.NameNotFoundException) {
                continue
            }
            // Apps that came with the phone are on every phone like it, and cannot be installed elsewhere.
            if (info.flags and ApplicationInfo.FLAG_SYSTEM != 0 && info.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP == 0) continue
            val parts = listOf(info.sourceDir) + (info.splitSourceDirs?.toList() ?: emptyList())
            val files = parts.map { File(it) }.filter { it.canRead() }
            if (files.isEmpty()) continue
            val version = try {
                pm.getPackageInfo(pkg, 0).versionName
            } catch (_: Exception) {
                null
            }
            out += mapOf(
                "package" to pkg,
                "name" to pm.getApplicationLabel(info).toString(),
                "version" to version,
                "parts" to files.map { it.absolutePath },
                "size" to files.sumOf { it.length() },
            )
        }
        return out.sortedBy { (it["name"] as String).lowercase() }
    }

    /** An app's icon as a PNG, [px] square, or null. */
    fun appIcon(c: Context, pkg: String, px: Int): ByteArray? {
        val d = try {
            c.packageManager.getApplicationIcon(pkg)
        } catch (_: Exception) {
            return null
        }
        val bmp = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
        d.setBounds(0, 0, px, px)
        d.draw(Canvas(bmp))
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
        bmp.recycle()
        return out.toByteArray()
    }

    /** May DropKiwi install apps? Android 8 and later ask the user once, on a settings page. */
    fun canInstall(c: Context) = Build.VERSION.SDK_INT < 26 || c.packageManager.canRequestPackageInstalls()

    /** The settings page where the user allows DropKiwi to install apps. */
    fun installSettings(c: Context): Intent =
        Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${c.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    /**
     * Installs an app from the files it came in: one APK, or a base APK with its parts. Android then shows its own
     * "Install?" screen. Returns null, or what is wrong.
     */
    fun install(c: Context, paths: List<String>): String? {
        val files = paths.map { File(it) }.filter { it.isFile && it.name.endsWith(".apk", ignoreCase = true) }
        if (files.isEmpty()) return "There is no app in these files"
        val installer = c.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setSize(files.sumOf { it.length() })
        val id = try {
            installer.createSession(params)
        } catch (e: Exception) {
            return "The app could not be installed: ${e.message}"
        }
        try {
            installer.openSession(id).use { s ->
                for ((n, f) in files.withIndex()) {
                    FileInputStream(f).use { input ->
                        s.openWrite("part$n.apk", 0, f.length()).use { out ->
                            input.copyTo(out, 1 shl 16)
                            s.fsync(out)
                        }
                    }
                }
                val done = Intent(c, Installed::class.java)
                val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                s.commit(PendingIntent.getBroadcast(c, id, done, flags).intentSender)
            }
        } catch (e: Exception) {
            try {
                installer.abandonSession(id)
            } catch (_: Exception) {
            }
            return "The app could not be installed: ${e.message}"
        }
        return null
    }
}

/** Android's answer to an install: it first asks the user (its own screen), then says how it went. */
class Installed : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val ask = (if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else intent.getParcelableExtra(Intent.EXTRA_INTENT)) ?: return
                c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            PackageInstaller.STATUS_SUCCESS -> (c.applicationContext as? App)?.tell("installed", null)
            PackageInstaller.STATUS_FAILURE_ABORTED -> Unit
            else -> (c.applicationContext as? App)?.tell("installed", intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "The app could not be installed")
        }
    }
}
