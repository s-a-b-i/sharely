package app.dropkiwi.dropkiwi

import android.app.UiModeManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors

/** Small native helpers for the Flutter app: device kind, Downloads folder, media scan and the installed-apps list. */
class MainActivity : FlutterActivity() {
    private val worker = Executors.newSingleThreadExecutor()

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "dropkiwi/native").setMethodCallHandler { call, result ->
            when (call.method) {
                "kind" -> result.success(kind())
                "model" -> result.success(listOf(Build.MANUFACTURER.replaceFirstChar { it.uppercase() }, Build.MODEL).distinct().joinToString(" "))
                "downloadsDir" -> result.success(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)?.absolutePath)
                "scanFile" -> {
                    val path = call.argument<String>("path")
                    if (path != null) MediaScannerConnection.scanFile(applicationContext, arrayOf(path), null, null)
                    result.success(null)
                }
                // Reading every app's label and icon is slow: do it off the main thread.
                "apps" -> worker.execute {
                    val list = try { apps() } catch (e: Exception) { null }
                    runOnUiThread { if (list != null) result.success(list) else result.error("apps", "Could not list apps", null) }
                }
                else -> result.notImplemented()
            }
        }
    }

    private fun kind(): String {
        val pm = packageManager
        val ui = (getSystemService(Context.UI_MODE_SERVICE) as UiModeManager).currentModeType
        return when {
            pm.hasSystemFeature(PackageManager.FEATURE_WATCH) || ui == Configuration.UI_MODE_TYPE_WATCH -> "watch"
            pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK) || ui == Configuration.UI_MODE_TYPE_TELEVISION -> "tv"
            else -> "phone"
        }
    }

    /** Launchable, user-installed apps with their APK files (base plus splits for app bundles). */
    private fun apps(): List<Map<String, Any?>> {
        val pm = packageManager
        val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val launchable = pm.queryIntentActivities(launcher, 0).map { it.activityInfo.packageName }.toSet()
        return pm.getInstalledApplications(0)
            .filter { it.flags and ApplicationInfo.FLAG_SYSTEM == 0 && it.packageName in launchable && it.packageName != packageName }
            .mapNotNull { info ->
                val apks = listOfNotNull(info.sourceDir) + (info.splitSourceDirs?.toList() ?: emptyList())
                val files = apks.map { File(it) }.filter { it.canRead() }
                if (files.isEmpty()) return@mapNotNull null
                mapOf(
                    "name" to pm.getApplicationLabel(info).toString(),
                    "package" to info.packageName,
                    "apks" to files.map { it.absolutePath },
                    "size" to files.sumOf { it.length() },
                    "icon" to iconPng(info),
                )
            }
    }

    private fun iconPng(info: ApplicationInfo): ByteArray? = try {
        val d = packageManager.getApplicationIcon(info)
        val size = 96
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        d.setBounds(0, 0, size, size)
        d.draw(c)
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
        out.toByteArray()
    } catch (e: Exception) {
        null
    }
}
