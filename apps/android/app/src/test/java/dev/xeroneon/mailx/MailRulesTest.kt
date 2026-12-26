package dev.xeroneon.mailx

import dev.xeroneon.mailx.data.AddressDto
import dev.xeroneon.mailx.domain.MailRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.Locale

class MailRulesTest {
    private val zone = ZoneId.of("America/Los_Angeles")
    private val locale = Locale.US

    private fun ms(y: Int, m: Int, d: Int, h: Int, min: Int): Long =
        ZonedDateTime.of(y, m, d, h, min, 0, 0, zone).toInstant().toEpochMilli()

    @Test
    fun senderLabelPrefersNameThenEmail() {
        assertEquals("Clinic", MailRules.senderLabel(listOf(AddressDto("Clinic", "noreply@clinic.example.com"))))
        assertEquals("bare@example.com", MailRules.senderLabel(listOf(AddressDto("", "bare@example.com"))))
        assertEquals("Unknown sender", MailRules.senderLabel(emptyList()))
    }

    @Test
    fun addressLineFormatsNamedAndBareAddresses() {
        val list = listOf(
            AddressDto("Xeroneon", "xeroneon@xeroneon.dev"),
            AddressDto("", "other@example.com"),
        )
        assertEquals("Xeroneon <xeroneon@xeroneon.dev>, other@example.com", MailRules.addressLine(list))
        assertEquals("Unknown", MailRules.addressLine(emptyList()))
    }

    @Test
    fun initialsFromNames() {
        assertEquals("XE", MailRules.initials("Xeroneon"))
        assertEquals("JD", MailRules.initials("Jane Doe"))
        assertEquals("?", MailRules.initials("   "))
    }

    @Test
    fun parsesIsoTimestamps() {
        assertEquals(1_798_228_800_000L, MailRules.parseIsoMs("2026-12-25T20:00:00.000Z") ?: -1L)
        assertNull(MailRules.parseIsoMs("not-a-date"))
        assertNull(MailRules.parseIsoMs(null))
    }

    @Test
    fun shortDateIsTimeForTodayAndMonthDayOtherwise() {
        val now = ms(2026, 12, 25, 12, 0)
        assertEquals("9:30 AM", MailRules.formatShortDate(ms(2026, 12, 25, 9, 30), now, zone, locale))
        assertEquals("Dec 20", MailRules.formatShortDate(ms(2026, 12, 20, 9, 30), now, zone, locale))
        assertEquals("Dec 20, 2025", MailRules.formatShortDate(ms(2025, 12, 20, 9, 30), now, zone, locale))
        assertEquals("", MailRules.formatShortDate(null, now, zone, locale))
    }

    @Test
    fun fullDateAndFolderBadge() {
        assertEquals("Dec 25, 2026 at 9:30 AM", MailRules.formatFullDate(ms(2026, 12, 25, 9, 30), zone, locale))
        assertEquals("4", MailRules.folderBadge(4, 128))
        assertEquals("12", MailRules.folderBadge(0, 12))
        assertEquals("", MailRules.folderBadge(0, 0))
    }

    @Test
    fun autoSaveDecisionOnComposerClose() {
        // New composer with content saves; empty composer just closes.
        assertTrue(
            MailRules.shouldSaveDraftOnClose(
                existingDraft = false,
                originalTo = "", originalCc = "", originalSubject = "", originalText = "",
                to = "a@example.com", cc = "", subject = "Hi", text = "Body",
            ),
        )
        assertFalse(
            MailRules.shouldSaveDraftOnClose(
                existingDraft = false,
                originalTo = "", originalCc = "", originalSubject = "", originalText = "",
                to = "  ", cc = "", subject = "", text = " ",
            ),
        )
        // Unchanged existing draft closes without a new IMAP write.
        assertFalse(
            MailRules.shouldSaveDraftOnClose(
                existingDraft = true,
                originalTo = "a@example.com", originalCc = "", originalSubject = "Hi", originalText = "Body",
                to = "a@example.com", cc = "", subject = "Hi", text = "Body",
            ),
        )
        // Edited existing draft saves.
        assertTrue(
            MailRules.shouldSaveDraftOnClose(
                existingDraft = true,
                originalTo = "a@example.com", originalCc = "", originalSubject = "Hi", originalText = "Body",
                to = "a@example.com", cc = "", subject = "Hi", text = "Body edited",
            ),
        )
    }
}
