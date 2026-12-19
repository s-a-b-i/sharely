package app.hopdrop.core

import java.security.SecureRandom
import java.text.DateFormat
import java.text.Normalizer
import java.util.Date
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

object Format {
    private val units = listOf("B", "KB", "MB", "GB", "TB")

    fun bytes(n: Long): String {
        var v = max(0L, n).toDouble()
        var i = 0
        while (v >= 1024 && i < units.lastIndex) {
            v /= 1024
            i++
        }
        val s = when {
            i == 0 -> v.toLong().toString()
            v < 10 -> String.format(Locale.US, "%.2f", v)
            v < 100 -> String.format(Locale.US, "%.1f", v)
            else -> v.roundToInt().toString()
        }
        return "$s ${units[i]}"
    }

    fun eta(remaining: Long, perSecond: Double): String {
        if (perSecond <= 0 || remaining <= 0) return ""
        val s = ceil(remaining / perSecond).toLong()
        return when {
            s < 60 -> "${s}s left"
            s < 3600 -> "${s / 60}m ${s % 60}s left"
            else -> "${s / 3600}h ${s % 3600 / 60}m left"
        }
    }

    fun ago(at: Long, now: Long = System.currentTimeMillis()): String {
        val s = max(0L, (now - at) / 1000)
        return when {
            s < 45 -> "just now"
            s < 3600 -> "${max(1, s / 60)} min ago"
            s < 86400 -> "${s / 3600} h ago"
            else -> DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(at))
        }
    }

    private val reserved = Regex("^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\\..*)?$", RegexOption.IGNORE_CASE)

    /** One safe path segment on every system. Same rules as the website's src/core/format.ts. */
    fun safeSegment(name: String, fallback: String = "file"): String {
        var s = Normalizer.normalize(name, Normalizer.Form.NFC)
            .replace(Regex("[\\u0000-\\u001f\\u007f<>:\"/\\\\|?*~]"), "_")
            .trim { it.isWhitespace() || it == '.' }
        if (s.isEmpty()) s = fallback
        if (reserved.matches(s)) s = "_$s"
        if (s.length > 120) {
            val dot = s.lastIndexOf('.')
            val ext = if (dot > 0 && s.length - dot <= 12) s.substring(dot) else ""
            s = s.take(120 - ext.length) + ext
        }
        return s
    }

    /** "a/b/../c" becomes [a, b, c]: nothing can point outside the download folder. */
    fun safePath(path: String): List<String> =
        path.split('/', '\\').filter { it.isNotEmpty() && it != "." && it != ".." }.map { safeSegment(it, "folder") }

    fun isUrl(text: String) = Regex("^https?://\\S+$", RegexOption.IGNORE_CASE).matches(text.trim())

    private val random = SecureRandom()
    fun uid(): String = ByteArray(9).also { random.nextBytes(it) }.joinToString("") { "%02x".format(it) }
}
