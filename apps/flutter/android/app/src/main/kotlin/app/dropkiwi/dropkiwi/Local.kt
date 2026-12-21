package app.dropkiwi.dropkiwi

import android.annotation.SuppressLint
import android.content.Context
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiConfiguration
import android.net.wifi.WifiManager
import android.net.wifi.WifiNetworkSpecifier
import android.os.Build
import android.os.Handler
import android.os.Looper
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel
import io.flutter.plugin.common.StandardMethodCodec
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * The native half of the local link (lib/net/lan.dart): AES-GCM for its frames, the multicast lock that lets
 * discovery beacons in, a phone's own hotspot, and joining another phone's hotspot from its QR code.
 */
class Local(private val context: Context, messenger: BinaryMessenger) {
    private val main = Handler(Looper.getMainLooper())
    private val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
    private val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private var multicast: WifiManager.MulticastLock? = null
    private var hotspot: WifiManager.LocalOnlyHotspotReservation? = null
    private var joined: ConnectivityManager.NetworkCallback? = null

    init {
        // Sealing runs on a background queue, in order, so file bytes never wait on the UI thread.
        MethodChannel(messenger, "dropkiwi/seal", StandardMethodCodec.INSTANCE, messenger.makeBackgroundTaskQueue())
            .setMethodCallHandler { call, result ->
                try {
                    val key = call.argument<ByteArray>("k")!!
                    val counter = (call.argument<Any>("n") as Number).toLong()
                    val type = (call.argument<Any>("t") as Number).toInt()
                    val data = call.argument<ByteArray>("d")!!
                    when (call.method) {
                        "seal" -> result.success(gcm(Cipher.ENCRYPT_MODE, key, counter, type, data))
                        "open" -> result.success(gcm(Cipher.DECRYPT_MODE, key, counter, type, data))
                        else -> result.notImplemented()
                    }
                } catch (e: AEADBadTagException) {
                    result.error("tampered", "A frame failed its check", null)
                } catch (e: Exception) {
                    result.error("seal", e.toString(), null)
                }
            }
        MethodChannel(messenger, "dropkiwi/local").setMethodCallHandler { call, result ->
            when (call.method) {
                "multicast" -> result.success(multicast(call.argument<Boolean>("on") == true))
                "hotspotStart" -> startHotspot(result)
                "hotspotStop" -> result.success(stopHotspot())
                "join" -> join(call.argument<String>("ssid") ?: "", call.argument<String>("pass") ?: "", (call.argument<Any>("sec") as? Number)?.toInt() ?: 1, result)
                "leave" -> result.success(leave())
                "wifiOn" -> result.success(wifi.isWifiEnabled)
                else -> result.notImplemented()
            }
        }
    }

    // ---------- sealing ----------

    private val ciphers = ThreadLocal.withInitial { Cipher.getInstance("AES/GCM/NoPadding") }

    /** Nonce: 4 zero bytes, then the frame counter as 8 bytes big-endian. The frame type is the associated data. */
    private fun gcm(mode: Int, key: ByteArray, counter: Long, type: Int, data: ByteArray): ByteArray {
        val nonce = ByteArray(12)
        for (i in 0 until 8) nonce[11 - i] = (counter ushr (8 * i)).toByte()
        val cipher = ciphers.get()!!
        cipher.init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        cipher.updateAAD(byteArrayOf(type.toByte()))
        return cipher.doFinal(data)
    }

    // ---------- discovery ----------

    /** Many phones drop broadcast packets to save power unless an app holds this lock. */
    private fun multicast(on: Boolean): Boolean {
        if (on) {
            val lock = multicast ?: wifi.createMulticastLock("dropkiwi:nearby").also { it.setReferenceCounted(false); multicast = it }
            if (!lock.isHeld) runCatching { lock.acquire() }
        } else {
            multicast?.let { if (it.isHeld) it.release() }
        }
        return multicast?.isHeld == true
    }

    // ---------- this phone's hotspot ----------

    /** Starts a hotspot only DropKiwi uses (no internet is shared). Answers its name and password. */
    @SuppressLint("MissingPermission")
    private fun startHotspot(result: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < 26) return result.error("unsupported", "This Android version cannot make a hotspot for DropKiwi", null)
        hotspot?.let { return result.success(describe(it)) }
        if (Build.VERSION.SDK_INT < 33) {
            val location = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            val on = if (Build.VERSION.SDK_INT >= 28) location.isLocationEnabled else true
            if (!on) return result.error("location", "Turn on Location to make a hotspot", null)
        }
        var answered = false
        fun answer(block: () -> Unit) {
            if (answered) return
            answered = true
            block()
        }
        try {
            wifi.startLocalOnlyHotspot(object : WifiManager.LocalOnlyHotspotCallback() {
                override fun onStarted(reservation: WifiManager.LocalOnlyHotspotReservation) {
                    hotspot = reservation
                    answer { result.success(describe(reservation)) }
                }

                override fun onStopped() {
                    hotspot = null
                }

                override fun onFailed(reason: Int) {
                    hotspot = null
                    val why = when (reason) {
                        ERROR_TETHERING_DISALLOWED -> "Hotspots are turned off on this device"
                        ERROR_INCOMPATIBLE_MODE -> "Turn off the phone's own hotspot first"
                        ERROR_NO_CHANNEL -> "No free Wi-Fi channel for a hotspot"
                        else -> "This device could not start a hotspot"
                    }
                    answer { result.error("failed", why, null) }
                }
            }, main)
        } catch (e: SecurityException) {
            answer { result.error("permission", "DropKiwi needs the Nearby devices permission to make a hotspot", null) }
        } catch (e: Exception) {
            answer { result.error("failed", e.message ?: "This device could not start a hotspot", null) }
        }
    }

    @Suppress("DEPRECATION")
    private fun describe(r: WifiManager.LocalOnlyHotspotReservation): Map<String, Any?> {
        if (Build.VERSION.SDK_INT >= 30) {
            val c = r.softApConfiguration
            val ssid = if (Build.VERSION.SDK_INT >= 33) c.wifiSsid?.toString()?.trim('"') else c.ssid
            return mapOf("ssid" to ssid, "pass" to c.passphrase, "sec" to c.securityType)
        }
        val c = r.wifiConfiguration
        return mapOf("ssid" to c?.SSID?.trim('"'), "pass" to c?.preSharedKey?.trim('"'), "sec" to 1)
    }

    private fun stopHotspot(): Boolean {
        hotspot?.close()
        hotspot = null
        return true
    }

    // ---------- another phone's hotspot ----------

    /**
     * Joins the hotspot from a DropKiwi QR code. Android asks the user once; while joined, this app's connections go
     * over that network (it has no internet, so Android would not use it otherwise).
     */
    @Suppress("DEPRECATION")
    private fun join(ssid: String, pass: String, security: Int, result: MethodChannel.Result) {
        if (ssid.isEmpty()) return result.error("bad", "That QR code has no hotspot in it", null)
        leave()
        if (Build.VERSION.SDK_INT >= 29) {
            if (!wifi.isWifiEnabled) return result.error("wifiOff", "Turn on Wi-Fi to join the other phone", null)
            val spec = WifiNetworkSpecifier.Builder().setSsid(ssid).apply {
                // 3: WPA3 only. Anything else (WPA2, or WPA3 with WPA2 allowed) joins with WPA2.
                if (security == 3) setWpa3Passphrase(pass) else setWpa2Passphrase(pass)
            }.build()
            val request = NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .setNetworkSpecifier(spec)
                .build()
            var answered = false
            val callback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    connectivity.bindProcessToNetwork(network)
                    main.post { if (!answered) { answered = true; result.success(true) } }
                }

                override fun onUnavailable() {
                    joined = null
                    main.post { if (!answered) { answered = true; result.error("failed", "Could not join the other phone's hotspot", null) } }
                }

                override fun onLost(network: Network) {
                    connectivity.bindProcessToNetwork(null)
                    (context as? App)?.tell("hotspotLost")
                }
            }
            joined = callback
            try {
                connectivity.requestNetwork(request, callback, 30_000)
            } catch (e: Exception) {
                joined = null
                result.error("failed", e.message ?: "Could not join the other phone's hotspot", null)
            }
            return
        }
        // Android 9 and older: add the network and switch to it.
        try {
            if (!wifi.isWifiEnabled) wifi.isWifiEnabled = true
            val config = WifiConfiguration().apply {
                SSID = "\"" + ssid + "\""
                preSharedKey = "\"" + pass + "\""
            }
            val id = wifi.addNetwork(config)
            if (id == -1) return result.error("failed", "Could not join the other phone's hotspot", null)
            wifi.disconnect()
            wifi.enableNetwork(id, true)
            wifi.reconnect()
            result.success(true)
        } catch (e: Exception) {
            result.error("failed", e.message ?: "Could not join the other phone's hotspot", null)
        }
    }

    private fun leave(): Boolean {
        joined?.let { runCatching { connectivity.unregisterNetworkCallback(it) } }
        joined = null
        connectivity.bindProcessToNetwork(null)
        return true
    }
}
