package app.hopdrop.core

/** What the screens draw. The engine builds a new [UiState] whenever something changes. */
enum class Status { Starting, Online, Offline, Error }

data class Me(val code: String = "", val name: String = "", val status: Status = Status.Starting, val error: String? = null, val key: String = "")

data class Device(
    val code: String,
    val name: String,
    val alias: String? = null,
    val platform: String = "",
    val paired: Boolean = false,
    /** They saved this phone too. */
    val pairedBack: Boolean = false,
    val online: Boolean = false,
    val lastSeen: Long = 0,
) {
    val label get() = alias ?: name.ifBlank { "Device" }

    /** Connected for real: saved on both sides and reachable now. */
    val linked get() = paired && pairedBack && online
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
const val DEFAULT_SITE = "https://share-ly.netlify.app"

data class Settings(
    val deviceName: String = "",
    /** Files from saved devices start without asking. Unknown devices always ask. */
    val autoAccept: Boolean = true,
    /** Keep the connection while the app is closed (a quiet notification shows it). */
    val background: Boolean = true,
    val sounds: Boolean = true,
    val discoverable: Boolean = true,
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
    val asking get() = devices.filter { !it.paired && it.online && it.pairedBack }
    val requests get() = transfers.filter { it.state == TState.Requested }
    val moving get() = transfers.any { it.state == TState.Active || it.state == TState.Offered }
}
