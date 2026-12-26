package dev.xeroneon.mailx

import android.app.Application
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

    override fun onCreate() {
        super.onCreate()
        prefs = AppPrefs(this)
        tokens = TokenStore(this)
        api = ApiClient()
    }
}
