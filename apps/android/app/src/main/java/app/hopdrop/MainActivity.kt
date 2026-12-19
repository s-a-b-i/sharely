package app.hopdrop

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.LaunchedEffect
import androidx.core.content.IntentCompat
import androidx.lifecycle.lifecycleScope
import app.hopdrop.files.Source
import app.hopdrop.ui.HopTheme
import app.hopdrop.ui.Main
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    private val app get() = application as App

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) takeShared(intent)
        setContent {
            HopTheme {
                if (Build.VERSION.SDK_INT >= 33) {
                    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
                    LaunchedEffect(Unit) { ask.launch(Manifest.permission.POST_NOTIFICATIONS) }
                }
                Main(app)
            }
        }
    }

    override fun onStart() {
        super.onStart()
        app.onVisible()
    }

    override fun onStop() {
        super.onStop()
        app.onHidden()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        takeShared(intent)
    }

    /** Files, links or text from another app's Share button. */
    private fun takeShared(i: Intent?) {
        val uris = when (i?.action) {
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(i, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(i, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            else -> return
        }
        val text = i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.takeIf { it.isNotBlank() && uris.isEmpty() }
        lifecycleScope.launch {
            val sources = withContext(Dispatchers.IO) { Source.from(this@MainActivity.applicationContext, uris, keepOpen = true) }
            if (sources.isNotEmpty() || text != null) app.shared.value = Shared(sources, text)
            if (sources.size < uris.size) Toast.makeText(this@MainActivity, if (sources.isEmpty()) "DropKiwi could not read that" else "${uris.size - sources.size} files could not be read", Toast.LENGTH_LONG).show()
        }
    }
}
