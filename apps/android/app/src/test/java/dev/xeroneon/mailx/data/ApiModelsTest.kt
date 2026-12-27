package dev.xeroneon.mailx.data

import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ApiModelsTest {

    @Test
    fun loginRequestAlwaysEncodesDeviceClient() {
        val encoded = ApiJson.encodeToString(
            LoginRequest.serializer(),
            LoginRequest("xeroneon@xeroneon.dev", "secret", "device", "Google Pixel 9"),
        )
        assertTrue(encoded, encoded.contains("\"client\":\"device\""))
        assertTrue(encoded, encoded.contains("\"deviceName\":\"Google Pixel 9\""))
    }

    @Test
    fun authResponseDecodesDeviceToken() {
        val json = """
            {"ok":true,"data":{
              "user":{"id":"usr_1","email":"xeroneon@xeroneon.dev","displayName":"Xeroneon","role":"admin","createdAt":"2026-12-26T05:48:15.778Z"},
              "session":{"id":"ses_1","kind":"device","deviceName":"Google Pixel 9","createdAt":"2026-12-26T06:00:00.000Z","lastUsedAt":"2026-12-26T06:00:00.000Z","expiresAt":"2027-01-25T06:00:00.000Z"},
              "token":"mxs_test-token"
            }}
        """.trimIndent()
        val root = ApiJson.parseToJsonElement(json).jsonObject
        val data = ApiJson.decodeFromJsonElement(AuthData.serializer(), root["data"]!!)
        assertEquals("device", data.session.kind)
        assertEquals("mxs_test-token", data.token)
    }

    @Test
    fun markReadEncodesExplicitDefaultTrue() {
        val encoded = ApiJson.encodeToString(ReadRequest.serializer(), ReadRequest())
        assertTrue(encoded, encoded.contains("\"read\":true"))
    }

    @Test
    fun settingsAndContactsDecodeAndUpdateEncodesOnlyProvidedFields() {
        val settings = ApiJson.decodeFromString(
            UserSettingsData.serializer(),
            """{"settings":{"signature":"— Sent from MailX","theme":"light"}}""",
        )
        assertEquals("— Sent from MailX", settings.settings.signature)
        assertEquals("light", settings.settings.theme)

        val encoded = ApiJson.encodeToString(
            UpdateSettingsRequest.serializer(),
            UpdateSettingsRequest(theme = "dark"),
        )
        assertTrue(encoded, encoded.contains("\"theme\":\"dark\""))
        assertTrue(encoded, !encoded.contains("signature"))

        val contacts = ApiJson.decodeFromString(
            ContactsData.serializer(),
            """{"contacts":[{"name":"Alice","email":"alice@example.com","count":3}]}""",
        )
        assertEquals("alice@example.com", contacts.contacts.single().email)
        assertEquals(3, contacts.contacts.single().count)
    }

    @Test
    fun m6TokensTemplatesAndSnoozeDecode() {
        val tokenData = ApiJson.decodeFromString(
            CreateTokenData.serializer(),
            """{"token":{"id":"tok_1","name":"CLI","prefix":"mxp_abc","createdAt":"2026-12-27T18:00:00.000Z","lastUsedAt":null,"revokedAt":null},"plainToken":"mxp_abc_secret"}""",
        )
        assertEquals("mxp_abc_secret", tokenData.plainToken)
        assertEquals("CLI", tokenData.token.name)

        val templates = ApiJson.decodeFromString(
            TemplatesData.serializer(),
            """{"templates":[{"id":"tpl_1","name":"Follow up","subject":"Hi","body":"Body","createdAt":"2026-12-27T18:00:00.000Z","updatedAt":"2026-12-27T18:00:00.000Z"}]}""",
        )
        assertEquals("Follow up", templates.templates.single().name)

        val snooze = ApiJson.decodeFromString(
            SnoozeResult.serializer(),
            """{"snoozed":true,"snoozeUntil":"2026-12-27T19:00:00.000Z"}""",
        )
        assertEquals("2026-12-27T19:00:00.000Z", snooze.snoozeUntil)

        val encoded = ApiJson.encodeToString(CreateTemplateRequest.serializer(), CreateTemplateRequest("Weekly", null, "Hello"))
        assertTrue(encoded, encoded.contains("\"name\":\"Weekly\""))
        assertTrue(encoded, !encoded.contains("subject"))
    }

    @Test
    fun m7PaginationAttachmentsAndImportModels() {
        val page = ApiJson.decodeFromString(
            MessagesData.serializer(),
            """{"items":[],"total":182,"nextCursor":"1767000000000:42"}""",
        )
        assertEquals("1767000000000:42", page.nextCursor)

        val upload = ApiJson.decodeFromString(
            UploadData.serializer(),
            """{"upload":{"id":"upl_1","filename":"report.pdf","contentType":"application/pdf","sizeBytes":1234,"createdAt":"2026-12-27T18:00:00.000Z"}}""",
        )
        assertEquals("report.pdf", upload.upload.filename)

        val send = ApiJson.encodeToString(
            SendMessageRequest.serializer(),
            SendMessageRequest(
                accountId = "acc_1",
                to = "a@example.com",
                text = "Hello",
                attachments = listOf(UploadRef("upl_1")),
            ),
        )
        assertTrue(send, send.contains("\"attachments\":[{\"uploadId\":\"upl_1\"}]"))

        val patch = ApiJson.encodeToString(
            UpdateTemplateRequest.serializer(),
            UpdateTemplateRequest(name = "Updated", subject = "", body = "Body"),
        )
        assertTrue(patch, patch.contains("\"subject\":\"\""))
        assertTrue(patch, !patch.contains("null"))

        val importResult = ApiJson.decodeFromString(
            ImportDataResult.serializer(),
            """{"settingsUpdated":true,"templatesImported":2}""",
        )
        assertEquals(2, importResult.templatesImported)
    }

    @Test
    fun m8TokenScopeExpiryAndSessionsModels() {
        val tokens = ApiJson.decodeFromString(
            TokensData.serializer(),
            """{"tokens":[{"id":"tok_1","name":"Script","prefix":"mxp_abc","scope":"read_only","createdAt":"2026-12-28T18:00:00.000Z","lastUsedAt":null,"expiresAt":"2027-01-27T18:00:00.000Z","revokedAt":null}]}""",
        )
        assertEquals("read_only", tokens.tokens.single().scope)
        assertEquals("2027-01-27T18:00:00.000Z", tokens.tokens.single().expiresAt)

        val request = ApiJson.encodeToString(
            CreateTokenRequest.serializer(),
            CreateTokenRequest("Script", "read_only", 30),
        )
        assertTrue(request, request.contains("\"scope\":\"read_only\""))
        assertTrue(request, request.contains("\"expiresInDays\":30"))

        val sessions = ApiJson.decodeFromString(
            SessionsData.serializer(),
            """{"sessions":[{"id":"ses_1","kind":"device","deviceName":"Pixel 9","createdAt":"2026-12-28T18:00:00.000Z","lastUsedAt":"2026-12-28T18:05:00.000Z","expiresAt":"2027-01-27T18:00:00.000Z","current":false}]}""",
        )
        assertEquals("Pixel 9", sessions.sessions.single().deviceName)
        assertEquals(false, sessions.sessions.single().current)
    }

    @Test
    fun m9SnoozeUntilAndUnsnoozeModels() {
        val untilOnly = ApiJson.encodeToString(
            SnoozeRequest.serializer(),
            SnoozeRequest(until = "2026-12-30T09:00:00.000Z"),
        )
        assertTrue(untilOnly, untilOnly.contains("\"until\":\"2026-12-30T09:00:00.000Z\""))
        assertTrue(untilOnly, !untilOnly.contains("\"minutes\""))

        val minutesOnly = ApiJson.encodeToString(
            SnoozeRequest.serializer(),
            SnoozeRequest(minutes = 60),
        )
        assertTrue(minutesOnly, minutesOnly.contains("\"minutes\":60"))
        assertTrue(minutesOnly, !minutesOnly.contains("\"until\""))

        val unsnoozed = ApiJson.decodeFromString(
            UnsnoozeResult.serializer(),
            """{"returned":true,"folderId":"fld_inbox"}""",
        )
        assertEquals(true, unsnoozed.returned)
        assertEquals("fld_inbox", unsnoozed.folderId)
    }

    @Test
    fun m10LoginRequestEncodesTwoFactorFields() {
        val withTotp = ApiJson.encodeToString(
            LoginRequest.serializer(),
            LoginRequest(
                "xeroneon@xeroneon.dev",
                "secret",
                "device",
                "Google Pixel 9",
                totp = "123456",
            ),
        )
        assertTrue(withTotp, withTotp.contains("\"totp\":\"123456\""))
        assertTrue(withTotp, !withTotp.contains("\"recoveryCode\""))

        val withRecovery = ApiJson.encodeToString(
            LoginRequest.serializer(),
            LoginRequest(
                "xeroneon@xeroneon.dev",
                "secret",
                "device",
                "Google Pixel 9",
                recoveryCode = "ABCD-EFGH",
            ),
        )
        assertTrue(withRecovery, withRecovery.contains("\"recoveryCode\":\"ABCD-EFGH\""))
        assertTrue(withRecovery, !withRecovery.contains("\"totp\""))
    }
}
