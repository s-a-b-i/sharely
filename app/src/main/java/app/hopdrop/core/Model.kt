package app.hopdrop.core

import java.util.Locale
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/** What the screens draw. The engine builds a new [UiState] whenever something changes. */
enum class Status { Starting, Online, Offline, Error }

/** Where a device is. It is only told to devices that are connected on both sides, straight from phone to phone. */
data class Place(val lat: Double, val lon: Double) {
    /** Rounded to about ten metres. */
    fun rounded() = Place(Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4)

    /** How far [b] is, and in which direction in degrees: 0 is north, 90 is east. */
    fun to(b: Place): Way {
        val r = Math.PI / 180
        val p = lat * r
        val q = b.lat * r
        val d = (b.lon - lon) * r
        val h = sin((q - p) / 2).pow(2) + cos(p) * cos(q) * sin(d / 2).pow(2)
        val deg = atan2(sin(d) * cos(q), cos(p) * sin(q) - sin(p) * cos(q) * cos(d)) / r
        return Way(12742 * asin(min(1.0, sqrt(h))), (deg + 360) % 360)
    }
}

data class Way(val km: Double, val deg: Double) {
    /** So close that a position says nothing about the direction. */
    val here get() = km < 0.15
    val text get() = when {
        here -> "Within 150 m"
        km < 0.95 -> "${Math.round(km * 20) * 50} m away"
        km < 10 -> "%.1f km away".format(Locale.ROOT, km)
        else -> "${Math.round(km)} km away"
    }
}

data class Me(val code: String = "", val name: String = "", val status: Status = Status.Starting, val error: String? = null, val place: Place? = null)

/** What is going on with a saved device; the same states as on the website (src/ui/status.ts). */
enum class Link { Connected, Asked, Away, Blocked, Offline }

/** A page in the background counts as "still there" this long; after that it is simply offline. */
private const val AWAY_FOR = 12 * 3600_000L

data class Device(
    val code: String,
    val name: String,
    val alias: String? = null,
    val platform: String = "",
    val paired: Boolean = false,
    /** They saved this phone too. */
    val pairedBack: Boolean = false,
    /** It said no to this phone's request. */
    val declined: Boolean = false,
    val online: Boolean = false,
    val lastSeen: Long = 0,
    /** Where it is, if it shares that. Not kept on disk. */
    val place: Place? = null,
    /** It has accepted at least once. */
    val met: Boolean = false,
    /** When this phone asked it to connect, until it answers. */
    val askedAt: Long = 0,
    /** When its page went to the background. Phones stop such a page after a while; it is not gone, and comes back. */
    val awayAt: Long = 0,
    /** It answers, but no direct connection can be made: the two networks block it. */
    val blocked: Boolean = false,
) {
    val label get() = alias ?: name.ifBlank { "Device" }

    /** Connected for real: saved on both sides and reachable now. */
    val linked get() = paired && pairedBack && online

    val link get() = when {
        online && pairedBack -> Link.Connected
        online -> Link.Asked
        blocked -> Link.Blocked
        awayAt > 0 && System.currentTimeMillis() - awayAt < AWAY_FOR -> Link.Away
        else -> Link.Offline
    }

    /** The same in words, for lists. */
    fun status(me: Me): String {
        val asked = if (askedAt > 0) ", asked ${Format.ago(askedAt)}" else ""
        return when (link) {
            Link.Connected -> place?.let { p -> me.place?.to(p)?.text?.let { "Connected, ${it.replace("Within", "within")}" } } ?: "Connected"
            Link.Asked -> "Waiting for approval$asked"
            Link.Blocked -> "Online, but the two networks block a direct connection"
            Link.Away -> "In the background. It gets files when it is opened again"
            Link.Offline -> if (!met) "Offline, not approved yet$asked" else if (lastSeen > 0) "Offline, seen ${Format.ago(lastSeen)}" else "Offline"
        }
    }

    /** And in a word or two, for the map. */
    val short get() = when (link) { Link.Connected -> "Connected"; Link.Asked -> "Waiting for approval"; Link.Blocked -> "Network blocked"; Link.Away -> "In the background"; Link.Offline -> "Offline" }

    /** Asked to connect, and it has not said yes. Nothing goes to it before that. */
    val asked get() = paired && online && !pairedBack
}

data class Nearby(val code: String, val name: String, val platform: String)

enum class TState(val finished: Boolean = false) {
    Queued, Offered, Requested, Active, Paused, Done(true), Declined(true), Cancelled(true), Failed(true)
}

data class TFile(val name: String, val dir: String, val size: Long, val mime: String, val uri: String? = null)

data class Transfer(
    val id: String,
    val incoming: Boolean,
    val peer: String,
    val peerName: String,
    val files: List<TFile> = emptyList(),
    val text: String? = null,
    val total: Long = 0,
    val done: Long = 0,
    val state: TState = TState.Queued,
    val error: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val speed: Double = 0.0,
    val canRetry: Boolean = false,
) {
    val title: String
        get() {
            if (text != null) return text.trim().lineSequence().firstOrNull()?.take(120).orEmpty().ifBlank { "Text" }
            files.singleOrNull()?.let { return it.name }
            val folder = files.firstOrNull()?.dir?.substringBefore('/').orEmpty()
            return if (folder.isNotEmpty() && files.all { it.dir.substringBefore('/') == folder }) "$folder (${files.size} files)" else "${files.size} files"
        }
    val progress get() = if (total > 0) (done.toDouble() / total).toFloat().coerceIn(0f, 1f) else 0f
}

/** The DropKiwi website. The iPhone camera only opens web links, so this phone's QR code needs it from the start. */
const val DEFAULT_SITE = "https://dropkiwi.vercel.app"

/** Where the website was before. A phone that still remembers it uses the new address. */
fun isOldSite(site: String?) = site?.trim()?.trimEnd('/')?.lowercase() in setOf("https://share-ly.netlify.app", "https://s-h-a-r-e-l-y.netlify.app")

data class Settings(
    val deviceName: String = "",
    /** Files from saved devices start without asking. Unknown devices always ask. */
    val autoAccept: Boolean = true,
    /** Keep the connection while the app is closed (a quiet notification shows it). */
    val background: Boolean = true,
    val sounds: Boolean = true,
    val discoverable: Boolean = true,
    /** Show on the map how far away connected devices are, and tell them where this phone is. */
    val location: Boolean = false,
    /** Address of the DropKiwi website, for QR codes and for finding devices on the same Wi-Fi. */
    val site: String = DEFAULT_SITE,
    val signalHost: String = "",
    val signalPort: Int = 443,
    val signalPath: String = "/",
    val signalSecure: Boolean = true,
    val signalKey: String = "peerjs",
    val iceServers: String = "",
)

data class UiState(
    val me: Me = Me(),
    val devices: List<Device> = emptyList(),
    val nearby: List<Nearby> = emptyList(),
    val transfers: List<Transfer> = emptyList(),
    val settings: Settings = Settings(),
    val ready: Boolean = false,
) {
    val paired get() = devices.filter { it.paired }
    /** Shares its place while this phone does not. */
    val wantsPlace get() = if (settings.location) null else devices.firstOrNull { it.linked && it.place != null }
    val asking get() = devices.filter { !it.paired && it.online && it.pairedBack }
    val requests get() = transfers.filter { it.state == TState.Requested }
    val moving get() = transfers.any { it.state == TState.Active || it.state == TState.Offered }
}
