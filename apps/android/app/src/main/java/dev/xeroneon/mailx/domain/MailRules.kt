package dev.xeroneon.mailx.domain

import dev.xeroneon.mailx.data.AddressDto
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Pure display rules for mail lists/readers (JVM-tested). */
object MailRules {
    fun senderLabel(from: List<AddressDto>): String {
        val first = from.firstOrNull() ?: return "Unknown sender"
        return first.name.ifBlank { first.email }.ifBlank { "Unknown sender" }
    }

    fun addressLine(list: List<AddressDto>, unknown: String = "Unknown"): String {
        if (list.isEmpty()) return unknown
        return list.joinToString(", ") { addr ->
            if (addr.name.isBlank()) addr.email else "${addr.name} <${addr.email}>"
        }
    }

    fun initials(name: String, fallback: String = "?"): String {
        val parts = name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        return when {
            parts.isEmpty() -> fallback
            parts.size == 1 -> parts[0].take(2).uppercase(Locale.ROOT)
            else -> (parts[0].take(1) + parts[1].take(1)).uppercase(Locale.ROOT)
        }
    }

    /** Parse an ISO-8601 timestamp from the API into epoch millis, or null. */
    fun parseIsoMs(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        return runCatching { Instant.parse(iso).toEpochMilli() }.getOrNull()
    }

    /** "3:42 PM" for today, "Dec 20" otherwise (in the device zone). */
    fun formatShortDate(
        epochMs: Long?,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
        locale: Locale = Locale.getDefault(),
    ): String {
        if (epochMs == null) return ""
        val date = Instant.ofEpochMilli(epochMs).atZone(zone)
        val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        return if (date.toLocalDate() == today) {
            date.format(DateTimeFormatter.ofPattern("h:mm a", locale))
        } else {
            val sameYear = date.year == LocalDate.ofInstant(Instant.ofEpochMilli(nowMs), zone).year
            date.format(DateTimeFormatter.ofPattern(if (sameYear) "MMM d" else "MMM d, yyyy", locale))
        }
    }

    fun formatFullDate(
        epochMs: Long?,
        zone: ZoneId = ZoneId.systemDefault(),
        locale: Locale = Locale.getDefault(),
    ): String {
        if (epochMs == null) return ""
        return Instant.ofEpochMilli(epochMs)
            .atZone(zone)
            .format(DateTimeFormatter.ofPattern("MMM d, yyyy 'at' h:mm a", locale))
    }

    /** Compact folder count label for the drawer. */
    fun folderBadge(unreadCount: Int, totalCount: Int): String {
        return when {
            unreadCount > 0 -> unreadCount.toString()
            totalCount > 0 -> totalCount.toString()
            else -> ""
        }
    }

    /**
     * Closing the composer auto-saves only when there is something to keep:
     * an unchanged existing draft or a completely empty composer just closes.
     */
    fun shouldSaveDraftOnClose(
        existingDraft: Boolean,
        originalTo: String,
        originalCc: String,
        originalSubject: String,
        originalText: String,
        to: String,
        cc: String,
        subject: String,
        text: String,
    ): Boolean {
        val hasContent = to.isNotBlank() || cc.isNotBlank() || subject.isNotBlank() || text.isNotBlank()
        val changed = to != originalTo || cc != originalCc || subject != originalSubject || text != originalText
        return hasContent && !(existingDraft && !changed)
    }
}
