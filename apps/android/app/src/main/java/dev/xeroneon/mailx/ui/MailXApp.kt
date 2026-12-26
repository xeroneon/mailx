package dev.xeroneon.mailx.ui

import android.os.Build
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.mailx.MailXApplication
import dev.xeroneon.mailx.data.ApiResult
import dev.xeroneon.mailx.data.MeData
import dev.xeroneon.mailx.domain.AuthRules
import dev.xeroneon.mailx.ui.components.LogoMark
import dev.xeroneon.mailx.ui.screens.AuthScreen
import dev.xeroneon.mailx.ui.screens.HomeScreen
import dev.xeroneon.mailx.ui.theme.LocalMx
import dev.xeroneon.mailx.ui.theme.MailXTheme
import kotlinx.coroutines.launch

@Composable
fun MailXApp(app: MailXApplication) {
    MailXTheme {
        val colors = LocalMx.current
        val scope = rememberCoroutineScope()
        var checking by remember { mutableStateOf(true) }
        var me by remember { mutableStateOf<MeData?>(null) }
        var busy by remember { mutableStateOf(false) }
        var error by remember { mutableStateOf<String?>(null) }

        LaunchedEffect(Unit) {
            val origin = app.prefs.origin()
            val token = app.tokens.readToken()
            if (origin != null && token != null) {
                when (val res = app.api.me(origin, token)) {
                    is ApiResult.Ok -> me = res.value
                    is ApiResult.Err -> app.tokens.clear()
                }
            }
            checking = false
        }

        Surface(modifier = Modifier.fillMaxSize(), color = colors.bg) {
            val current = me
            when {
                checking -> SplashScreen()
                current != null -> HomeScreen(
                    me = current,
                    busy = busy,
                    error = error,
                    onSignOut = {
                        val origin = app.prefs.origin()
                        val token = app.tokens.readToken()
                        if (!busy) {
                            scope.launch {
                                busy = true
                                error = null
                                if (origin != null && token != null) {
                                    app.api.logout(origin, token)
                                }
                                app.tokens.clear()
                                me = null
                                busy = false
                            }
                        }
                    },
                )
                else -> AuthScreen(
                    initialOrigin = app.prefs.origin() ?: AuthRules.DEFAULT_ORIGIN,
                    initialEmail = app.prefs.email().orEmpty(),
                    busy = busy,
                    error = error,
                    onSubmit = { origin, email, password ->
                        if (!busy) {
                            scope.launch {
                                busy = true
                                error = null
                                val deviceName = AuthRules.deviceName(Build.MANUFACTURER, Build.MODEL)
                                when (val res = app.api.login(origin, email, password, deviceName)) {
                                    is ApiResult.Ok -> {
                                        val token = res.value.token
                                        if (token == null) {
                                            error = "The server did not return a device token."
                                        } else {
                                            app.prefs.saveOrigin(origin)
                                            app.prefs.saveEmail(email)
                                            app.tokens.saveToken(token)
                                            me = MeData(res.value.user, res.value.session)
                                        }
                                    }
                                    is ApiResult.Err -> error = res.message
                                }
                                busy = false
                            }
                        }
                    },
                )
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
        LogoMark(size = 56.dp)
        Spacer(Modifier.height(14.dp))
        Text("Loading MailX…", color = colors.textMuted, fontSize = 13.sp, textAlign = TextAlign.Center)
    }
}
