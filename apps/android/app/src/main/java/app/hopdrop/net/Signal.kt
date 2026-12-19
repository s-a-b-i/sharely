package app.hopdrop.net

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.net.URLEncoder
import java.util.Timer
import kotlin.concurrent.timer

/**
 * The PeerJS server connection. It only introduces devices to each other (docs/PROTOCOL.md, section 2); no file
 * data goes through it. Callbacks arrive on OkHttp's threads.
 */
class Signal(
    http: OkHttpClient,
    base: String,
    key: String,
    id: String,
    token: String,
    private val listener: Listener,
) {
    interface Listener {
        fun onOpen(s: Signal)
        fun onMessage(s: Signal, type: String, src: String, payload: JSONObject?)
        fun onClosed(s: Signal, reason: String?)
    }

    @Volatile private var closed = false
    private val beat: Timer
    private val ws: WebSocket

    init {
        val q = { s: String -> URLEncoder.encode(s, "UTF-8") }
        val url = "${base}peerjs?key=${q(key)}&id=${q(id)}&token=${q(token)}&version=1.5.5"
        ws = http.newWebSocket(Request.Builder().url(url).build(), object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) {
                val m = runCatching { JSONObject(text) }.getOrNull() ?: return
                if (m.optString("type") == "OPEN") listener.onOpen(this@Signal)
                else listener.onMessage(this@Signal, m.optString("type"), m.optString("src"), m.optJSONObject("payload"))
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
                done(reason)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = done(reason)
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = done(t.message)
        })
        beat = timer("hopdrop-heartbeat", daemon = true, initialDelay = 5000, period = 5000) { ws.send("""{"type":"HEARTBEAT"}""") }
    }

    private fun done(reason: String?) {
        beat.cancel()
        if (closed) return
        closed = true
        listener.onClosed(this, reason)
    }

    fun send(type: String, dst: String, payload: JSONObject): Boolean =
        ws.send(JSONObject().put("type", type).put("dst", dst).put("payload", payload).toString())

    /** Closes without calling the listener. */
    fun close() {
        closed = true
        beat.cancel()
        ws.close(1000, null)
    }
}
