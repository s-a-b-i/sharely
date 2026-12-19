package app.hopdrop.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.background
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.hopdrop.core.Device
import app.hopdrop.core.Engine
import app.hopdrop.core.Link
import app.hopdrop.core.UiState

/** What a button on this screen opens in a sheet. */
private enum class Ask { Rename, Remove, RemoveGone }

/** All saved devices with what is going on with each, to add, rename and remove them, and new ones on the same Wi-Fi. */
@Composable
fun DevicesScreen(state: UiState, engine: Engine, onAdd: () -> Unit) {
    var ask by rememberSaveable { mutableStateOf<Ask?>(null) }
    var code by rememberSaveable { mutableStateOf("") }
    val close = { ask = null }
    val gone = state.paired.filter { it.link == Link.Offline }
    val linked = state.paired.count { it.linked }
    fun open(what: Ask, d: Device) {
        code = d.code
        ask = what
    }
    Box(Modifier.fillMaxSize().background(C.page).statusBarsPadding().navigationBarsPadding(), contentAlignment = Alignment.TopCenter) {
        LazyColumn(Modifier.widthIn(max = 620.dp).fillMaxSize(), contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 10.dp, bottom = BAR_SPACE + 10.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item(key = "title") {
                Row(Modifier.padding(start = 4.dp).heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Devices", Modifier.weight(1f), style = Type.Title, color = C.text)
                    if (state.paired.isNotEmpty()) Text("$linked of ${state.paired.size} connected", Modifier.padding(end = 6.dp), style = Type.Small, color = C.muted)
                }
            }
            item(key = "add") { Pill("Add a device", Modifier.fillMaxWidth().padding(bottom = 4.dp), Icons.Plus, onClick = onAdd) }
            if (state.paired.isEmpty()) item(key = "none") {
                Column(Modifier.fillMaxWidth().padding(top = 44.dp, bottom = 20.dp, start = 24.dp, end = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Badge(Icons.Devices, 40.dp, C.muted)
                    Text("No devices yet", Modifier.padding(top = 18.dp), style = Type.Heading, color = C.text)
                    Text("Open DropKiwi on your other phone or computer and add it here. The other device has to accept once.", Modifier.padding(top = 6.dp), style = Type.Body, color = C.muted, textAlign = TextAlign.Center)
                }
            }
            items(state.paired.sortedBy { it.link.ordinal }, key = { it.code }) { d ->
                Row(Modifier.animateItem().fillMaxWidth().raised(C.surface, C.edge, 28.dp, 5.dp).padding(start = 18.dp, end = 12.dp, top = 13.dp, bottom = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(deviceIcon(d.platform), null, Modifier.size(25.dp), if (d.linked) C.accent else C.muted)
                    Column(Modifier.weight(1f).padding(start = 15.dp, end = 8.dp)) {
                        Text(d.label, style = Type.Item, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            d.status(state.me), style = Type.Small,
                            color = when (d.link) { Link.Connected -> C.ok; Link.Asked, Link.Blocked -> C.warn; else -> C.muted },
                        )
                    }
                    RoundButton(Icons.Edit, "Rename ${d.label}", back = C.surface, size = 42.dp, edge = C.edge) { open(Ask.Rename, d) }
                    Box(Modifier.size(8.dp))
                    RoundButton(Icons.Trash, "Remove ${d.label}", back = C.surface, size = 42.dp, edge = C.edge) { open(Ask.Remove, d) }
                }
            }
            if (gone.size > 1) item(key = "gone") { LinkText("Remove all ${gone.size} offline devices", color = C.bad) { ask = Ask.RemoveGone } }
            if (state.nearby.isNotEmpty()) {
                item(key = "near") { Text("On this Wi-Fi", Modifier.padding(start = 6.dp, top = 14.dp), style = Type.Heading, color = C.text) }
                items(state.nearby, key = { "near-${it.code}" }) { n ->
                    Row(Modifier.animateItem().fillMaxWidth().raised(C.surface, C.edge, 28.dp, 5.dp).padding(start = 18.dp, end = 12.dp, top = 13.dp, bottom = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(deviceIcon(n.platform), null, Modifier.size(25.dp), C.accent)
                        Column(Modifier.weight(1f).padding(start = 15.dp, end = 8.dp)) {
                            Text(n.name, style = Type.Item, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(n.platform, style = Type.Small, color = C.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Pill("Connect", height = 44.dp) { engine.addDevice(n.code) }
                    }
                }
            }
        }
    }
    val d = state.paired.find { it.code == code }
    when {
        ask == Ask.Rename && d != null -> DeviceName(d, engine, close)
        ask == Ask.Remove && d != null -> Sure("Remove ${d.label}?", "It disappears from this list, and this phone from its list. You can add it again later.", close) { engine.removeDevice(d.code) }
        ask == Ask.RemoveGone -> Sure("Remove ${gone.size} offline devices?", "They disappear from this list. You can add them again later.", close) { gone.forEach { engine.removeDevice(it.code) } }
    }
}

@Composable
private fun Sure(title: String, text: String, close: () -> Unit, remove: () -> Unit) = Sheet(close) {
    Text(title, style = Type.Heading, color = C.text)
    Text(text, Modifier.padding(top = 6.dp, bottom = 20.dp), style = Type.Body, color = C.muted)
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Pill("Keep", Modifier.weight(1f), look = Look.Soft, onClick = close)
        Pill("Remove", Modifier.weight(1f)) {
            remove()
            close()
        }
    }
}
