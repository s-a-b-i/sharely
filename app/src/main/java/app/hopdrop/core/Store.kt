package app.hopdrop.core

import android.content.Context
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject

/** Everything kept between runs: this phone's code, saved devices, history and settings. */
class Store(context: Context) {
    private val p = context.getSharedPreferences("hopdrop", Context.MODE_PRIVATE)

    var code: String
        get() = p.getString("code", null)?.let { Codes.normalize(it) } ?: Codes.new().also { code = it }
        set(v) = p.edit { putString("code", v) }

    /** Proves to the connection server that a reconnect is the same phone, so it never waits for a timeout. */
    val token: String get() = p.getString("token", null) ?: Format.uid().also { t -> p.edit { putString("token", t) } }

    var devices: List<Device>
        get() = array("devices") { o ->
            Device(
                o.getString("code"), o.optString("name").let { if (it == "New device") Names.of(o.getString("code")) else it }, o.text("alias"), o.optString("platform"), paired = true, lastSeen = o.optLong("seen"),
                met = o.optBoolean("met", o.optLong("seen") > 0), askedAt = o.optLong("asked"), awayAt = o.optLong("away"),
            )
        }
        set(v) = p.edit {
            putString("devices", JSONArray(v.map {
                JSONObject().put("code", it.code).put("name", it.name).put("alias", it.alias).put("platform", it.platform).put("seen", it.lastSeen)
                    .put("met", it.met).put("asked", it.askedAt).put("away", it.awayAt)
            }).toString())
        }

    var history: List<Transfer>
        get() = array("history") { o ->
            val files = o.optJSONArray("files") ?: JSONArray()
            val state = TState.valueOf(o.getString("state"))
            Transfer(
                id = o.getString("id"), incoming = o.getBoolean("in"), peer = o.getString("peer"), peerName = o.getString("name"),
                files = List(files.length()) { i ->
                    val f = files.getJSONObject(i)
                    TFile(f.getString("n"), f.optString("d"), f.optLong("s"), f.optString("m"), f.text("u"))
                },
                text = o.text("text"), total = o.optLong("total"), done = o.optLong("done"), createdAt = o.optLong("at"),
                // Anything unfinished from a previous run cannot continue: the files being sent are no longer open.
                state = if (state.finished) state else TState.Failed,
                error = if (state.finished) o.text("error") else "Interrupted (the app was closed)",
            )
        }
        set(v) = p.edit {
            putString("history", JSONArray(v.take(200).map { t ->
                JSONObject().put("id", t.id).put("in", t.incoming).put("peer", t.peer).put("name", t.peerName).put("state", t.state.name)
                    .put("text", t.text?.take(20_000)).put("total", t.total).put("done", t.done).put("at", t.createdAt).put("error", t.error)
                    .put("files", JSONArray(t.files.take(500).map { f ->
                        JSONObject().put("n", f.name).put("d", f.dir).put("s", f.size).put("m", f.mime).put("u", f.uri)
                    }))
            }).toString())
        }

    var settings: Settings
        get() {
            val d = Settings()
            val o = p.getString("settings", null)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return d
            return Settings(
                deviceName = o.optString("deviceName"),
                autoAccept = o.optBoolean("autoAccept", d.autoAccept),
                background = o.optBoolean("background", d.background),
                sounds = o.optBoolean("sounds", d.sounds),
                discoverable = o.optBoolean("discoverable", d.discoverable),
                location = o.optBoolean("location", d.location),
                site = o.optString("site").let { if (it.isBlank() || isOldSite(it)) DEFAULT_SITE else it },
                signalHost = o.optString("signalHost"),
                signalPort = o.optInt("signalPort", d.signalPort),
                signalPath = o.optString("signalPath", d.signalPath),
                signalSecure = o.optBoolean("signalSecure", d.signalSecure),
                signalKey = o.optString("signalKey", d.signalKey),
                iceServers = o.optString("iceServers"),
            )
        }
        set(s) = p.edit {
            putString("settings", JSONObject()
                .put("deviceName", s.deviceName).put("autoAccept", s.autoAccept).put("background", s.background).put("sounds", s.sounds)
                .put("discoverable", s.discoverable).put("location", s.location).put("site", s.site).put("signalHost", s.signalHost).put("signalPort", s.signalPort)
                .put("signalPath", s.signalPath).put("signalSecure", s.signalSecure).put("signalKey", s.signalKey).put("iceServers", s.iceServers)
                .toString())
        }

    private fun <T> array(key: String, read: (JSONObject) -> T): List<T> {
        val a = p.getString(key, null)?.let { runCatching { JSONArray(it) }.getOrNull() } ?: return emptyList()
        return (0 until a.length()).mapNotNull { i -> runCatching { read(a.getJSONObject(i)) }.getOrNull() }
    }

    private fun JSONObject.text(key: String): String? = if (isNull(key)) null else optString(key)
}
