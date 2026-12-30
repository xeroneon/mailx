package dev.xeroneon.mailx.ui

import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.mailx.MailXApplication
import dev.xeroneon.mailx.push.MailXPushService
import dev.xeroneon.mailx.ui.components.LogoMark
import dev.xeroneon.mailx.ui.screens.AuthScreen
import dev.xeroneon.mailx.ui.screens.ComposeScreen
import dev.xeroneon.mailx.ui.screens.ConnectScreen
import dev.xeroneon.mailx.ui.screens.MailScreen
import dev.xeroneon.mailx.ui.screens.SettingsScreen
import dev.xeroneon.mailx.ui.theme.LocalMx
import dev.xeroneon.mailx.ui.theme.MxDisplay
import dev.xeroneon.mailx.ui.theme.MxMono
import dev.xeroneon.mailx.ui.theme.MxPaper
import dev.xeroneon.mailx.ui.theme.MailXTheme

@Composable
fun MailXApp(app: MailXApplication) {
    val controller = remember { MailXController(app) }
    val theme = controller.themePreview
        ?: controller.userSettings?.theme?.takeIf { it == "dark" || it == "light" }
        ?: controller.themePreference
    MailXTheme(theme = theme, dynamicAccent = controller.dynamicAccent) {
        val colors = LocalMx.current
        val context = LocalContext.current
        val activity = context as? ComponentActivity
        SideEffect {
            if (activity != null) {
                val clear = android.graphics.Color.TRANSPARENT
                val statusStyle = if (colors.dark) {
                    SystemBarStyle.dark(clear)
                } else {
                    SystemBarStyle.light(clear, clear)
                }
                val navStyle = if (colors.dark) {
                    SystemBarStyle.dark(clear)
                } else {
                    SystemBarStyle.light(clear, clear)
                }
                activity.enableEdgeToEdge(statusBarStyle = statusStyle, navigationBarStyle = navStyle)
            }
        }
        LaunchedEffect(Unit) { controller.start() }
        LaunchedEffect(controller.boot) {
            if (controller.boot == Boot.SignedIn) {
                // Must be the Activity context: UnifiedPush opens the OS
                // distributor picker via an Activity when none is saved.
                MailXPushService.registerWithDistributor(context)
                controller.refreshPushSettingsAsync()
                app.pendingPushMessageId?.let { id ->
                    app.pendingPushMessageId = null
                    controller.openMessageAsync(id)
                }
            }
        }
        LaunchedEffect(app.pushRefreshTick) {
            if (controller.boot == Boot.SignedIn && app.pushRefreshTick > 0) {
                controller.refreshPushSettingsAsync()
            }
        }
        LaunchedEffect(app.pendingPushMessageId) {
            val id = app.pendingPushMessageId
            if (controller.boot == Boot.SignedIn && id != null) {
                app.pendingPushMessageId = null
                controller.openMessageAsync(id)
            }
        }
        Surface(modifier = Modifier.fillMaxSize(), color = colors.bg) {
            when (controller.boot) {
                Boot.Checking -> SplashScreen()
                Boot.SignedOut -> AuthScreen(controller)
                Boot.SignedIn -> {
                    val draft = controller.composer
                    when {
                        controller.addingAccount -> ConnectScreen(controller)
                        controller.showSettings -> SettingsScreen(controller)
                        draft != null -> ComposeScreen(controller, draft)
                        controller.account == null -> ConnectScreen(controller)
                        else -> MailScreen(controller)
                    }
                }
            }
        }
    }
}

@Composable
private fun SplashScreen() {
    val colors = LocalMx.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        LogoMark(size = 72.dp)
        Spacer(Modifier.height(16.dp))
        Text(
            "MAILX",
            color = colors.text,
            fontFamily = MxDisplay,
            fontSize = 38.sp,
            lineHeight = 40.sp,
            letterSpacing = 0.8.sp,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            "CHECKING SESSION…",
            color = colors.textSubtle,
            fontFamily = MxMono,
            fontSize = 9.sp,
            letterSpacing = 1.2.sp,
            textAlign = TextAlign.Center,
        )
    }
}
