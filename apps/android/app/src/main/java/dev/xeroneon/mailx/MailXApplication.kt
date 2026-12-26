package dev.xeroneon.mailx

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.xeroneon.mailx.auth.AppPrefs
import dev.xeroneon.mailx.auth.TokenStore
import dev.xeroneon.mailx.data.ApiClient

class MailXApplication : Application() {
    lateinit var prefs: AppPrefs
        private set
    lateinit var tokens: TokenStore
        private set
    lateinit var api: ApiClient
        private set

    /** Deep-link target from a tapped push notification, consumed by MailXApp. */
    var pendingPushMessageId by mutableStateOf<String?>(null)

    override fun onCreate() {
        super.onCreate()
        prefs = AppPrefs(this)
        tokens = TokenStore(this)
        api = ApiClient()
    }

    companion object {
        const val PUSH_INSTANCE = "mailx"
    }
}
