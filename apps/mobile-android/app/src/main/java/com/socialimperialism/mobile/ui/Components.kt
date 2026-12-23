package com.socialimperialism.mobile.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.socialimperialism.mobile.core.AuthStore
import com.socialimperialism.mobile.core.SITheme

@Composable
fun SICard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(SITheme.Panel, RoundedCornerShape(16.dp))
            .border(1.dp, SITheme.Accent.copy(alpha = 0.25f), RoundedCornerShape(16.dp))
            .padding(16.dp),
        content = content,
    )
}

@Composable
fun SIPrimaryButton(title: String, enabled: Boolean = true, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
        colors = ButtonDefaults.buttonColors(
            containerColor = SITheme.Accent,
            contentColor = SITheme.Bg,
            disabledContainerColor = SITheme.Muted.copy(alpha = 0.3f),
        ),
        shape = RoundedCornerShape(12.dp),
    ) {
        Text(title)
    }
}

@Composable
fun SITextField(value: String, onValueChange: (String) -> Unit, placeholder: String, modifier: Modifier = Modifier) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        placeholder = { Text(placeholder, color = SITheme.Muted) },
        modifier = modifier.fillMaxWidth(),
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = SITheme.Text,
            unfocusedTextColor = SITheme.Text,
            focusedBorderColor = SITheme.Accent.copy(alpha = 0.4f),
            unfocusedBorderColor = SITheme.Accent.copy(alpha = 0.2f),
            cursorColor = SITheme.Accent,
            focusedContainerColor = SITheme.Panel,
            unfocusedContainerColor = SITheme.Panel,
        ),
        shape = RoundedCornerShape(10.dp),
        singleLine = true,
    )
}

@Composable
fun SIScreenBg(content: @Composable BoxScope.() -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(SITheme.Bg),
        content = content,
    )
}

@Composable
fun SIErrorBanner(message: String, onRetry: (() -> Unit)? = null) {
    if (message.isBlank()) return
    Column(
        Modifier
            .fillMaxWidth()
            .background(SITheme.Danger.copy(alpha = 0.12f), RoundedCornerShape(12.dp))
            .padding(12.dp),
    ) {
        Text("Something went wrong", color = SITheme.Danger)
        Text(message, color = SITheme.Text, fontSize = 13.sp)
        if (onRetry != null) {
            TextButton(onClick = onRetry) { Text("Retry", color = SITheme.Accent) }
        }
    }
}

@Composable
fun SIEmptyState(title: String, body: String) {
    Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(title, color = SITheme.Text)
        Text(body, color = SITheme.Muted, fontSize = 13.sp)
    }
}

@Composable
fun CampaignBar(auth: AuthStore, onOpen: () -> Unit) {
    val projectId = auth.projectId.value
    val projects = auth.projects.value
    val name = projects.firstOrNull { it.id == projectId }?.displayName ?: "Select campaign"
    SICard(Modifier.clickable(onClick = onOpen).padding(bottom = 8.dp)) {
        Text("ACTIVE CAMPAIGN", color = SITheme.Accent2, fontSize = 11.sp)
        Text(name, color = SITheme.Text)
    }
}
