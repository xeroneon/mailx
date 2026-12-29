package dev.xeroneon.mailx

import android.Manifest
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import dev.xeroneon.mailx.ui.MailXApp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
        )
        val app = application as MailXApplication
        handleIntent(intent)
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATIONS)
        }
        setContent { MailXApp(app) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        if (intent == null || !intent.hasExtra(EXTRA_MESSAGE_ID)) return
        val app = application as MailXApplication
        val messageId = intent.getStringExtra(EXTRA_MESSAGE_ID)?.takeIf { it.isNotBlank() }
        if (messageId != null) app.pendingPushMessageId = messageId
        val manager = getSystemService(NotificationManager::class.java)
        manager?.cancelAll()
    }

    companion object {
        const val EXTRA_MESSAGE_ID = "mailx_message_id"
        private const val REQUEST_NOTIFICATIONS = 9101
    }
}
