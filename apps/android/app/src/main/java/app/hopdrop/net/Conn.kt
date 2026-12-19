package app.hopdrop.net

import android.content.Context
import org.json.JSONObject
import org.webrtc.DataChannel
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicBoolean

/** Google's WebRTC, created once per process. */
object Rtc {
    @Volatile private var made: PeerConnectionFactory? = null

    fun factory(context: Context): PeerConnectionFactory = made ?: synchronized(this) {
        made ?: run {
            PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(context.applicationContext).createInitializationOptions())
            PeerConnectionFactory.builder().createPeerConnectionFactory().also { made = it }
        }
    }
}

/**
 * One encrypted connection to another device: a WebRTC peer connection with a single ordered data channel, set up
 * with PeerJS messages so the website and the extension accept it as one of theirs.
 * Callbacks arrive on WebRTC's threads.
 */
class Conn(
    factory: PeerConnectionFactory,
    ice: List<PeerConnection.IceServer>,
    val code: String,
    val id: String,
    private val signal: (type: String, payload: JSONObject) -> Unit,
    private val events: Events,
) {
    interface Events {
        fun onOpen(c: Conn)
        fun onText(c: Conn, text: String)
        fun onBytes(c: Conn, bytes: ByteArray)
        fun onRoom(c: Conn)
        fun onClosed(c: Conn)

        /** The connection stopped responding; it may come back within a few seconds. */
        fun onUnstable(c: Conn)
    }

    private val closed = AtomicBoolean(false)

    /** The native channel must not be used while it is being freed. */
    private val lock = Any()
    @Volatile private var channel: DataChannel? = null
    @Volatile var iceState: PeerConnection.IceConnectionState = PeerConnection.IceConnectionState.NEW
        private set

    /** Largest message the other side accepts, from its session description. */
    @Volatile var maxMessage: Int = 64 * 1024
        private set

    private val early = ArrayList<IceCandidate>()
    private var remoteSet = false

    private val pc: PeerConnection = factory.createPeerConnection(
        PeerConnection.RTCConfiguration(ice).apply { sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN },
        object : PeerConnection.Observer {
            override fun onIceCandidate(c: IceCandidate) = signal(
                "CANDIDATE",
                payload().put("candidate", JSONObject().put("candidate", c.sdp).put("sdpMid", c.sdpMid).put("sdpMLineIndex", c.sdpMLineIndex)),
            )

            override fun onDataChannel(dc: DataChannel) = use(dc)
            override fun onIceConnectionChange(s: PeerConnection.IceConnectionState) {
                iceState = s
                when (s) {
                    PeerConnection.IceConnectionState.FAILED, PeerConnection.IceConnectionState.CLOSED -> gone()
                    PeerConnection.IceConnectionState.DISCONNECTED -> events.onUnstable(this@Conn)
                    else -> Unit
                }
            }

            override fun onSignalingChange(s: PeerConnection.SignalingState) = Unit
            override fun onIceConnectionReceivingChange(receiving: Boolean) = Unit
            override fun onIceGatheringChange(s: PeerConnection.IceGatheringState) = Unit
            override fun onIceCandidatesRemoved(c: Array<out IceCandidate>) = Unit
            override fun onAddStream(s: MediaStream) = Unit
            override fun onRemoveStream(s: MediaStream) = Unit
            override fun onRenegotiationNeeded() = Unit
            override fun onAddTrack(r: RtpReceiver, s: Array<out MediaStream>) = Unit
        },
    ) ?: error("WebRTC is not available")

    private fun payload() = JSONObject().put("type", "data").put("connectionId", id)

    fun dial() {
        use(pc.createDataChannel(id, DataChannel.Init().apply { ordered = true }))
        pc.createOffer(sdp { offer ->
            pc.setLocalDescription(sdp {}, offer)
            signal(
                "OFFER",
                payload().put("sdp", JSONObject().put("type", "offer").put("sdp", offer.description))
                    .put("label", id).put("reliable", true).put("serialization", "raw").put("metadata", JSONObject().put("v", 1)),
            )
        }, MediaConstraints())
    }

    fun answer(offer: String) {
        readLimit(offer)
        pc.setRemoteDescription(sdp(onSet = {
            flushEarly()
            pc.createAnswer(sdp { answer ->
                pc.setLocalDescription(sdp {}, answer)
                signal("ANSWER", payload().put("sdp", JSONObject().put("type", "answer").put("sdp", answer.description)))
            }, MediaConstraints())
        }), SessionDescription(SessionDescription.Type.OFFER, offer))
    }

    fun accepted(answer: String) {
        readLimit(answer)
        pc.setRemoteDescription(sdp(onSet = { flushEarly() }), SessionDescription(SessionDescription.Type.ANSWER, answer))
    }

    fun candidate(c: JSONObject) {
        val text = c.optString("candidate")
        if (text.isEmpty()) return
        val ice = IceCandidate(c.optString("sdpMid", "0"), c.optInt("sdpMLineIndex", 0), text)
        synchronized(early) {
            if (!remoteSet) {
                early += ice
                return
            }
        }
        pc.addIceCandidate(ice)
    }

    private fun flushEarly() {
        val list = synchronized(early) {
            remoteSet = true
            early.toList().also { early.clear() }
        }
        list.forEach { pc.addIceCandidate(it) }
    }

    private fun readLimit(sdp: String) {
        val n = Regex("a=max-message-size:(\\d+)").find(sdp)?.groupValues?.get(1)?.toLongOrNull()
        // 0 means "no limit". Between 16 KB and 256 KB, like the website.
        maxMessage = when (n) {
            null -> 64 * 1024
            0L -> 256 * 1024
            else -> n.coerceIn(16 * 1024, 256 * 1024).toInt()
        }
    }

    private fun use(dc: DataChannel) {
        channel = dc
        dc.registerObserver(object : DataChannel.Observer {
            override fun onBufferedAmountChange(previous: Long) = events.onRoom(this@Conn)
            override fun onStateChange() {
                when (dc.state()) {
                    DataChannel.State.OPEN -> events.onOpen(this@Conn)
                    DataChannel.State.CLOSED -> gone()
                    else -> Unit
                }
            }

            override fun onMessage(b: DataChannel.Buffer) {
                // The buffer is only valid during this call.
                val bytes = ByteArray(b.data.remaining()).also { b.data.get(it) }
                if (b.binary) events.onBytes(this@Conn, bytes) else events.onText(this@Conn, String(bytes, Charsets.UTF_8))
            }
        })
        // A channel offered by the other side can already be open.
        if (dc.state() == DataChannel.State.OPEN) events.onOpen(this)
    }

    val buffered: Long get() = synchronized(lock) { if (closed.get()) 0 else channel?.bufferedAmount() ?: 0 }

    fun send(text: String): Boolean = push(ByteBuffer.wrap(text.toByteArray()), false)
    fun send(bytes: ByteBuffer): Boolean = push(bytes, true)

    private fun push(b: ByteBuffer, binary: Boolean): Boolean = synchronized(lock) {
        val dc = channel
        !closed.get() && dc != null && dc.state() == DataChannel.State.OPEN && runCatching { dc.send(DataChannel.Buffer(b, binary)) }.getOrDefault(false)
    }

    private fun gone() {
        if (!closed.get()) events.onClosed(this)
    }

    /** Frees the connection. Must not be called from a WebRTC callback. */
    fun close() {
        if (!closed.compareAndSet(false, true)) return
        synchronized(lock) {
            val dc = channel
            channel = null
            runCatching { dc?.unregisterObserver() }
            runCatching { dc?.close() }
            runCatching { pc.dispose() }
            runCatching { dc?.dispose() }
        }
    }

    private fun sdp(onSet: () -> Unit = {}, onMade: (SessionDescription) -> Unit = {}) = object : SdpObserver {
        override fun onCreateSuccess(d: SessionDescription) = onMade(d)
        override fun onSetSuccess() = onSet()
        override fun onCreateFailure(e: String?) = gone()
        override fun onSetFailure(e: String?) = gone()
    }

    private fun sdp(onMade: (SessionDescription) -> Unit) = sdp(onSet = {}, onMade = onMade)
}
