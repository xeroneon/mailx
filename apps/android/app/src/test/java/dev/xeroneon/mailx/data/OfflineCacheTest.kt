package dev.xeroneon.mailx.data

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.file.Files

class OfflineCacheTest {
    private lateinit var file: File

    @Before
    fun setUp() {
        file = Files.createTempFile("mailx-offline-", ".json").toFile()
        file.delete()
    }

    @After
    fun tearDown() {
        file.delete()
    }

    @Test
    fun roundTripsMailboxAndSearchesCachedSummariesAndBodies() {
        val cache = OfflineCache(file)
        val user = UserDto("usr_1", "owner@example.com", "Owner", "admin", "2026-12-29T18:00:00.000Z")
        val session = SessionDto("ses_1", "device", "Pixel", "2026-12-29T18:00:00.000Z", "2026-12-29T18:05:00.000Z", "2027-01-28T18:00:00.000Z")
        cache.putMe(MeData(user, session))
        cache.putAccounts(listOf(AccountDto(id = "acc_1", email = "owner@example.com")))
        cache.putFolders("acc_1", listOf(FolderDto(id = "fld_1", name = "INBOX", path = "INBOX", role = "inbox")))
        val summary = MessageSummaryDto(
            id = "msg_1",
            folderId = "fld_1",
            subject = "Invoice unicorn",
            from = listOf(AddressDto("Alice", "alice@example.com")),
            date = "2026-12-29T17:00:00.000Z",
            snippet = "Please review",
        )
        cache.putMessages("fld_1", listOf(summary), 1)
        cache.putDetail(
            MessageDetailDto(
                id = "msg_1",
                folderId = "fld_1",
                subject = "Invoice unicorn",
                bodyText = "A dragon appears in the attachment.",
                attachments = listOf(AttachmentDto("att_1", "receipt.pdf", "application/pdf", 123)),
            ),
        )

        // Fresh instance simulates app restart/offline boot from disk.
        val reloaded = OfflineCache(file)
        assertNotNull(reloaded.getMe())
        assertEquals(1, reloaded.getAccounts().size)
        assertEquals("INBOX", reloaded.getFolders("acc_1")?.single()?.path)
        assertEquals(1, reloaded.getMessages("fld_1")?.items?.size)
        assertEquals("A dragon appears in the attachment.", reloaded.getDetail("msg_1")?.bodyText)
        assertEquals(1, reloaded.search("unicorn").size)
        assertEquals(1, reloaded.search("dragon").size)
        assertEquals(1, reloaded.search("unicorn dragon").size)
        assertEquals(1, reloaded.search("receipt.pdf").size)
        assertTrue(reloaded.search("missing-term").isEmpty())

        reloaded.clear()
        assertFalse(file.exists())
        assertTrue(OfflineCache(file).getAccounts().isEmpty())
        assertNull(OfflineCache(file).getDetail("msg_1"))
    }

    @Test
    fun capsCachedDetailsToMostRecentEighty() {
        val cache = OfflineCache(file)
        for (index in 0 until 90) {
            cache.putDetail(MessageDetailDto(id = "msg_$index", subject = "S$index"))
        }
        val snapshot = OfflineCache(file).loadSnapshot()
        assertEquals(80, snapshot.details.size)
        assertNull(snapshot.details["msg_0"])
        assertNull(snapshot.details["msg_9"])
        assertNotNull(snapshot.details["msg_10"])
        assertNotNull(snapshot.details["msg_89"])
    }
}
