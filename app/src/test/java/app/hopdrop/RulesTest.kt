package app.hopdrop

import app.hopdrop.core.Codes
import app.hopdrop.core.Format
import app.hopdrop.core.Names
import app.hopdrop.core.cleanSite
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The rules both sides have to agree on. The expected values come from running the website's own code. */
class RulesTest {
    @Test fun codes() {
        repeat(200) { assertEquals(8, Codes.normalize(Codes.new())?.length) }
        assertEquals("K7QM2XPA", Codes.normalize(" k7qm-2xpa "))
        assertEquals("K7QM2XPA", Codes.normalize("https://hopdrop.example/#c=K7QM2XPA"))
        assertNull(Codes.normalize("K7QM2XP"))
        assertNull(Codes.normalize("K7QM2XP0"))
        assertEquals("K7QM2XPA", Codes.fromPeerId(Codes.peerId("K7QM2XPA")))
        assertNull(Codes.fromPeerId("somebody-else"))
    }

    @Test fun qr() {
        val link = Codes.qr("https://hopdrop.example", "K7QM2XPA")
        assertEquals("https://hopdrop.example/#c=K7QM2XPA", link)
        // Codes from version 1.8 and older carry a one-time key behind the code.
        for (text in listOf(link, Codes.qr("", "K7QM2XPA"), "$link&k=abc123def456")) assertEquals("K7QM2XPA", Codes.normalize(text))
    }

    @Test fun places() {
        // Berlin to Munich: 504 km, a little west of south.
        val w = app.hopdrop.core.Place(52.52, 13.405).to(app.hopdrop.core.Place(48.137, 11.575))
        assertEquals(504.0, w.km, 2.0)
        assertEquals(195.6, w.deg, 2.0)
        assertEquals("Within 150 m", app.hopdrop.core.Place(52.52, 13.405).to(app.hopdrop.core.Place(52.5205, 13.405)).text)
    }

    @Test fun names() {
        WEB_NAMES.forEach { (code, name) -> assertEquals(name, Names.of(code)) }
    }

    @Test fun paths() {
        assertEquals(listOf("a", "b", "c"), Format.safePath("../a//b/../c/."))
        assertEquals("a_b_.txt", Format.safeSegment("a/b?.txt"))
        assertEquals("_CON.txt", Format.safeSegment("CON.txt"))
        assertEquals("file", Format.safeSegment(".."))
        assertTrue(Format.safeSegment("x".repeat(300) + ".jpeg").let { it.length == 120 && it.endsWith(".jpeg") })
    }

    @Test fun sites() {
        assertEquals("https://hopdrop.example", Codes.siteOf("https://hopdrop.example/#c=K7QM2XPA"))
        assertEquals("https://hopdrop.example", Codes.siteOf("https://hopdrop.example/app#c=K7QM2XPA"))
        assertNull(Codes.siteOf("http://hopdrop.example/#c=K7QM2XPA"))
        assertNull(Codes.siteOf("https://hopdrop.example/"))
        assertTrue(app.hopdrop.core.isOldSite("https://share-ly.netlify.app/"))
        assertFalse(app.hopdrop.core.isOldSite(app.hopdrop.core.DEFAULT_SITE))
        assertEquals("https://hopdrop.example", cleanSite(" Hopdrop.example/app "))
        assertNull(cleanSite("not a site"))
    }

    private companion object {
        val WEB_NAMES = mapOf<String, String>("K7QM2XPA" to "Clever Heron", "23456789" to "Frosty Moose", "ZZZZZZZZ" to "Lucky Turtle", "B4RT9KME" to "Witty Cheetah", "Q2ZN7HWD" to "Gentle Robin", "ABCDEFGH" to "Vivid Penguin")
    }
}
