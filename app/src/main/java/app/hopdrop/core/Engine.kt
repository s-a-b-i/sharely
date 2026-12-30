package app.hopdrop.core

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import app.hopdrop.BuildConfig
import app.hopdrop.files.Sink
import app.hopdrop.files.Source
import app.hopdrop.net.Conn
import app.hopdrop.net.Rtc
import app.hopdrop.net.Signal
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import org.webrtc.PeerConnection
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

sealed interface Event {
    data class Request(val t: Transfer) : Event
    data class Received(val t: Transfer) : Event
    data class Sent(val t: Transfer) : Event
    data class Failed(val t: Transfer) : Event
    data class Asks(val d: Device) : Event
}

/**
 * The transfer engine: the Kotlin counterpart of the website's src/core/engine.ts, speaking the same protocol
 * (docs/PROTOCOL.md in the website's repository). All state lives on one thread ([loop]); disk and network work
 * happens elsewhere and comes back to it.
 */
class Engine(private val context: Context) {
    private companion object {
        const val READ_BLOCK = 4 * 1024 * 1024
        const val WINDOW = 24L * 1024 * 1024
        const val MAX_BUFFERED = 6L * 1024 * 1024
        const val ACK_EVERY = 2L * 1024 * 1024
        const val MAX_TEXT = 1024 * 1024
        const val MAX_FILES = 100_000
        const val PLATFORM = "DropKiwi app on Android"
        val STUN = listOf("stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478", "stun:global.stun.twilio.com:3478")
    }

    private class Link(val conn: Conn, val code: String, val initiator: String) {
        var open = false

        /** The other device answered the call. */
        var answered = false
        var openedAt = 0L
        var sending: String? = null
        var receiving: String? = null
        var site: String? = null
        val room = Channel<Unit>(Channel.CONFLATED)
    }

    private class Incoming {
        var index = 0
        var sink: Sink? = null
        var sinkIndex = -1
        var done = 0L
        var lastAck = 0L
        var failed = false
        val uris = HashMap<Int, String>()

        /** Every disk operation of this transfer, in order. */
        val work = Channel<suspend () -> Unit>(Channel.UNLIMITED)
    }

    private class Outgoing(val sources: List<Source>) {
        var acked = 0L
        var accepted: CompletableDeferred<Pair<Int, Long>?>? = null
        var finished: CompletableDeferred<Unit>? = null
    }

    private val loop = Executors.newSingleThreadExecutor { Thread(it, "hopdrop-engine") }.asCoroutineDispatcher()
    private val scope = CoroutineScope(SupervisorJob() + loop)
    private val http = OkHttpClient.Builder().connectTimeout(10, TimeUnit.SECONDS).pingInterval(20, TimeUnit.SECONDS).build()
    private val store = Store(context)

    private val mutable = MutableStateFlow(UiState())
    val state = mutable.asStateFlow()
    private val eventFlow = MutableSharedFlow<Event>(extraBufferCapacity = 32)
    val events = eventFlow.asSharedFlow()

    private var me = Me()
    private var settings = Settings()
    private val devices = LinkedHashMap<String, Device>()
    private val transfers = LinkedHashMap<String, Transfer>()
    private var nearby = emptyList<Nearby>()
    private var nearbyBusy = false


    private var signal: Signal? = null
    private val conns = HashMap<String, Link>() // by connection id, from the first message until closed
    private val links = HashMap<String, Link>() // by device code, open ones only
    private val dialing = HashMap<String, Pair<Link, Long>>()
    private val lost = HashMap<String, MutableList<JSONObject>>() // candidates that came before their offer
    private val out = HashMap<String, Outgoing>()
    private val incoming = HashMap<String, Incoming>()
    private val samples = HashMap<String, Pair<Long, Long>>()

    private var loading: CompletableDeferred<Unit>? = null
    private var running = false
    private var retry: Job? = null
    private var retryDelay = 1000L
    private var idTaken = 0
    private var emitJob: Job? = null
    private var saveJob: Job? = null
    private var network: Network? = null

    /** Runs a command on the engine's thread, in the order the calls were made. */
    private fun post(work: suspend () -> Unit) {
        scope.launch { work() }
    }

    // ---------- lifecycle ----------

    /** Connects (or does nothing when already connected). */
    fun start() = post {
        val first = loading == null
        val ready = loading ?: CompletableDeferred<Unit>().also { loading = it }
        if (first) {
            load()
            ready.complete(Unit)
        } else ready.await()
        if (running) return@post
        running = true
        retryDelay = 1000
        idTaken = 0
        connect()
    }

    private suspend fun load() {
        settings = store.settings
        val code = store.code
        me = Me(code, deviceName(code))
        store.devices.forEach { devices[it.code] = it }
        store.history.forEach { transfers[it.id] = it }
        emit()
        withContext(Dispatchers.IO) { Sink.cleanUp(context) }
        every(1000) { measureSpeed() }
        every(15000) { dialAll() }
        every(12000) { checkNearby() }
        watchNetwork()
    }

    private fun every(ms: Long, work: suspend () -> Unit) = scope.launch {
        while (isActive) {
            delay(ms)
            if (running) work()
        }
    }

    /** Goes offline cleanly: others see it at once. */
    fun stop() = post {
        if (!running) return@post
        running = false
        for (l in links.values) send(l, JSONObject().put("t", "leave"))
        leaveNearby()
        disconnect()
        nearby = emptyList()
        me = me.copy(status = Status.Offline, error = null)
        emit()
    }

    private fun disconnect() {
        retry?.cancel()
        signal?.close()
        signal = null
        conns.values.toList().forEach { drop(it) }
        dialing.clear()
        lost.clear()
    }

    fun reconnect() = post {
        if (!running) return@post
        retryDelay = 1000
        idTaken = 0
        connect()
    }

    /** Somebody is looking at the app again: do not wait for the next attempt. */
    fun refresh() = post {
        if (!running) return@post
        retryDelay = 1000
        if (me.status == Status.Online) dialAll()
        else if (retry != null) {
            retry?.cancel()
            retry = null
            openSignal()
        }
    }

    private fun deviceName(code: String = me.code) = settings.deviceName.trim().take(60).ifEmpty { Names.of(code) }

    /** Moving between Wi-Fi and mobile data kills every connection: start again on the new network. */
    private fun watchNetwork() {
        val cm = context.getSystemService(ConnectivityManager::class.java)
        network = cm.activeNetwork
        cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(n: Network) = post {
                val changed = n != network
                network = n
                if (running && (changed || me.status == Status.Offline)) {
                    retryDelay = 1000
                    connect()
                }
            }

            override fun onLost(n: Network) = post {
                if (n != network) return@post
                network = null
                if (running) {
                    me = me.copy(status = Status.Offline, error = NO_INTERNET)
                    emit()
                }
            }
        })
    }

    // ---------- signalling ----------

    private fun connect() {
        disconnect()
        openSignal()
    }

    private fun openSignal() {
        signal?.close()
        me = me.copy(status = Status.Starting, error = null)
        emit()
        val s = settings
        val host = s.signalHost.trim()
        val base = if (host.isEmpty()) "wss://0.peerjs.com/" else {
            val path = s.signalPath.trim('/', ' ')
            "${if (s.signalSecure) "wss" else "ws"}://$host:${s.signalPort}/${if (path.isEmpty()) "" else "$path/"}"
        }
        val key = if (host.isEmpty()) "peerjs" else s.signalKey.ifBlank { "peerjs" }
        signal = runCatching { Signal(http, base, key, Codes.peerId(me.code), store.token, onSignal) }.getOrElse {
            me = me.copy(status = Status.Error, error = "The connection server address in Settings is not valid")
            emit()
            null
        }
    }

    private val onSignal = object : Signal.Listener {
        override fun onOpen(s: Signal) = post {
            if (s !== signal) return@post
            retryDelay = 1000
            idTaken = 0
            me = me.copy(status = Status.Online, error = null)
            emit()
            dialAll()
            checkNearby()
        }

        override fun onMessage(s: Signal, type: String, src: String, payload: JSONObject?) = post {
            if (s === signal) onSignalMessage(type, src, payload)
        }

        override fun onClosed(s: Signal, reason: String?) = post {
            if (s !== signal) return@post
            signal = null
            me = me.copy(status = Status.Offline, error = if (network == null) NO_INTERNET else "Cannot reach the connection server. Trying again…")
            emit()
            retryLater()
        }
    }

    private fun retryLater(after: Long = retryDelay) {
        retry?.cancel()
        retryDelay = min(retryDelay * 2, 30_000)
        retry = scope.launch {
            delay(after)
            retry = null
            if (!running) return@launch
            // Connections that are open keep working without the server: only the half-made ones start over.
            conns.values.filter { !it.open }.forEach { drop(it) }
            openSignal()
        }
    }

    private fun onSignalMessage(type: String, src: String, p: JSONObject?) {
        when (type) {
            "ID-TAKEN" -> {
                idTaken++
                signal?.close()
                signal = null
                if (idTaken > 6) me = me.copy(status = Status.Error, error = "This phone's code is in use somewhere else. Make a new code in Settings.")
                emit()
                retryLater(if (idTaken > 6) 10_000 else 3000)
            }
            "INVALID-KEY" -> {
                signal?.close()
                signal = null
                me = me.copy(status = Status.Error, error = "The connection server rejected the key in Settings")
                emit()
            }
            // The device we called is not online.
            "EXPIRE" -> Codes.fromPeerId(src)?.let { code -> dialing[code]?.let { drop(it.first) } }
            "OFFER" -> {
                val code = Codes.fromPeerId(src) ?: return
                val id = p?.optString("connectionId").orEmpty()
                val sdp = p?.optJSONObject("sdp")?.optString("sdp").orEmpty()
                if (id.isEmpty() || sdp.isEmpty() || id in conns || p?.optString("type") != "data") return
                val link = open(code, id, dialled = false) ?: return
                link.conn.answer(sdp)
                lost.remove(id)?.forEach { link.conn.candidate(it) }
            }
            "ANSWER" -> {
                val link = conns[p?.optString("connectionId")] ?: return
                link.answered = true
                if (Codes.fromPeerId(src) == link.code) link.conn.accepted(p?.optJSONObject("sdp")?.optString("sdp").orEmpty())
            }
            "CANDIDATE" -> {
                val id = p?.optString("connectionId").orEmpty()
                val c = p?.optJSONObject("candidate") ?: return
                val link = conns[id]
                if (link != null) {
                    if (Codes.fromPeerId(src) == link.code) link.conn.candidate(c)
                } else if (lost.size < 50) {
                    val list = lost.getOrPut(id) { ArrayList() }
                    if (list.size < 50) list += c
                }
            }
        }
    }

    // ---------- connections ----------

    private fun iceServers(): List<PeerConnection.IceServer> {
        val extra = settings.iceServers.lines().mapNotNull { line ->
            val parts = line.split('|').map { it.trim() }
            if (!Regex("^(stun|turns?):.+", RegexOption.IGNORE_CASE).matches(parts[0])) return@mapNotNull null
            PeerConnection.IceServer.builder(parts[0]).apply {
                if (parts.size > 1) setUsername(parts[1]).setPassword(parts.getOrElse(2) { "" })
            }.createIceServer()
        }
        return STUN.map { PeerConnection.IceServer.builder(it).createIceServer() } + extra
    }

    private fun open(code: String, id: String, dialled: Boolean): Link? {
        val dst = Codes.peerId(code)
        val conn = runCatching {
            Conn(Rtc.factory(context), iceServers(), code, id, { type, payload -> post { signal?.send(type, dst, payload) } }, onConn)
        }.getOrNull() ?: return null
        return Link(conn, code, if (dialled) me.code else code).also { conns[id] = it }
    }

    private fun dialAll() {
        if (!running || me.status != Status.Online) return
        val now = System.currentTimeMillis()
        dialing.values.filter { now - it.second > 20_000 }.forEach {
            if (it.first.answered) blocked(it.first.code)
            drop(it.first)
        }
        devices.values.filter { it.paired }.forEach { dial(it.code) }
        transfers.values.filter { !it.incoming && (it.state == TState.Queued || it.state == TState.Paused) }.forEach { dial(it.peer) }
    }

    /** It answered, but the two found no way to each other. */
    private fun blocked(code: String) {
        val d = devices[code] ?: return
        if (code in links || d.blocked) return
        devices[code] = d.copy(blocked = true)
        emit()
    }

    /** Tries again soon after a connection broke, not only at the next round. */
    private fun redial(code: String) = scope.launch {
        for (ms in longArrayOf(700, 2300, 5000)) {
            delay(ms)
            if (running && devices[code]?.paired == true) dial(code)
        }
    }

    private fun dial(code: String) {
        if (me.status != Status.Online || code == me.code || code in links || code in dialing) return
        val link = open(code, "dc_${Format.uid()}", dialled = true) ?: return
        dialing[code] = link to System.currentTimeMillis()
        link.conn.dial()
    }

    private val onConn = object : Conn.Events {
        override fun onOpen(c: Conn) = post { conns[c.id]?.takeIf { it.conn === c }?.let { opened(it) } }
        override fun onText(c: Conn, text: String) = post {
            val link = conns[c.id] ?: return@post
            if (links[link.code] !== link) return@post
            val m = runCatching { JSONObject(text) }.getOrNull() ?: return@post
            onMessage(link, m)
        }

        override fun onBytes(c: Conn, bytes: ByteArray) = post {
            val link = conns[c.id] ?: return@post
            if (links[link.code] === link) onFrame(link, bytes)
        }

        override fun onRoom(c: Conn) = post { conns[c.id]?.room?.trySend(Unit) }
        override fun onClosed(c: Conn) = post { conns[c.id]?.takeIf { it.conn === c }?.let { drop(it) } }
        override fun onUnstable(c: Conn) = post {
            delay(8000)
            if (c.iceState == PeerConnection.IceConnectionState.DISCONNECTED) conns[c.id]?.takeIf { it.conn === c }?.let { drop(it) }
        }
    }

    private fun opened(link: Link) {
        if (link.open) return
        if (dialing[link.code]?.first === link) dialing.remove(link.code)
        links[link.code]?.let { existing ->
            // Same rules as the website: a second connection from the same side, or one long after the first, means
            // the first is dead. Otherwise both sides dialled at once and the smaller code's connection stays.
            val stale = existing.initiator == link.initiator || System.currentTimeMillis() - existing.openedAt > 10_000
            if (!stale && link.initiator != minOf(link.code, me.code)) return drop(link)
            drop(existing)
        }
        link.open = true
        link.openedAt = System.currentTimeMillis()
        links[link.code] = link
        hello(link)
        devices[link.code]?.let { if (it.blocked) devices[link.code] = it.copy(blocked = false) }
        setOnline(link.code, true)
        pump(link)
    }

    /** Forgets a connection, whatever state it is in. Transfers on it pause and continue when the device is back. */
    private fun drop(link: Link) {
        conns.remove(link.conn.id)
        if (dialing[link.code]?.first === link) dialing.remove(link.code)
        val wasOpen = link.open
        link.open = false
        link.room.trySend(Unit)
        if (wasOpen && links[link.code] === link) {
            links.remove(link.code)
            pauseAll(link.code)
            setOnline(link.code, false)
            if (running) redial(link.code)
        }
        scope.launch(Dispatchers.IO) { link.conn.close() }
    }

    private fun pauseAll(code: String) {
        for (t in transfers.values.toList()) {
            if (t.peer != code || (t.state != TState.Active && t.state != TState.Offered)) continue
            transfers[t.id] = t.copy(state = TState.Paused, speed = 0.0, error = "Connection lost. It continues when the device is back.")
            out[t.id]?.accepted?.complete(null)
        }
        emit()
    }

    private fun setOnline(code: String, online: Boolean) {
        val d = devices[code] ?: return
        if (d.online == online) return
        if (!online && !d.paired) devices.remove(code)
        else devices[code] = d.copy(online = online, lastSeen = System.currentTimeMillis())
        saveSoon()
        emit()
    }

    private fun send(link: Link, m: JSONObject) = link.open && link.conn.send(m.toString())
    private fun msg(type: String, id: String) = JSONObject().put("t", type).put("id", id)

    private fun hello(link: Link) {
        val m = JSONObject().put("t", "hello").put("v", 1).put("name", deviceName()).put("platform", PLATFORM)
            .put("paired", devices[link.code]?.paired == true).put("app", BuildConfig.VERSION_NAME)
        if (settings.site.isNotBlank()) m.put("site", settings.site)
        send(link, m)
    }

    // ---------- messages ----------

    private fun onMessage(link: Link, m: JSONObject) {
        val id = m.optString("id")
        when (m.optString("t")) {
            "hello" -> {
                val old = devices[link.code]
                val d = (old ?: Device(link.code, "")).copy(
                    name = m.optString("name").ifBlank { "Device" }.take(60),
                    platform = m.optString("platform").take(60),
                    pairedBack = m.optBoolean("paired"),
                    online = true,
                    lastSeen = System.currentTimeMillis(),
                    awayAt = 0,
                ).let { if (it.linked) it.copy(met = true, askedAt = 0) else it }
                link.site = m.optString("site")
                devices[link.code] = d
                tellPlace(link)
                if (d.paired) {
                    learnSite(link.site)
                    saveSoon()
                // Nobody is connected without a yes on this phone, however the other device got the code.
                } else if (old?.pairedBack != true && d.pairedBack) eventFlow.tryEmit(Event.Asks(d))
                emit()
            }
            "place" -> {
                val lat = m.optDouble("lat")
                val lon = m.optDouble("lon")
                val at = if (abs(lat) <= 90 && abs(lon) <= 180) Place(lat, lon).rounded() else null
                devices[link.code]?.let { if (it.paired) devices[link.code] = it.copy(place = at) }
                emit()
            }
            "away" -> {
                devices[link.code]?.let { devices[link.code] = it.copy(awayAt = if (m.optBoolean("on")) System.currentTimeMillis() else 0) }
                saveSoon()
            }
            // Closed for real: not in the background, and no need to wait until the connection times out.
            "leave" -> {
                devices[link.code]?.let { devices[link.code] = it.copy(awayAt = 0) }
                drop(link)
            }
            "bye" -> {
                // It said no to the request, or removed this phone: forget it here too, so it is not asked again each time.
                devices[link.code]?.let {
                    if (it.online) devices[link.code] = it.copy(paired = false, pairedBack = false, alias = null, place = null, declined = it.paired && !it.pairedBack)
                    else devices.remove(link.code)
                }
                saveSoon()
                emit()
            }
            "offer" -> onOffer(link, id, m.optJSONArray("files") ?: JSONArray())
            "text" -> onText(link, id, m.optString("text").take(MAX_TEXT))
            "fs" -> onFileStart(link, id, m.optInt("index"), m.optLong("offset"))
            "fe" -> onFileEnd(link, id, m.optInt("index"))
            "accept" -> if (mine(link, id) != null) out[id]?.accepted?.complete(m.optInt("index") to max(0L, m.optLong("offset")))
            "decline" -> if (mine(link, id) != null) {
                finish(id, TState.Declined, "Declined by the other device")
                wake(id)
            }
            "ack" -> {
                val t = mine(link, id) ?: return
                val o = out[id] ?: return
                val bytes = m.optLong("bytes")
                if (bytes > o.acked) {
                    o.acked = bytes
                    transfers[id] = t.copy(done = min(t.total, bytes))
                    emit()
                }
                link.room.trySend(Unit)
            }
            "got", "done" -> {
                val t = mine(link, id) ?: return
                if (!t.state.finished) {
                    transfers[id] = t.copy(done = t.total)
                    finish(id, TState.Done)
                    eventFlow.tryEmit(Event.Sent(transfers.getValue(id)))
                }
                wake(id)
            }
            "cancel", "fail" -> {
                val t = transfers[id]?.takeIf { it.peer == link.code } ?: return
                if (!t.state.finished) {
                    if (m.optString("t") == "cancel") finish(id, TState.Cancelled, "Cancelled by the other device")
                    else finish(id, TState.Failed, m.optString("reason").take(200).ifBlank { "Failed on the other device" })
                    if (t.incoming) dropIncoming(id)
                }
                wake(id)
                if (link.receiving == id) link.receiving = null
                link.room.trySend(Unit)
            }
        }
    }

    /** One of this phone's outgoing transfers to the device on [link]: nobody else can answer for it. */
    private fun mine(link: Link, id: String) = transfers[id]?.takeIf { !it.incoming && it.peer == link.code }

    private fun wake(id: String) {
        out[id]?.accepted?.complete(null)
        out[id]?.finished?.complete(Unit)
    }

    /** A saved device that runs the website knows its address; this phone needs it for QR codes and nearby devices. */
    private fun learnSite(site: String?) {
        // An address the user typed wins; the built-in one gives way if the website has moved.
        if (settings.site != DEFAULT_SITE || site.isNullOrBlank() || isOldSite(site)) return
        settings = settings.copy(site = cleanSite(site) ?: return)
        store.settings = settings
        post { checkNearby() }
    }

    // ---------- receiving ----------

    private fun onOffer(link: Link, id: String, list: JSONArray) {
        if (id.isEmpty() || id.length > 64) return
        val known = transfers[id]
        if (known != null) {
            if (!known.incoming || known.peer != link.code) return
            when (known.state) {
                TState.Requested -> Unit // still waiting for an answer
                TState.Paused, TState.Active -> resume(link, known)
                else -> send(link, msg("decline", id))
            }
            return
        }
        val files = (0 until min(list.length(), MAX_FILES)).mapNotNull { list.optJSONObject(it) }.map { f ->
            TFile(
                Format.safeSegment(f.optString("name", "file")),
                Format.safePath(f.optString("dir")).joinToString("/"),
                max(0L, f.optLong("size")),
                f.optString("mime").take(120),
            )
        }
        val t = Transfer(id, true, link.code, nameOf(link.code), files, total = files.sumOf { it.size }, state = TState.Requested)
        transfers[id] = t
        if (devices[link.code]?.paired == true && settings.autoAccept) accept(id) else eventFlow.tryEmit(Event.Request(t))
        emit()
    }

    private fun resume(link: Link, t: Transfer) {
        val st = incoming[t.id]
        if (st == null) {
            send(link, msg("fail", t.id).put("reason", "Cannot resume"))
            return
        }
        // Queued behind the writes that are still in progress, so the offset is what is really on disk.
        st.work.trySend {
            val offset = st.sink?.written ?: 0
            st.done = t.files.take(st.index).sumOf { it.size } + offset
            st.lastAck = st.done
            transfers[t.id]?.let { transfers[t.id] = it.copy(state = TState.Active, error = null, done = st.done) }
            send(link, msg("accept", t.id).put("index", st.index).put("offset", offset))
            emit()
        }
    }

    private fun onText(link: Link, id: String, text: String) {
        if (id.isEmpty() || id.length > 64) return
        if (id in transfers) {
            send(link, msg("got", id))
            return
        }
        val t = Transfer(id, true, link.code, nameOf(link.code), text = text, state = TState.Requested)
        transfers[id] = t
        if (devices[link.code]?.paired == true) {
            finish(id, TState.Done)
            send(link, msg("got", id))
            eventFlow.tryEmit(Event.Received(transfers.getValue(id)))
        } else eventFlow.tryEmit(Event.Request(t))
        emit()
    }

    private fun accept(id: String) {
        val t = transfers[id]?.takeIf { it.incoming && it.state == TState.Requested } ?: return
        val link = links[t.peer] ?: return finish(id, TState.Failed, "The sender went offline")
        if (t.text != null || t.files.isEmpty()) {
            finish(id, TState.Done)
            send(link, msg(if (t.text != null) "got" else "done", id))
            if (t.text != null) eventFlow.tryEmit(Event.Received(transfers.getValue(id)))
            return
        }
        val st = Incoming()
        incoming[id] = st
        scope.launch {
            for (step in st.work) {
                if (st.failed) continue
                try {
                    step()
                } catch (e: Exception) {
                    failIncoming(id, st, e)
                }
            }
            // Finished or given up: a file that is not complete goes away.
            st.sink?.let { withContext(Dispatchers.IO) { it.abort() } }
            st.sink = null
        }
        transfers[id] = t.copy(state = TState.Active)
        send(link, msg("accept", id).put("index", 0).put("offset", 0))
        emit()
    }

    private fun onFileStart(link: Link, id: String, index: Int, offset: Long) {
        val t = transfers[id]?.takeIf { it.incoming && it.peer == link.code && !it.state.finished }
        val st = incoming[id]
        if (t == null || st == null) {
            send(link, msg("cancel", id))
            return
        }
        val f = t.files.getOrNull(index)
        if (f == null) {
            send(link, msg("fail", id).put("reason", "Bad file index"))
            return
        }
        link.receiving = id
        st.work.trySend {
            val open = st.sink
            if (open != null && st.sinkIndex == index) withContext(Dispatchers.IO) { open.seek(offset) }
            else {
                if (offset != 0L) error("cannot continue ${f.name}")
                st.sink = null
                st.sink = withContext(Dispatchers.IO) {
                    open?.abort()
                    Sink(context, f.dir.split('/').filter { it.isNotEmpty() }, f.name)
                }
            }
            st.sinkIndex = index
            st.index = index
        }
    }

    private fun onFrame(link: Link, bytes: ByteArray) {
        val id = link.receiving ?: return
        val st = incoming[id] ?: return
        if (st.failed) return
        st.work.trySend {
            val sink = st.sink ?: return@trySend
            val size = transfers[id]?.files?.getOrNull(st.index)?.size ?: return@trySend
            if (sink.written + bytes.size > size) error("received more than expected")
            withContext(Dispatchers.IO) { sink.write(bytes) }
            st.done += bytes.size
            transfers[id]?.takeIf { it.state == TState.Active }?.let { transfers[id] = it.copy(done = st.done) }
            if (st.done - st.lastAck >= ACK_EVERY) {
                st.lastAck = st.done
                links[link.code]?.let { send(it, msg("ack", id).put("bytes", st.done)) }
            }
            emit()
        }
    }

    private fun onFileEnd(link: Link, id: String, index: Int) {
        val st = incoming[id] ?: return
        st.work.trySend {
            val t = transfers[id] ?: return@trySend
            val f = t.files.getOrNull(index) ?: return@trySend
            val sink = st.sink?.takeIf { st.sinkIndex == index } ?: return@trySend
            if (sink.written != f.size) error("${f.name}: received ${sink.written} of ${f.size} bytes")
            withContext(Dispatchers.IO) { sink.finish() }
            st.uris[index] = sink.uri.toString()
            st.sink = null
            st.sinkIndex = -1
            st.index = index + 1
            st.lastAck = st.done
            val now = links[link.code]
            now?.let { send(it, msg("ack", id).put("bytes", st.done)) }
            if (index == t.files.lastIndex && !st.failed) {
                finish(id, TState.Done)
                incoming.remove(id)
                st.work.close()
                if (now?.receiving == id) now.receiving = null
                now?.let { send(it, msg("done", id)) }
                eventFlow.tryEmit(Event.Received(transfers.getValue(id)))
            }
            emit()
        }
    }

    private fun failIncoming(id: String, st: Incoming, e: Exception) {
        if (st.failed) return
        st.failed = true
        val t = transfers[id] ?: return
        val full = generateSequence<Throwable>(e) { it.cause }.any { it.message?.contains("ENOSPC") == true }
        val reason = if (full) "Not enough space on the phone" else "Could not save: ${e.message}"
        links[t.peer]?.let { send(it, msg("fail", id).put("reason", reason)) }
        finish(id, TState.Failed, reason)
        dropIncoming(id)
        eventFlow.tryEmit(Event.Failed(transfers.getValue(id)))
    }

    private fun dropIncoming(id: String) {
        val st = incoming.remove(id) ?: return
        st.failed = true
        st.work.close()
    }

    // ---------- sending ----------

    /** The same files to one or more devices: each gets its own transfer, and they run side by side. */
    fun sendFiles(codes: List<String>, sources: List<Source>) = post {
        if (sources.isEmpty() || codes.isEmpty()) return@post
        val files = sources.map { TFile(it.name, it.dir, it.size, it.mime) }
        sources.forEach { it.sharedBy(codes.size) }
        for (code in codes) queue(Transfer(Format.uid(), false, code, nameOf(code), files, total = files.sumOf { it.size }), sources)
    }

    fun sendText(codes: List<String>, text: String) = post {
        if (text.isNotBlank()) for (code in codes) queue(Transfer(Format.uid(), false, code, nameOf(code), text = text.take(MAX_TEXT)), emptyList())
    }

    private fun queue(t: Transfer, sources: List<Source>) {
        transfers[t.id] = t
        out[t.id] = Outgoing(sources)
        val link = links[t.peer]
        if (link != null) pump(link) else dial(t.peer)
        emit()
    }

    /** Starts the next waiting transfer to this device (one at a time per device). */
    private fun pump(link: Link) {
        if (!link.open || link.sending != null) return
        val next = transfers.values
            .filter { !it.incoming && it.peer == link.code && (it.state == TState.Queued || it.state == TState.Paused) && it.id in out }
            .minByOrNull { it.createdAt } ?: return
        link.sending = next.id
        scope.launch {
            try {
                if (next.text != null) sendNote(link, next) else stream(link, next)
            } catch (e: Exception) {
                val t = transfers[next.id]
                if (t != null && !t.state.finished && t.state != TState.Paused) {
                    finish(t.id, TState.Failed, e.message ?: "Cannot read the file")
                    send(link, msg("cancel", t.id).put("reason", "Sender error"))
                    eventFlow.tryEmit(Event.Failed(transfers.getValue(t.id)))
                }
            } finally {
                if (link.sending == next.id) link.sending = null
            }
            // Still active on an open connection means the channel refused data: start over on a new one.
            if (link.open && transfers[next.id]?.state == TState.Active) drop(link) else pump(link)
        }
    }

    private suspend fun sendNote(link: Link, t: Transfer) {
        val o = out.getValue(t.id)
        val finished = CompletableDeferred<Unit>().also { o.finished = it }
        transfers[t.id] = transfers.getValue(t.id).copy(state = TState.Offered, error = null)
        emit()
        send(link, msg("text", t.id).put("text", t.text))
        waitFor(link, t.id, finished)
    }

    private suspend fun waitFor(link: Link, id: String, done: CompletableDeferred<Unit>) {
        while (link.open && transfers[id]?.state?.finished == false) if (withTimeoutOrNull(500) { done.await() } != null) return
    }

    private suspend fun stream(link: Link, t: Transfer) {
        val id = t.id
        val o = out.getValue(id)
        val answer = CompletableDeferred<Pair<Int, Long>?>().also { o.accepted = it }
        transfers[id] = transfers.getValue(id).copy(state = TState.Offered, error = null, peerName = nameOf(t.peer))
        emit()
        val files = JSONArray(t.files.map { JSONObject().put("name", it.name).put("dir", it.dir).put("size", it.size).put("mime", it.mime) })
        send(link, msg("offer", id).put("total", t.total).put("files", files))
        val (first, offset) = answer.await() ?: return
        // The connection may have been replaced meanwhile, and the same files offered again on the new one.
        if (o.accepted === answer) o.accepted = null
        if (transfers[id]?.state?.finished != false || !link.open) return
        if (first !in 0..t.files.size) error("The other device asked for a file that does not exist")

        var sent = t.files.take(first).sumOf { it.size } + offset
        o.acked = sent
        samples.remove(id)
        transfers[id] = transfers.getValue(id).copy(state = TState.Active, done = sent)
        emit()
        val finished = CompletableDeferred<Unit>().also { o.finished = it }
        val frame = link.conn.maxMessage
        fun alive() = link.open && links[link.code] === link && transfers[id]?.state == TState.Active

        // Bytes on their way stay under a limit, so a slow receiver never fills this phone's memory.
        suspend fun room(): Boolean {
            while (alive()) {
                if (sent - o.acked < WINDOW && link.conn.buffered < MAX_BUFFERED) return true
                withTimeoutOrNull(200) { link.room.receive() }
            }
            return false
        }

        val block = ByteBuffer.allocate(READ_BLOCK)
        for (i in first until t.files.size) {
            val f = t.files[i]
            var at = if (i == first) min(offset, f.size) else 0L
            if (!send(link, msg("fs", id).put("index", i).put("offset", at))) return
            if (f.size > 0) withContext(Dispatchers.IO) { o.sources[i].open() }.use { file ->
                while (at < f.size) {
                    if (!alive()) return
                    block.clear()
                    block.limit(min(READ_BLOCK.toLong(), f.size - at).toInt())
                    val from = at
                    withContext(Dispatchers.IO) {
                        while (block.hasRemaining()) if (file.read(block, from + block.position()) < 0) error("${f.name} changed while it was being sent")
                    }
                    block.flip()
                    while (block.hasRemaining()) {
                        if (!room()) return
                        val n = min(frame, block.remaining())
                        val chunk = block.slice()
                        chunk.limit(n)
                        if (!withContext(Dispatchers.IO) { link.conn.send(chunk) }) return
                        block.position(block.position() + n)
                        sent += n
                        at += n
                    }
                }
            }
            if (!send(link, msg("fe", id).put("index", i))) return
        }
        waitFor(link, id, finished) // the receiver confirms that everything is on disk
    }

    // ---------- commands ----------

    fun respond(id: String, yes: Boolean, pair: Boolean = false) = post {
        val t = transfers[id]?.takeIf { it.incoming && it.state == TState.Requested } ?: return@post
        if (yes && pair) add(t.peer)
        if (yes) accept(id) else {
            links[t.peer]?.let { send(it, msg("decline", id)) }
            finish(id, TState.Declined)
        }
    }

    fun cancel(id: String) = post { cancelNow(id) }

    private fun cancelNow(id: String) {
        val t = transfers[id]?.takeIf { !it.state.finished } ?: return
        val link = links[t.peer]
        link?.let { send(it, msg("cancel", id)) }
        finish(id, TState.Cancelled)
        if (t.incoming) dropIncoming(id)
        wake(id)
        if (link?.receiving == id) link.receiving = null
        link?.room?.trySend(Unit)
    }

    fun retry(id: String) = post {
        val t = transfers[id]?.takeIf { !it.incoming && it.state.finished && it.state != TState.Done } ?: return@post
        val o = out.remove(id) ?: return@post
        transfers.remove(id)
        queue(t.copy(id = Format.uid(), state = TState.Queued, error = null, done = 0, createdAt = System.currentTimeMillis()), o.sources)
    }

    /** Removes it from the list. Received files stay in Downloads. */
    fun forget(id: String) = post {
        cancelNow(id)
        transfers.remove(id)
        release(id)
        saveSoon()
        emit()
    }

    fun clearHistory() = post {
        transfers.values.filter { it.state.finished }.forEach {
            transfers.remove(it.id)
            release(it.id)
        }
        saveSoon()
        emit()
    }

    private fun release(id: String) {
        out.remove(id)?.sources?.forEach { it.release() }
    }

    /** Asks [code] to connect, or says yes to it when it asked first. */
    fun addDevice(code: String) = post { add(code) }

    private fun add(code: String) {
        if (code == me.code) return
        val seen = nearby.find { it.code == code }
        devices[code] = (devices[code] ?: Device(code, seen?.name ?: Names.of(code), platform = seen?.platform.orEmpty())).copy(paired = true, declined = false)
            .let { if (it.pairedBack) it.copy(met = true) else if (!it.met) it.copy(askedAt = System.currentTimeMillis()) else it }
        val link = links[code]
        if (link != null) {
            hello(link)
            tellPlace(link)
            learnSite(link.site)
        } else dial(code)
        saveSoon()
        emit()
    }

    /** "Decline" for a device that wants to connect, and "Remove" for a saved one. */
    fun removeDevice(code: String) = post {
        val d = devices[code] ?: return@post
        links[code]?.let { send(it, JSONObject().put("t", "bye")) }
        if (d.online) devices[code] = d.copy(paired = false, pairedBack = false, alias = null, declined = false) else devices.remove(code)
        saveSoon()
        emit()
    }

    fun renameDevice(code: String, name: String) = post {
        devices[code]?.let { devices[code] = it.copy(alias = name.trim().take(60).ifEmpty { null }) }
        saveSoon()
        emit()
    }

    /** Where this phone is now. Connected devices hear it; null takes it back. */
    fun setPlace(place: Place?) = post { placeNow(if (settings.location) place?.rounded() else null) }

    private fun placeNow(place: Place?) {
        if (place == me.place) return
        me = me.copy(place = place)
        for (l in links.values) tellPlace(l, always = true)
        emit()
    }

    /** Only to a device that both sides have accepted. */
    private fun tellPlace(link: Link, always: Boolean = false) {
        val d = devices[link.code] ?: return
        val at = me.place
        if (!d.paired || !d.pairedBack || (at == null && !always)) return
        val m = JSONObject().put("t", "place")
        if (at != null) m.put("lat", at.lat).put("lon", at.lon)
        send(link, m)
    }

    fun update(change: (Settings) -> Settings) = post {
        val old = settings
        settings = change(old)
        if (settings == old) return@post
        store.settings = settings
        if (old.location && !settings.location) placeNow(null)
        me = me.copy(name = deviceName())
        if (old.discoverable && !settings.discoverable) leaveNearby()
        fun net(s: Settings) = listOf(s.signalHost, s.signalPort, s.signalPath, s.signalSecure, s.signalKey, s.iceServers)
        if (running && net(old) != net(settings)) connect()
        else if (old.deviceName != settings.deviceName) links.values.toList().forEach { hello(it) }
        emit()
        if (old.site != settings.site || old.discoverable != settings.discoverable) checkNearby()
    }

    /** A new code: devices that saved the old one have to add this phone again. */
    fun newCode() = post {
        leaveNearby()
        store.code = Codes.new()
        me = me.copy(code = store.code, name = deviceName(store.code))
        if (running) connect()
        emit()
    }

    // ---------- nearby ----------

    private fun nearbyRequest(body: JSONObject): Request? {
        val site = settings.site.trimEnd('/').ifEmpty { return null }
        return runCatching { Request.Builder().url("$site/api/nearby").post(body.toString().toRequestBody("application/json".toMediaType())).build() }.getOrNull()
    }

    /** Checks in with the website's nearby service and learns which other devices are on this Wi-Fi. */
    private suspend fun checkNearby() {
        if (nearbyBusy) return
        val body = JSONObject().put("code", me.code).put("name", deviceName()).put("platform", PLATFORM)
        val req = if (running && settings.discoverable && me.status == Status.Online) nearbyRequest(body) else null
        nearbyBusy = true
        val found = if (req == null) emptyList() else withContext(Dispatchers.IO) {
            runCatching {
                http.newCall(req).execute().use { res ->
                    val list = JSONObject(res.body.string()).getJSONArray("devices")
                    (0 until min(list.length(), 20)).mapNotNull { i ->
                        val d = list.getJSONObject(i)
                        Codes.normalize(d.optString("code"))?.let { Nearby(it, d.optString("name", "Device").take(60), d.optString("platform").take(60)) }
                    }
                }
            }.getOrDefault(emptyList())
        }.filter { it.code != me.code }
        nearbyBusy = false
        if (running && found != nearby) {
            nearby = found
            emit()
        }
    }

    /** Whether the DropKiwi website answers at this address. Returns what is wrong, or null when it does. */
    suspend fun checkSite(address: String): String? {
        val site = cleanSite(address) ?: return "That is not a web address"
        return withContext(Dispatchers.IO) {
            runCatching {
                http.newCall(Request.Builder().url(site).build()).execute().use { res ->
                    if (res.isSuccessful && res.body.string().let { it.contains("DropKiwi", true) || it.contains("HOPDROP", true) }) null else "There is no DropKiwi website at that address"
                }
            }.getOrElse { "Nothing answers at that address. Check the spelling and the internet connection." }
        }
    }

    private fun leaveNearby() {
        val req = nearbyRequest(JSONObject().put("code", me.code).put("leave", true)) ?: return
        scope.launch(Dispatchers.IO) { runCatching { http.newCall(req).execute().close() } }
    }

    // ---------- state ----------

    private fun nameOf(code: String) = devices[code]?.label ?: Codes.format(code)

    private fun finish(id: String, s: TState, error: String? = null) {
        val t = transfers[id] ?: return
        val uris = incoming[id]?.uris
        val files = if (uris.isNullOrEmpty()) t.files else t.files.mapIndexed { i, f -> uris[i]?.let { f.copy(uri = it) } ?: f }
        transfers[id] = t.copy(state = s, error = error, speed = 0.0, files = files)
        samples.remove(id)
        // Files stay available only while "Try again" could still use them.
        if (s == TState.Done || s == TState.Declined) {
            wake(id)
            release(id)
        }
        saveSoon()
        emit()
    }

    private fun measureSpeed() {
        val now = System.currentTimeMillis()
        for (t in transfers.values.filter { it.state == TState.Active }) {
            val last = samples.put(t.id, now to t.done) ?: continue
            val current = (t.done - last.second) * 1000.0 / max(1, now - last.first)
            transfers[t.id] = t.copy(speed = if (t.speed > 0) t.speed * 0.6 + current * 0.4 else current)
            emit()
        }
    }

    private fun emit() {
        if (emitJob != null) return
        emitJob = scope.launch {
            delay(100)
            emitJob = null
            mutable.value = UiState(
                me = me,
                devices = devices.values.sortedWith(compareByDescending<Device> { it.online }.thenBy { it.label.lowercase() }),
                nearby = nearby.filter { devices[it.code]?.paired != true },
                transfers = transfers.values.sortedByDescending { it.createdAt }.map { it.copy(canRetry = it.id in out) },
                settings = settings,
                ready = true,
            )
        }
    }

    private fun saveSoon() {
        if (saveJob != null) return
        saveJob = scope.launch {
            delay(400)
            saveJob = null
            val d = devices.values.filter { it.paired }
            val h = transfers.values.sortedByDescending { it.createdAt }
            withContext(Dispatchers.IO) {
                store.devices = d
                store.history = h
            }
        }
    }
}

private const val NO_INTERNET = "No internet connection"

/** "hopdrop.example" or a pasted link becomes "https://hopdrop.example"; null when it is not a web address. */
fun cleanSite(text: String): String? {
    val m = Regex("^(?:https?://)?([A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+(?::\\d+)?)(?:[/?#].*)?$", RegexOption.IGNORE_CASE).find(text.trim()) ?: return null
    return "https://${m.groupValues[1].lowercase()}"
}
