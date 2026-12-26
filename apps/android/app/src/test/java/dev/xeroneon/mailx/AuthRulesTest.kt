package dev.xeroneon.mailx.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AuthRulesTest {
    @Test
    fun normalizesValidOrigins() {
        assertEquals("https://mail.xeroneon.dev", AuthRules.normalizeOrigin("  https://mail.xeroneon.dev/  "))
        assertEquals("http://192.168.1.111:3300", AuthRules.normalizeOrigin("http://192.168.1.111:3300/"))
    }

    @Test
    fun rejectsOriginsWithoutHttpSchemeOrHost() {
        assertNull(AuthRules.normalizeOrigin(""))
        assertNull(AuthRules.normalizeOrigin("mail.xeroneon.dev"))
        assertNull(AuthRules.normalizeOrigin("https://"))
        assertNull(AuthRules.normalizeOrigin("https:///path"))
        assertNull(AuthRules.normalizeOrigin("https://bad host"))
    }

    @Test
    fun validatesSignInInputs() {
        assertNull(AuthRules.validateSignIn("xeroneon@xeroneon.dev", "secret"))
        assertEquals("Enter your email address.", AuthRules.validateSignIn("   ", "secret"))
        assertEquals("Enter a valid email address.", AuthRules.validateSignIn("nope", "secret"))
        assertEquals("Enter a valid email address.", AuthRules.validateSignIn("a@", "secret"))
        assertEquals("Enter a valid email address.", AuthRules.validateSignIn("a b@c.com", "secret"))
        assertEquals("Enter your password.", AuthRules.validateSignIn("a@b.com", ""))
    }

    @Test
    fun buildsDeviceName() {
        assertEquals("Google Pixel 8", AuthRules.deviceName("Google", "Pixel 8"))
        assertEquals("Android device", AuthRules.deviceName("", ""))
    }
}
