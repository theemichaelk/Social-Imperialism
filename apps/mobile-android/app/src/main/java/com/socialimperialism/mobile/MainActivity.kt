package com.socialimperialism.mobile

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.lifecycleScope
import com.socialimperialism.mobile.core.SITheme
import com.socialimperialism.mobile.ui.screens.*
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as SocialImperialismApp

        lifecycleScope.launch {
            app.authStore.bootstrap(app.apiClient)
        }

        setContent {
            val bootstrapped by app.authStore.bootstrapped.collectAsState()
            val authed by app.authStore.token.collectAsState()

            MaterialTheme(
                colorScheme = darkColorScheme(
                    background = SITheme.Bg,
                    surface = SITheme.Panel,
                    primary = SITheme.Accent,
                    onPrimary = SITheme.Bg,
                    onBackground = SITheme.Text,
                    onSurface = SITheme.Text,
                ),
            ) {
                when {
                    !bootstrapped -> Surface(color = SITheme.Bg) {
                        Text("Loading…", color = SITheme.Accent, modifier = Modifier.padding(24.dp))
                    }
                    authed == null -> LoginScreen(app.authStore, app.apiClient)
                    else -> MainTabs(app)
                }
            }
        }
    }
}

@Composable
private fun MainTabs(app: SocialImperialismApp) {
    var tab by remember { mutableIntStateOf(0) }
    var overlay by remember { mutableStateOf<String?>(null) }
    val billing = app.billingGate

    LaunchedEffect(Unit) { billing.refresh() }

    if (overlay != null) {
        OverlayHost(app, overlay!!) { overlay = null }
        return
    }

    Scaffold(
        containerColor = SITheme.Bg,
        bottomBar = {
            NavigationBar(containerColor = SITheme.Panel) {
                NavigationBarItem(selected = tab == 0, onClick = { tab = 0 }, icon = { Icon(Icons.Default.Home, null) }, label = { Text("Home") })
                NavigationBarItem(selected = tab == 1, onClick = { tab = 1 }, icon = { Icon(Icons.Default.Edit, null) }, label = { Text("Create") })
                NavigationBarItem(selected = tab == 2, onClick = { tab = 2 }, icon = { Icon(Icons.Default.CalendarMonth, null) }, label = { Text("Calendar") })
                NavigationBarItem(selected = tab == 3, onClick = { tab = 3 }, icon = { Icon(Icons.Default.GridView, null) }, label = { Text("More") })
            }
        },
    ) { padding ->
        Box(Modifier.padding(padding)) {
            when (tab) {
                0 -> MissionScreen(app.apiClient, app.authStore) { overlay = "campaigns" }
                1 -> CreateScreen(app.apiClient, billing)
                2 -> CalendarScreen(app.authStore, app.apiClient)
                3 -> MoreHubScreen(app.authStore, billing) { overlay = it }
            }
        }
    }
}

@Composable
private fun OverlayHost(app: SocialImperialismApp, route: String, onBack: () -> Unit) {
    Scaffold(
        containerColor = SITheme.Bg,
        topBar = {
            TextButton(onClick = onBack) { Text("← Back", color = SITheme.Accent) }
        },
    ) { padding ->
        Box(Modifier.padding(padding)) {
            when (route) {
                "campaigns" -> CampaignsScreen(app.authStore, app.apiClient)
                "accounts" -> AccountsScreen(app.authStore, app.apiClient)
                "calendar" -> CalendarScreen(app.authStore, app.apiClient)
                "library" -> LibraryScreen(app.authStore, app.apiClient)
                "vault" -> VaultScreen(app.apiClient, app.billingGate)
                "brand" -> BrandScreen(app.authStore, app.apiClient)
                "keywords" -> KeywordsScreen(app.authStore, app.apiClient)
                "engage" -> EngageScreen(app.apiClient, app.billingGate)
                "design" -> DesignScreen(app.authStore, app.apiClient)
                "video" -> VideoScreen(app.authStore, app.apiClient)
                "seo" -> SeoScreen(app.authStore, app.apiClient)
                "analytics" -> AnalyticsScreen(app.authStore, app.apiClient)
                "scheduler" -> SchedulerScreen(app.authStore, app.apiClient)
                "settings" -> SettingsScreen(app.authStore, app.apiClient, app.billingGate)
                else -> MoreHubScreen(app.authStore, app.billingGate) {}
            }
        }
    }
}
