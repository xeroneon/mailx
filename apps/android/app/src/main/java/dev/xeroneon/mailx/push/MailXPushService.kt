package dev.xeroneon.mailx.push

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import dev.xeroneon.mailx.MainActivity
import dev.xeroneon.mailx.MailXApplication
import dev.xeroneon.mailx.data.RegisterPushRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.unifiedpush.android.connector.FailedReason
import org.unifiedpush.android.connector.PushService
import org.unifiedpush.android.connector.UnifiedPush
import org.unifiedpush.android.connector.data.PushEndpoint
import org.unifiedpush.android.connector.data.PushMessage

/**
 * UnifiedPush connector service (M4). The ntfy Android app (or any other
 * UnifiedPush distributor) allocates an endpoint URL, we hand it to the MailX
 * server so new INBOX mail can be pushed, and incoming JSON payloads become
 * local Android notifications.
 */
class MailXPushService : PushService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNewEndpoint(endpoint: PushEndpoint, instance: String) {
        val app = application as MailXApplication
        app.prefs.savePushEndpoint(endpoint.url)
        val token = app.tokens.readToken()
        val origin = app.prefs.origin()
        if (token.isNullOrBlank() || origin.isNullOrBlank()) return
        scope.launch {
            app.api.registerPush(
                origin,
                token,
                RegisterPushRequest(
                    endpoint = endpoint.url,
                    instance = instance,
                    deviceName = Build.MODEL.takeIf { it.isNotBlank() },
                ),
            )
        }
    }

    override fun onMessage(message: PushMessage, instance: String) {
        val raw = message.content.toString(Charsets.UTF_8)
        showNotification(raw)
    }

    override fun onRegistrationFailed(reason: FailedReason, instance: String) {
        Log.w(TAG, "UnifiedPush registration failed: $reason ($instance)")
    }

    override fun onUnregistered(instance: String) {
        val app = application as MailXApplication
        app.prefs.savePushEndpoint(null)
        val token = app.tokens.readToken()
        val origin = app.prefs.origin()
        if (token.isNullOrBlank() || origin.isNullOrBlank()) return
        scope.launch {
            app.api.unregisterPush(origin, token, instance)
        }
    }

    private fun showNotification(raw: String) {
        val parsed = runCatching {
            val obj = Json { ignoreUnknownKeys = true }.parseToJsonElement(raw).jsonObject
            PushPayload(
                title = obj["title"]?.jsonPrimitive?.contentOrNull ?: "New mail",
                message = obj["message"]?.jsonPrimitive?.contentOrNull ?: "",
                messageId = obj["messageId"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
            )
        }.getOrElse {
            PushPayload(title = "New mail", message = raw.take(200), messageId = null)
        }
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        ensureChannel(manager)
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            parsed.messageId?.let { putExtra(MainActivity.EXTRA_MESSAGE_ID, it) }
        }
        val pending = PendingIntent.getActivity(
            this,
            parsed.messageId?.hashCode() ?: NOTIFICATION_ID,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(dev.xeroneon.mailx.R.drawable.ic_stat_mailx)
            .setContentTitle(parsed.title)
            .setContentText(parsed.message)
            .setStyle(Notification.BigTextStyle().bigText(parsed.message))
            .setAutoCancel(true)
            .setContentIntent(pending)
            .setCategory(Notification.CATEGORY_EMAIL)
        val notification = builder.build()
        manager.notify(parsed.messageId?.hashCode() ?: NOTIFICATION_ID, notification)
    }

    private fun ensureChannel(manager: NotificationManager) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(CHANNEL_ID, "New mail", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "New mail arriving in your MailX inbox"
            enableVibration(true)
            setShowBadge(true)
        }
        manager.createNotificationChannel(channel)
    }

    private data class PushPayload(
        val title: String,
        val message: String,
        val messageId: String?,
    )

    companion object {
        const val CHANNEL_ID = "mailx_new_mail"
        private const val NOTIFICATION_ID = 4201
        private const val TAG = "MailXPush"

        /** Ask the UnifiedPush distributor to register this app instance. */
        fun registerWithDistributor(context: Context) {
            runCatching {
                UnifiedPush.tryUseCurrentOrDefaultDistributor(context) { ok ->
                    if (ok) {
                        UnifiedPush.registerApp(context, MailXApplication.PUSH_INSTANCE)
                    } else {
                        Log.w(TAG, "No UnifiedPush distributor available (install/configure ntfy)")
                    }
                }
            }.onFailure { Log.w(TAG, "UnifiedPush register failed", it) }
        }

        /** Remove the app instance from the distributor (sign-out). */
        fun unregisterWithDistributor(context: Context) {
            runCatching {
                UnifiedPush.unregisterApp(context, MailXApplication.PUSH_INSTANCE)
            }.onFailure { Log.w(TAG, "UnifiedPush unregister failed", it) }
        }
    }
}
