package dev.xeroneon.mailx.domain

/** Pure sign-in rules (JVM-tested; no Android dependencies). */
object AuthRules {
    const val DEFAULT_ORIGIN = "https://mail.xeroneon.dev"

    /** Trim trailing slashes; require an http(s) origin with a host. */
    fun normalizeOrigin(raw: String): String? {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isEmpty()) return null
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return null
        val rest = trimmed.substringAfter("://")
        if (rest.isEmpty() || rest.startsWith("/") || rest.any { it.isWhitespace() }) return null
        return trimmed
    }

    /** First validation problem, or null when the form can be submitted. */
    fun validateSignIn(email: String, password: String): String? {
        val trimmed = email.trim()
        if (trimmed.isEmpty()) return "Enter your email address."
        val at = trimmed.indexOf('@')
        if (at <= 0 || at != trimmed.lastIndexOf('@') || at == trimmed.length - 1 || trimmed.any { it.isWhitespace() }) {
            return "Enter a valid email address."
        }
        if (password.isEmpty()) return "Enter your password."
        return null
    }

    fun deviceName(manufacturer: String, model: String): String {
        val joined = listOf(manufacturer.trim(), model.trim()).filter { it.isNotEmpty() }.joinToString(" ")
        return joined.ifBlank { "Android device" }.take(80)
    }
}
