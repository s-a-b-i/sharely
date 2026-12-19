package app.hopdrop.core

import java.security.SecureRandom

/** Device codes: 8 characters without look-alikes. Same rules as the website's src/core/codes.ts. */
object Codes {
    const val ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"
    const val LENGTH = 8
    private const val PREFIX = "hopdrop-v1-"
    private val random = SecureRandom()

    fun new(): String = buildString { repeat(LENGTH) { append(ALPHABET[random.nextInt(ALPHABET.length)]) } }

    /** Accepts what people type, paste or scan: lower case, spaces, dashes or a whole invite link. */
    fun normalize(input: String): String? {
        val fromLink = Regex("[#?&]c=([A-Za-z0-9-]+)").find(input)?.groupValues?.get(1)
        val raw = (fromLink ?: input).uppercase().filterNot { it.isWhitespace() || it == '-' }
        return raw.takeIf { it.length == LENGTH && it.all { c -> c in ALPHABET } }
    }

    fun format(code: String) = if (code.length == LENGTH) "${code.take(4)}-${code.drop(4)}" else code
    fun peerId(code: String) = PREFIX + code.lowercase()
    fun fromPeerId(id: String) = if (id.startsWith(PREFIX)) normalize(id.removePrefix(PREFIX)) else null

    /**
     * What this phone's QR code holds: the website's invite link and a one-time key. Whoever scans it was in front of
     * the screen, so the phone connects without asking. Without a website address only DropKiwi's own scanners read it.
     */
    fun qr(site: String, code: String, key: String) = "${if (site.isBlank()) "hopdrop:" else "$site/"}#c=$code&k=$key"
    fun keyOf(text: String) = Regex("[#?&]k=([A-Za-z0-9]{8,40})").find(text)?.groupValues?.get(1)

    /** The address of the website inside an invite link, so the app learns it from any DropKiwi QR code. */
    fun siteOf(link: String): String? =
        Regex("^(https://[A-Za-z0-9.-]+(?::\\d+)?)(?:/[^#?]*)?#c=").find(link.trim())?.groupValues?.get(1)
}

/** A two-word name made from the code, identical to the one the website would show (src/core/names.ts). */
object Names {
    private val adjectives = listOf(
        "Amber", "Brave", "Bright", "Calm", "Clever", "Coral", "Cosmic", "Crimson", "Daring", "Dusty", "Eager", "Emerald",
        "Fancy", "Frosty", "Gentle", "Golden", "Happy", "Hidden", "Indigo", "Jolly", "Lively", "Lucky", "Lunar", "Mellow",
        "Misty", "Noble", "Olive", "Polar", "Proud", "Quick", "Rapid", "Rosy", "Royal", "Rusty", "Sandy", "Scarlet",
        "Silver", "Sleepy", "Snowy", "Solar", "Sunny", "Swift", "Teal", "Tiny", "Velvet", "Vivid", "Wild", "Witty",
    )
    private val animals = listOf(
        "Badger", "Bear", "Beaver", "Bison", "Cheetah", "Crane", "Dolphin", "Eagle", "Falcon", "Ferret", "Finch", "Fox",
        "Gecko", "Hawk", "Hedgehog", "Heron", "Ibis", "Jaguar", "Koala", "Lemur", "Leopard", "Lion", "Lynx", "Marten",
        "Moose", "Narwhal", "Ocelot", "Orca", "Otter", "Owl", "Panda", "Panther", "Parrot", "Pelican", "Penguin", "Puffin",
        "Quokka", "Rabbit", "Raven", "Robin", "Salmon", "Seal", "Sparrow", "Swan", "Tiger", "Turtle", "Walrus", "Wolf",
    )

    fun of(code: String): String {
        var h = 0x811c9dc5.toInt()
        for (c in code.uppercase()) h = (h xor c.code) * 0x01000193
        val u = h.toLong() and 0xffffffffL
        return "${adjectives[(u % adjectives.size).toInt()]} ${animals[(u / adjectives.size % animals.size).toInt()]}"
    }
}
