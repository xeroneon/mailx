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

    private companion object {
        const val KEY_ORIGIN = "server_origin"
        const val KEY_EMAIL = "account_email"
    }
}
