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
}
