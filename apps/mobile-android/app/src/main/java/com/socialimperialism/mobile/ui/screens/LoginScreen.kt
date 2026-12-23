package com.socialimperialism.mobile.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.socialimperialism.mobile.core.ApiClient
import com.socialimperialism.mobile.core.AuthStore
import com.socialimperialism.mobile.core.SITheme
import com.socialimperialism.mobile.ui.SIPrimaryButton
import com.socialimperialism.mobile.ui.SIScreenBg
import com.socialimperialism.mobile.ui.SITextField
import kotlinx.coroutines.launch

@Composable
fun LoginScreen(auth: AuthStore, api: ApiClient) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    fun open(path: String) {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.socialimperialism.com$path")))
    }

    SIScreenBg {
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text("Social Imperialism", fontSize = 28.sp, fontWeight = FontWeight.Bold, color = SITheme.Accent)
            Text("Sign in with your subscription email.", color = SITheme.Muted)
            SITextField(email, { email = it }, "Email")
            SITextField(password, { password = it }, "Password")
            if (error.isNotBlank()) Text(error, color = SITheme.Warn, fontSize = 12.sp)
            SIPrimaryButton(if (loading) "Please wait…" else "Sign In", !loading && email.isNotBlank() && password.isNotBlank()) {
                scope.launch {
                    loading = true
                    error = ""
                    try {
                        val session = api.login(email, password)
                        auth.setSession(session)
                        auth.repairSession(api)
                    } catch (e: Exception) {
                        error = e.message ?: "Auth failed"
                    } finally {
                        loading = false
                    }
                }
            }
            TextButton(onClick = { open("/subscribe") }) { Text("No account yet? Subscribe", color = SITheme.Accent2) }
            TextButton(onClick = { open("/setup-account") }) { Text("Set up password after checkout", color = SITheme.Muted) }
            TextButton(onClick = { open("/forgot-password") }) { Text("Forgot password?", color = SITheme.Muted) }
        }
    }
}
