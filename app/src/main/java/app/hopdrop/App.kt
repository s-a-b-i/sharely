package app.hopdrop

import android.app.Application
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.core.content.getSystemService
import app.hopdrop.core.Engine
import app.hopdrop.core.Event
import app.hopdrop.core.Format
import app.hopdrop.core.Status
import app.hopdrop.core.TState
import app.hopdrop.core.Transfer
import app.hopdrop.core.UiState
import app.hopdrop.files.Open
import app.hopdrop.files.Source
import app.hopdrop.ui.Chime
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** Something shared from another app, waiting for the user to pick a device. */
data class Shared(val sources: List<Source>, val text: String?)

class App : Application() {
    val engine by lazy { Engine(this) }
    val shared = MutableStateFlow<Shared?>(null)
    private val scope = MainScope()
    private var visible = false
    private var rest: Job? = null

    override fun onCreate() {
        super.onCreate()
        Notes.channels(this)
        scope.launch { engine.events.collect(::onEvent) }
    }

    private fun onEvent(e: Event) {
        if (engine.state.value.settings.sounds) when (e) {
            is Event.Received -> Chime.Received
            is Event.Sent -> Chime.Sent
            is Event.Failed -> Chime.Failed
            is Event.Request, is Event.Asks -> Chime.Request
        }.play()
        if (!visible) Notes.event(this, e)
    }

    fun onVisible() {
        visible = true
        rest?.cancel()
        Notes.clear(this)
        engine.start()
        engine.refresh()
        HopService.start(this)
    }

    /** Without "Receive in the background", the app goes offline shortly after it leaves the screen. */
    fun onHidden() {
        visible = false
        rest?.cancel()
        rest = scope.launch {
            while (true) {
                delay(30_000)
                val s = engine.state.value
                if (s.settings.background) return@launch
                if (s.moving) continue
                engine.stop()
                HopService.stop(this@App)
                return@launch
            }
        }
    }
}

/** Keeps the connection alive while the app is not on screen, and shows what is going on. */
class HopService : Service() {
    private val scope = MainScope()
    private val engine get() = (application as App).engine
    private var cpu: PowerManager.WakeLock? = null
    private var wifi: WifiManager.WifiLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        cpu = getSystemService<PowerManager>()?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "hopdrop:transfer")?.apply { setReferenceCounted(false) }
        @Suppress("DEPRECATION") // the replacement only works while the screen is on
        wifi = getSystemService<WifiManager>()?.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "hopdrop:transfer")?.apply { setReferenceCounted(false) }
        scope.launch {
            // A sleeping processor stops reporting to the connection server, and others would see this phone as offline.
            engine.state.map { it.moving to it.settings.background }.distinctUntilChanged().collect { (moving, background) ->
                if (moving || background) cpu?.acquire(AWAKE) else if (cpu?.isHeld == true) cpu?.release()
                if (moving) wifi?.acquire() else if (wifi?.isHeld == true) wifi?.release()
            }
        }
        scope.launch {
            while (true) {
                delay(AWAKE / 2)
                if (engine.state.value.settings.background) cpu?.acquire(AWAKE)
            }
        }
        scope.launch {
            engine.state.map { Notes.summary(it) }.distinctUntilChanged().collect {
                getSystemService<NotificationManager>()?.notify(Notes.ONGOING, Notes.ongoing(this@HopService, it))
                delay(900) // Android drops notifications that change faster than this
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ServiceCompat.startForeground(
            this, Notes.ONGOING, Notes.ongoing(this, Notes.summary(engine.state.value)),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE,
        )
        engine.start()
        return START_STICKY
    }

    private fun letGo() {
        if (cpu?.isHeld == true) cpu?.release()
        if (wifi?.isHeld == true) wifi?.release()
    }

    override fun onDestroy() {
        scope.cancel()
        letGo()
        super.onDestroy()
    }

    companion object {
        private const val AWAKE = 2 * 60 * 60 * 1000L

        fun start(context: Context) {
            // Refused only when the app is no longer on screen, where the running service is enough.
            runCatching { ContextCompat.startForegroundService(context, Intent(context, HopService::class.java)) }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, HopService::class.java))
        }
    }
}

/** Buttons on notifications. */
class Actions : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext as App
        val id = intent.getStringExtra("id").orEmpty()
        when (intent.action) {
            "stop" -> {
                app.engine.stop()
                HopService.stop(app)
            }
            "yes" -> app.engine.respond(id, true)
            "no" -> app.engine.respond(id, false)
            "add" -> app.engine.addDevice(id)
            "drop" -> app.engine.removeDevice(id)
        }
        if (id.isNotEmpty()) context.getSystemService<NotificationManager>()?.cancel(id, Notes.EVENT)
    }
}

object Notes {
    const val ONGOING = 1
    const val EVENT = 2
    private const val QUIET = "status"
    private const val LOUD = "events"

    /** One line and an optional percentage for the ongoing notification. */
    data class Summary(val title: String, val text: String, val percent: Int?)

    fun channels(c: Context) {
        c.getSystemService<NotificationManager>()?.createNotificationChannels(
            listOf(
                NotificationChannel(QUIET, "Connection", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Shown while DropKiwi can receive in the background"
                    setShowBadge(false)
                },
                NotificationChannel(LOUD, "Files and requests", NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null) },
            ),
        )
    }

    fun summary(s: UiState): Summary {
        val t = s.transfers.firstOrNull { it.state == TState.Active }
        if (t != null) return Summary("${if (t.incoming) "Receiving" else "Sending"} ${t.title}", "${if (t.incoming) "From" else "To"} ${t.peerName}", (t.progress * 100).toInt())
        val linked = s.devices.filter { it.linked }
        return when {
            linked.isNotEmpty() -> Summary("Connected to ${linked.joinToString(", ") { it.label }}", "Ready to send and receive", null)
            s.me.status == Status.Online -> Summary("Ready to receive", "No device connected", null)
            else -> Summary("Connecting…", "Files arrive once this phone is back online", null)
        }
    }

    private fun open(c: Context) = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)

    private fun action(c: Context, name: String, id: String = ""): PendingIntent =
        PendingIntent.getBroadcast(c, (name + id).hashCode(), Intent(c, Actions::class.java).setAction(name).putExtra("id", id), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun base(c: Context, channel: String) = NotificationCompat.Builder(c, channel)
        .setSmallIcon(R.drawable.icon_note).setColor(c.getColor(R.color.brand)).setContentIntent(open(c))

    fun ongoing(c: Context, s: Summary): Notification = base(c, QUIET)
        .setContentTitle(s.title).setContentText(s.text).setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .apply { if (s.percent != null) setProgress(100, s.percent, false) else addAction(0, "Go offline", action(c, "stop")) }
        .build()

    fun event(c: Context, e: Event) {
        val b = base(c, LOUD).setAutoCancel(true)
        val id = when (e) {
            is Event.Request -> {
                b.setContentTitle("${e.t.peerName} wants to send you ${if (e.t.text != null) "a text" else e.t.title}")
                if (e.t.text == null) b.setContentText(Format.bytes(e.t.total))
                b.addAction(0, "Accept", action(c, "yes", e.t.id)).addAction(0, "Decline", action(c, "no", e.t.id))
                e.t.id
            }
            is Event.Asks -> {
                b.setContentTitle("${e.d.label} wants to connect").setContentText(e.d.platform)
                    .addAction(0, "Accept", action(c, "add", e.d.code)).addAction(0, "Decline", action(c, "drop", e.d.code))
                e.d.code
            }
            is Event.Received -> {
                b.setContentTitle(if (e.t.text != null) "Text from ${e.t.peerName}" else "Received ${e.t.title}").setContentText(e.t.text ?: "From ${e.t.peerName}")
                viewIntent(c, e.t)?.let { b.setContentIntent(it) }
                e.t.id
            }
            is Event.Failed -> {
                b.setContentTitle("${e.t.title} did not arrive").setContentText(e.t.error)
                e.t.id
            }
            is Event.Sent -> return
        }
        c.getSystemService<NotificationManager>()?.notify(id, EVENT, b.build())
    }

    private fun viewIntent(c: Context, t: Transfer): PendingIntent? {
        val f = t.files.singleOrNull() ?: return null
        val i = Open.view(f.uri ?: return null, f.name)
        if (i.resolveActivity(c.packageManager) == null) return null
        return PendingIntent.getActivity(c, t.id.hashCode(), i, PendingIntent.FLAG_IMMUTABLE)
    }

    fun clear(c: Context) {
        val m = c.getSystemService<NotificationManager>() ?: return
        m.activeNotifications.filter { it.id == EVENT }.forEach { m.cancel(it.tag, it.id) }
    }
}
