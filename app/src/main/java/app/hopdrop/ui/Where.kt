package app.hopdrop.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.core.content.getSystemService
import androidx.core.location.LocationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import app.hopdrop.core.Engine
import app.hopdrop.core.Place
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

private val NEEDED = arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)

private fun Context.mayLocate() = NEEDED.any { ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED }

/** Turns the distances on the map on; Android asks for the permission first. [denied] is called when it is not given. */
@Composable
fun rememberLocationSwitch(engine: Engine, denied: () -> Unit): () -> Unit {
    val context = LocalContext.current
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { got ->
        if (got.values.any { it }) engine.update { it.copy(location = true) } else denied()
    }
    return { if (context.mayLocate()) engine.update { it.copy(location = true) } else ask.launch(NEEDED) }
}

/** Keeps this phone's place up to date, only while it is turned on and the app is on the screen. */
@Composable
fun KeepPlace(on: Boolean, engine: Engine) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(on, owner) {
        if (on) owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            val m = context.getSystemService<LocationManager>()
            if (m != null && !LocationManagerCompat.isLocationEnabled(m)) Toast.makeText(context, "Turn on Location in this phone's settings to see distances", Toast.LENGTH_LONG).show()
            while (true) {
                val at = if (context.mayLocate()) context.locate() else null
                if (at != null) engine.setPlace(Place(at.latitude, at.longitude))
                delay(if (at != null) 120_000 else 20_000)
            }
        }
    }
}

/** Where the phone is now, or where it last was when nothing new comes in time. */
@SuppressLint("MissingPermission")
private suspend fun Context.locate(): Location? {
    val m = getSystemService<LocationManager>() ?: return null
    val from = runCatching { m.getProviders(true) }.getOrDefault(emptyList())
    for (p in listOf("fused", LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER).filter { it in from }) {
        val at = withTimeoutOrNull(12_000) {
            suspendCancellableCoroutine<Location?> { c ->
                runCatching {
                    LocationManagerCompat.getCurrentLocation(m, p, null as android.os.CancellationSignal?, ContextCompat.getMainExecutor(this@locate)) { if (c.isActive) c.resume(it) }
                }.onFailure { if (c.isActive) c.resume(null) }
            }
        }
        if (at != null) return at
    }
    return from.mapNotNull { p -> runCatching { m.getLastKnownLocation(p) }.getOrNull() }.maxByOrNull { it.time }
}
