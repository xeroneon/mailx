package dev.xeroneon.mailx.auth

import android.content.Context
import android.content.SharedPreferences

/**
 * Non-secret UI state: the MailX server origin and last email typed.
 * The bearer token itself lives in [TokenStore] (EncryptedSharedPreferences).
 */
class AppPrefs(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("mailx_prefs", Context.MODE_PRIVATE)

    fun origin(): String? = prefs.getString(KEY_ORIGIN, null)?.takeIf { it.isNotBlank() }

    fun saveOrigin(origin: String) {
        prefs.edit().putString(KEY_ORIGIN, origin).apply()
    }

    fun email(): String? = prefs.getString(KEY_EMAIL, null)?.takeIf { it.isNotBlank() }

    fun saveEmail(email: String) {
        prefs.edit().putString(KEY_EMAIL, email).apply()
    }

    fun pushEndpoint(): String? = prefs.getString(KEY_PUSH_ENDPOINT, null)?.takeIf { it.isNotBlank() }

    fun savePushEndpoint(endpoint: String?) {
        prefs.edit().apply {
            if (endpoint.isNullOrBlank()) remove(KEY_PUSH_ENDPOINT) else putString(KEY_PUSH_ENDPOINT, endpoint)
        }.apply()
    }

    fun activeAccountId(): String? = prefs.getString(KEY_ACTIVE_ACCOUNT, null)?.takeIf { it.isNotBlank() }

    fun saveActiveAccountId(accountId: String?) {
        prefs.edit().apply {
            if (accountId.isNullOrBlank()) remove(KEY_ACTIVE_ACCOUNT) else putString(KEY_ACTIVE_ACCOUNT, accountId)
        }.apply()
    }

    fun theme(): String = prefs.getString(KEY_THEME, null)?.takeIf { it.isNotBlank() } ?: "system"

    fun saveTheme(theme: String) {
        prefs.edit().putString(KEY_THEME, theme).apply()
    }

    fun dynamicAccent(): Boolean = prefs.getBoolean(KEY_DYNAMIC_ACCENT, true)

    fun saveDynamicAccent(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_DYNAMIC_ACCENT, enabled).apply()
    }

    private companion object {
        const val KEY_ORIGIN = "server_origin"
        const val KEY_EMAIL = "account_email"
        const val KEY_PUSH_ENDPOINT = "push_endpoint"
        const val KEY_ACTIVE_ACCOUNT = "active_account_id"
        const val KEY_THEME = "theme"
        const val KEY_DYNAMIC_ACCENT = "dynamic_accent"
    }
}
