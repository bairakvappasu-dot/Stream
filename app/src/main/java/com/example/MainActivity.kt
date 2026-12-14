package com.example

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioManager
import android.net.Uri
import android.os.Bundle
import android.util.LruCache
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AspectRatio
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Brightness6
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Dns
import androidx.compose.material.icons.filled.Extension
import androidx.compose.material.icons.filled.Forward10
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.FullscreenExit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Storage
import androidx.compose.material.icons.filled.Subtitles
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.media3.common.C
import androidx.media3.common.MediaItem as Media3MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.example.provider.AppSettings
import com.example.provider.HttpHelper
import com.example.provider.MediaDetails
import com.example.provider.MediaItem
import com.example.provider.StreamLink
import com.example.ui.MainTab
import com.example.ui.SpidyViewModel
import com.example.ui.theme.MyApplicationTheme
import com.lagradost.cloudstream3.CommonActivity
import com.lagradost.cloudstream3.USER_AGENT
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import okhttp3.Request

private val ObsidianBg = Color(0xFF0A0D0C)
private val CardSurface = Color(0xFF121816)
private val CardElevated = Color(0xFF1A221F)
private val EmeraldAccent = Color(0xFF16A34A)
private val EmeraldBright = Color(0xFF22C55E)
private val MutedText = Color(0xFF9CA3AF)
private val ErrorRed = Color(0xFFF87171)

private val PosterMemoryCache = object : LruCache<String, Bitmap>(24 * 1024) {
    override fun sizeOf(key: String, value: Bitmap): Int = (value.byteCount / 1024).coerceAtLeast(1)
}

class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CommonActivity.activity = this
        enableEdgeToEdge()
        setContent {
            MyApplicationTheme(darkTheme = true, dynamicColor = false) {
                SpidyStreamAndroidApp()
            }
        }
    }

    override fun onDestroy() {
        if (CommonActivity.activity === this) {
            CommonActivity.activity = null
        }
        super.onDestroy()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SpidyStreamAndroidApp(vm: SpidyViewModel = viewModel()) {
    val context = LocalContext.current
    var showAddRepoDialog by remember { mutableStateOf(false) }
    var showSafetyDialog by remember { mutableStateOf(false) }
    var repoUrlInput by remember { mutableStateOf("") }

    val playingLink = vm.playingLink
    val details = vm.activeDetails

    if (playingLink != null) {
        BackHandler { vm.closePlayer() }
        androidx.compose.runtime.key(vm.playingEpisodeUrl) {
            ExoPlayerScreen(
                title = vm.playingTitle,
                initialLink = playingLink,
                initialPositionMs = vm.playingStartPositionMs,
                allLinks = vm.activeLinks,
                appSettings = vm.appSettings,
                hasNextEpisode = vm.hasNextEpisode(),
                onNextEpisode = { vm.playNextEpisode() },
                onSelectLink = { next, currentPosMs ->
                    vm.playLink(next, vm.playingEpisodeUrl, preservePositionMs = currentPosMs)
                },
                onSaveProgress = { pos, dur -> vm.saveProgress(pos, dur) },
                onClose = { vm.closePlayer() },
                onOpenExternal = { url ->
                    runCatching {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    }
                },
            )
        }
        return
    }

    if (details != null) {
        BackHandler { vm.closeDetails() }
        MediaDetailsScreen(
            details = details,
            links = vm.activeLinks,
            loading = vm.loading,
            inWatchlist = vm.isInWatchlist(details.url),
            errorMessage = vm.errorMessage,
            onToggleWatchlist = { vm.toggleWatchlist(details) },
            onBack = { vm.closeDetails() },
            onSelectEpisode = { epUrl -> vm.loadEpisodeLinks(epUrl, autoPlayFirst = true) },
            onRetryLinks = { vm.retryLoadLinks() },
            onPlay = { link ->
                if (link.type == "youtube") {
                    runCatching {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link.url)))
                    }
                } else {
                    vm.playLink(link, details.url)
                }
            },
        )
        return
    }

    Scaffold(
        containerColor = ObsidianBg,
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = "SPIDY STREAM",
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 18.sp,
                        )
                        val subtitle = when (vm.currentTab) {
                            MainTab.HOME -> vm.activeProvider?.name ?: "Extensions Required"
                            MainTab.SEARCH -> "Global Search (${vm.providers.size} active)"
                            MainTab.LIBRARY -> "Watchlist & History"
                            MainTab.EXTENSIONS -> "Repositories & .cs3 Plugins"
                            MainTab.SETTINGS -> "Player, Security & Storage"
                        }
                        Text(
                            text = subtitle,
                            color = EmeraldBright,
                            fontSize = 11.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = CardSurface),
                actions = {
                    IconButton(
                        onClick = {
                            vm.runSafetyCheckAndHeal()
                            showSafetyDialog = true
                        }
                    ) {
                        Icon(Icons.Default.Shield, contentDescription = "Security Shield", tint = EmeraldBright)
                    }
                    IconButton(onClick = { vm.selectTab(MainTab.SETTINGS) }) {
                        Icon(
                            Icons.Default.Settings,
                            contentDescription = "Settings",
                            tint = if (vm.currentTab == MainTab.SETTINGS) EmeraldBright else Color.White,
                        )
                    }
                    IconButton(onClick = { showAddRepoDialog = true }) {
                        Icon(Icons.Default.Add, contentDescription = "Add Extension Repo", tint = EmeraldBright)
                    }
                },
            )
        },
        bottomBar = {
            NavigationBar(containerColor = CardSurface) {
                NavigationBarItem(
                    selected = vm.currentTab == MainTab.HOME,
                    onClick = { vm.selectTab(MainTab.HOME) },
                    icon = { Icon(Icons.Default.Home, contentDescription = "Home") },
                    label = { Text("Home", fontSize = 10.sp, maxLines = 1) },
                    colors = navBarColors(),
                )
                NavigationBarItem(
                    selected = vm.currentTab == MainTab.SEARCH,
                    onClick = { vm.selectTab(MainTab.SEARCH) },
                    icon = { Icon(Icons.Default.Search, contentDescription = "Search") },
                    label = { Text("Search", fontSize = 10.sp, maxLines = 1) },
                    colors = navBarColors(),
                )
                NavigationBarItem(
                    selected = vm.currentTab == MainTab.LIBRARY,
                    onClick = { vm.selectTab(MainTab.LIBRARY) },
                    icon = { Icon(Icons.Default.Bookmark, contentDescription = "Library") },
                    label = { Text("Library", fontSize = 10.sp, maxLines = 1) },
                    colors = navBarColors(),
                )
                NavigationBarItem(
                    selected = vm.currentTab == MainTab.EXTENSIONS,
                    onClick = { vm.selectTab(MainTab.EXTENSIONS) },
                    icon = { Icon(Icons.Default.Extension, contentDescription = "Extensions") },
                    label = { Text("Plugins", fontSize = 10.sp, maxLines = 1) },
                    colors = navBarColors(),
                )
                NavigationBarItem(
                    selected = vm.currentTab == MainTab.SETTINGS,
                    onClick = { vm.selectTab(MainTab.SETTINGS) },
                    icon = { Icon(Icons.Default.Settings, contentDescription = "Settings") },
                    label = { Text("Settings", fontSize = 10.sp, maxLines = 1) },
                    colors = navBarColors(),
                )
            }
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .background(ObsidianBg)
        ) {
            when (vm.currentTab) {
                MainTab.HOME -> HomeTabScreen(vm = vm, onOpenAddRepo = { showAddRepoDialog = true })
                MainTab.SEARCH -> SearchTabScreen(vm = vm)
                MainTab.LIBRARY -> LibraryTabScreen(vm = vm)
                MainTab.EXTENSIONS -> ExtensionsTabScreen(vm = vm)
                MainTab.SETTINGS -> SettingsTabScreen(
                    vm = vm,
                    onClearImageCache = { PosterMemoryCache.evictAll() },
                    onRunSafetyScan = {
                        vm.runSafetyCheckAndHeal()
                        showSafetyDialog = true
                    },
                )
            }
            if (vm.loading) {
                LinearProgressIndicator(
                    color = EmeraldBright,
                    trackColor = CardSurface,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(3.dp)
                        .align(Alignment.TopCenter),
                )
            }
        }
    }

    if (showSafetyDialog) {
        val report = vm.safetyReport
        AlertDialog(
            onDismissRequest = { showSafetyDialog = false },
            containerColor = CardSurface,
            titleContentColor = Color.White,
            textContentColor = Color.White,
            title = { Text("Security Shield & Auto-Heal") },
            text = {
                Text(
                    text = report?.summary ?: "Scan complete.",
                    color = Color(0xFFD1D5DB),
                    fontSize = 13.sp,
                )
            },
            confirmButton = {
                Button(
                    onClick = { vm.runSafetyCheckAndHeal() },
                    colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                ) {
                    Text("Rescan")
                }
            },
            dismissButton = {
                TextButton(onClick = { showSafetyDialog = false }) {
                    Text("Close", color = MutedText)
                }
            },
        )
    }

    if (showAddRepoDialog) {
        AlertDialog(
            onDismissRequest = { showAddRepoDialog = false },
            containerColor = CardSurface,
            titleContentColor = Color.White,
            textContentColor = Color.White,
            title = { Text("Add Extension Repository") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "Paste a CloudStream repo JSON URL (with pluginLists/.cs3 plugins) or a Stremio addon manifest URL.",
                        color = MutedText,
                        fontSize = 12.sp,
                    )
                    OutlinedTextField(
                        value = repoUrlInput,
                        onValueChange = { repoUrlInput = it },
                        placeholder = { Text("https://.../CNC.json") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        vm.addRepo(repoUrlInput)
                        repoUrlInput = ""
                        showAddRepoDialog = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                ) {
                    Text("Add Repo")
                }
            },
            dismissButton = {
                TextButton(onClick = { showAddRepoDialog = false }) {
                    Text("Cancel", color = MutedText)
                }
            },
        )
    }
}

@Composable
private fun navBarColors() = NavigationBarItemDefaults.colors(
    selectedIconColor = EmeraldBright,
    selectedTextColor = EmeraldBright,
    indicatorColor = EmeraldAccent.copy(alpha = 0.18f),
    unselectedIconColor = MutedText,
    unselectedTextColor = MutedText,
)

@Composable
private fun HomeTabScreen(vm: SpidyViewModel, onOpenAddRepo: () -> Unit) {
    if (vm.providers.isEmpty()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            contentAlignment = Alignment.Center,
        ) {
            Surface(
                color = CardSurface,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Icon(
                        imageVector = Icons.Default.Extension,
                        contentDescription = null,
                        tint = EmeraldBright,
                        modifier = Modifier.size(44.dp),
                    )
                    Text(
                        text = "No Extension Plugins Active",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 17.sp,
                    )
                    Text(
                        text = "Only content from repositories and .cs3 plugins you install appears here. Add your extension repository or open Settings to configure the app.",
                        color = MutedText,
                        fontSize = 13.sp,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            onClick = { vm.selectTab(MainTab.EXTENSIONS) },
                            colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                        ) {
                            Text("Extensions")
                        }
                        OutlinedButton(onClick = onOpenAddRepo) {
                            Text("Add Repo", color = EmeraldBright)
                        }
                    }
                    TextButton(onClick = { vm.selectTab(MainTab.SETTINGS) }) {
                        Icon(Icons.Default.Settings, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Open App Settings", color = Color.White, fontSize = 13.sp)
                    }
                }
            }
        }
        return
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 10.dp, start = 12.dp, end = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                LazyRow(
                    modifier = Modifier.weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    itemsIndexed(vm.providers) { idx, prov ->
                        FilterChip(
                            selected = idx == vm.activeProviderIndex,
                            onClick = { vm.selectProvider(idx) },
                            label = {
                                Text(
                                    text = prov.name,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = EmeraldAccent,
                                selectedLabelColor = Color.White,
                                containerColor = CardSurface,
                                labelColor = Color.White,
                            ),
                        )
                    }
                }
                IconButton(onClick = { vm.loadHome(page = 1, forceRefresh = true) }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = EmeraldBright)
                }
                IconButton(onClick = { vm.selectTab(MainTab.SETTINGS) }) {
                    Icon(Icons.Default.Settings, contentDescription = "Settings", tint = Color.White)
                }
            }
        }

        if (vm.errorMessage != null) {
            item {
                Text(
                    text = vm.errorMessage ?: "",
                    color = ErrorRed,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = 16.dp),
                )
            }
        }

        if (vm.history.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Continue Watching",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp,
                        modifier = Modifier.padding(horizontal = 14.dp),
                    )
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(vm.history.take(10), key = { it.mediaUrl }) { entry ->
                            Surface(
                                color = CardSurface,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier
                                    .width(190.dp)
                                    .clickable { vm.resumeHistory(entry) },
                            ) {
                                Column(modifier = Modifier.padding(10.dp)) {
                                    Text(
                                        text = entry.title,
                                        color = Color.White,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 13.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = entry.providerName,
                                        color = EmeraldBright,
                                        fontSize = 11.sp,
                                        maxLines = 1,
                                    )
                                    if (entry.durationMs > 0L) {
                                        val progress = (entry.positionMs.toFloat() / entry.durationMs.toFloat()).coerceIn(0f, 1f)
                                        Spacer(Modifier.height(6.dp))
                                        LinearProgressIndicator(
                                            progress = { progress },
                                            color = EmeraldBright,
                                            trackColor = Color.White.copy(alpha = 0.12f),
                                            modifier = Modifier.fillMaxWidth().height(3.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if (vm.loading && vm.homeSections.isEmpty()) {
            item {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(220.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(color = EmeraldAccent)
                }
            }
        } else {
            items(vm.homeSections, key = { it.title }) { section ->
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = section.title,
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            text = "${section.items.size} titles",
                            color = MutedText,
                            fontSize = 11.sp,
                        )
                    }

                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(section.items, key = { it.id + it.url }) { item ->
                            MediaPosterCard(
                                item = item,
                                modifier = Modifier.width(126.dp),
                                onClick = { vm.openDetails(item, vm.activeProvider) },
                            )
                        }
                    }
                }
            }

            if (vm.homeSections.isNotEmpty()) {
                item {
                    OutlinedButton(
                        onClick = { vm.loadHome(vm.currentPage + 1, forceRefresh = true) },
                        enabled = !vm.loading,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
                    ) {
                        Text(
                            text = if (vm.loading) "Loading more..." else "Load Page ${vm.currentPage + 1}",
                            color = EmeraldBright,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsTabScreen(
    vm: SpidyViewModel,
    onClearImageCache: () -> Unit,
    onRunSafetyScan: () -> Unit,
) {
    val s = vm.appSettings
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (vm.statusMessage != null) {
            item {
                Surface(color = Color(0xFF0E2A19), shape = RoundedCornerShape(10.dp)) {
                    Text(
                        text = vm.statusMessage ?: "",
                        color = EmeraldBright,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                    )
                }
            }
        }

        // 1. Player & Playback
        item {
            Surface(color = CardSurface, shape = RoundedCornerShape(14.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Player & Playback", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)

                    Text("Default Playback Speed", color = MutedText, fontSize = 12.sp)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(AppSettings.VALID_SPEEDS) { spd ->
                            FilterChip(
                                selected = s.defaultPlaybackSpeed == spd,
                                onClick = { vm.updateSettings { it.copy(defaultPlaybackSpeed = spd) } },
                                label = { Text("${spd}x", fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = EmeraldAccent,
                                    selectedLabelColor = Color.White,
                                    containerColor = CardElevated,
                                    labelColor = Color.White,
                                ),
                            )
                        }
                    }

                    Text("Skip / Double-Tap Seek Interval", color = MutedText, fontSize = 12.sp)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(AppSettings.VALID_SEEK_STEPS) { step ->
                            FilterChip(
                                selected = s.seekIncrementSec == step,
                                onClick = { vm.updateSettings { it.copy(seekIncrementSec = step) } },
                                label = { Text("${step}s", fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = EmeraldAccent,
                                    selectedLabelColor = Color.White,
                                    containerColor = CardElevated,
                                    labelColor = Color.White,
                                ),
                            )
                        }
                    }

                    Text("Preferred Server Quality", color = MutedText, fontSize = 12.sp)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(AppSettings.VALID_QUALITIES) { q ->
                            FilterChip(
                                selected = s.preferredQuality.equals(q, ignoreCase = true),
                                onClick = { vm.updateSettings { it.copy(preferredQuality = q) } },
                                label = { Text(if (q == "auto") "Auto" else q, fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = EmeraldAccent,
                                    selectedLabelColor = Color.White,
                                    containerColor = CardElevated,
                                    labelColor = Color.White,
                                ),
                            )
                        }
                    }

                    Text("Default Video Aspect Fit", color = MutedText, fontSize = 12.sp)
                    val aspectOptions = listOf(0 to "Fit", 1 to "Zoom", 2 to "Fill")
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(aspectOptions) { (mode, label) ->
                            FilterChip(
                                selected = s.defaultResizeMode == mode,
                                onClick = { vm.updateSettings { it.copy(defaultResizeMode = mode) } },
                                label = { Text(label, fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = EmeraldAccent,
                                    selectedLabelColor = Color.White,
                                    containerColor = CardElevated,
                                    labelColor = Color.White,
                                ),
                            )
                        }
                    }

                    HorizontalDivider(color = Color.White.copy(alpha = 0.08f))

                    SettingsSwitchRow(
                        title = "Auto-Play Next Episode",
                        subtitle = "Continue automatically to the next episode when finished",
                        checked = s.autoPlayNext,
                        onCheckedChange = { v -> vm.updateSettings { it.copy(autoPlayNext = v) } },
                    )
                    SettingsSwitchRow(
                        title = "Remember Playback Position",
                        subtitle = "Resume movies and episodes from your last timestamp",
                        checked = s.rememberPosition,
                        onCheckedChange = { v -> vm.updateSettings { it.copy(rememberPosition = v) } },
                    )
                    SettingsSwitchRow(
                        title = "Gestures (Double-Tap & Brightness/Volume)",
                        subtitle = "Swipe left/right edges for brightness & volume, double-tap to seek",
                        checked = s.playerGesturesEnabled,
                        onCheckedChange = { v -> vm.updateSettings { it.copy(playerGesturesEnabled = v) } },
                    )
                    SettingsSwitchRow(
                        title = "Auto-Enable Subtitles",
                        subtitle = "Enable subtitle tracks by default when available",
                        checked = s.defaultSubtitlesEnabled,
                        onCheckedChange = { v -> vm.updateSettings { it.copy(defaultSubtitlesEnabled = v) } },
                    )
                }
            }
        }

        // 2. Security & Extensions
        item {
            Surface(color = CardSurface, shape = RoundedCornerShape(14.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Security & Extensions", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Text(
                        "${vm.repos.size} repo(s) · ${vm.installedPlugins.size} installed plugin(s) · ${vm.providers.size} active",
                        color = MutedText,
                        fontSize = 12.sp,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Button(
                            onClick = onRunSafetyScan,
                            colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Default.Shield, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Safety Scan", fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { vm.selectTab(MainTab.EXTENSIONS) },
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Default.Extension, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Manage Plugins", color = EmeraldBright, fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        // 3. Storage & Maintenance
        item {
            Surface(color = CardSurface, shape = RoundedCornerShape(14.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Default.Storage, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(18.dp))
                        Text("Storage & Maintenance", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = {
                                onClearImageCache()
                                vm.clearAllCaches()
                            },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("Clear Cache", color = Color.White, fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { vm.clearHistory() },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("Clear History", color = ErrorRed, fontSize = 12.sp)
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = { vm.clearWatchlist() },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("Clear Watchlist", color = ErrorRed, fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { vm.resetSettingsToDefaults() },
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Default.RestartAlt, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Reset Settings", color = EmeraldBright, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsSwitchRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, color = Color.White, fontWeight = FontWeight.Medium, fontSize = 13.sp)
            Text(subtitle, color = MutedText, fontSize = 11.sp)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = EmeraldAccent,
            ),
        )
    }
}

@Composable
private fun SearchTabScreen(vm: SpidyViewModel) {
    var input by remember { mutableStateOf(vm.searchQuery) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(top = 10.dp),
    ) {
        OutlinedTextField(
            value = input,
            onValueChange = { input = it },
            placeholder = {
                Text("Search exact title across installed extensions...", color = MutedText, fontSize = 13.sp)
            },
            singleLine = true,
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = EmeraldBright) },
            trailingIcon = {
                if (input.isNotEmpty()) {
                    IconButton(
                        onClick = {
                            input = ""
                            vm.search("")
                        }
                    ) {
                        Icon(Icons.Default.Close, contentDescription = "Clear", tint = MutedText)
                    }
                }
            },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { vm.search(input) }),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp),
        )

        if (vm.providers.isNotEmpty()) {
            LazyRow(
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                item {
                    FilterChip(
                        selected = vm.searchProviderFilter == null,
                        onClick = { vm.setSearchFilter(null) },
                        label = { Text("All (${vm.providers.size})") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = EmeraldAccent,
                            selectedLabelColor = Color.White,
                            containerColor = CardSurface,
                            labelColor = Color.White,
                        ),
                    )
                }
                items(vm.providers, key = { it.id }) { prov ->
                    FilterChip(
                        selected = vm.searchProviderFilter == prov.id,
                        onClick = { vm.setSearchFilter(prov.id) },
                        label = { Text(prov.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = EmeraldAccent,
                            selectedLabelColor = Color.White,
                            containerColor = CardSurface,
                            labelColor = Color.White,
                        ),
                    )
                }
            }
        }

        if (vm.providers.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("No active extensions to search.", color = Color.White, fontWeight = FontWeight.SemiBold)
                    Button(
                        onClick = { vm.selectTab(MainTab.EXTENSIONS) },
                        colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                    ) {
                        Text("Install Extensions")
                    }
                }
            }
            return
        }

        if (vm.searching) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = EmeraldAccent)
            }
            return
        }

        if (vm.searchQuery.isBlank()) {
            Box(modifier = Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                Text(
                    text = "Type a movie, series, or anime name and tap Search on your keyboard to search all active extensions with exact matches first.",
                    color = MutedText,
                    fontSize = 13.sp,
                )
            }
            return
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            items(vm.searchGroups, key = { it.provider.id }) { group ->
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(group.provider.name, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text("${group.items.size} results", color = MutedText, fontSize = 12.sp)
                    }
                    when {
                        group.error != null -> {
                            Text(group.error, color = ErrorRed, fontSize = 12.sp)
                        }
                        group.items.isEmpty() -> {
                            Text("No exact or close matches.", color = MutedText, fontSize = 12.sp)
                        }
                        else -> {
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                items(group.items, key = { it.id + it.url }) { item ->
                                    MediaPosterCard(
                                        item = item,
                                        modifier = Modifier.width(124.dp),
                                        onClick = { vm.openDetails(item, group.provider) },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LibraryTabScreen(vm: SpidyViewModel) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Text(
                text = "Watchlist (${vm.watchlist.size})",
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp,
            )
        }

        if (vm.watchlist.isEmpty()) {
            item {
                Text("Bookmark any title on its details page to save it here.", color = MutedText, fontSize = 13.sp)
            }
        } else {
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(vm.watchlist, key = { it.item.url }) { w ->
                        MediaPosterCard(
                            item = w.item,
                            modifier = Modifier.width(126.dp),
                            onClick = { vm.openDetails(w.item) },
                        )
                    }
                }
            }
        }

        item {
            HorizontalDivider(color = Color.White.copy(alpha = 0.08f))
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Watch History (${vm.history.size})",
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp,
                )
                if (vm.history.isNotEmpty()) {
                    TextButton(onClick = { vm.clearHistory() }) {
                        Text("Clear", color = ErrorRed, fontSize = 12.sp)
                    }
                }
            }
        }

        if (vm.history.isEmpty()) {
            item {
                Text("No playback history yet.", color = MutedText, fontSize = 13.sp)
            }
        } else {
            items(vm.history, key = { it.mediaUrl }) { entry ->
                Surface(
                    color = CardSurface,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { vm.resumeHistory(entry) },
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(entry.title, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(entry.providerName, color = EmeraldBright, fontSize = 12.sp)
                        }
                        Icon(Icons.Default.PlayArrow, contentDescription = "Resume", tint = EmeraldBright)
                    }
                }
            }
        }
    }
}

@Composable
private fun ExtensionsTabScreen(vm: SpidyViewModel) {
    var repoInput by remember { mutableStateOf("") }
    var pluginFilter by remember { mutableStateOf("") }
    var langFilter by remember { mutableStateOf("all") }

    val installedMap = remember(vm.installedPlugins) {
        vm.installedPlugins.associateBy { it.plugin.internalName }
    }

    val allLangs = remember(vm.repos) {
        listOf("all") + vm.repos.flatMap { r -> r.plugins.map { it.language.lowercase() } }
            .filter { it.isNotBlank() }
            .distinct()
            .sorted()
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            Surface(color = CardSurface, shape = RoundedCornerShape(14.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Add Extension Repository", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Text(
                        "Supports CloudStream3 repo JSON (with pluginLists / .cs3 plugins) and Stremio addon manifests.",
                        color = MutedText,
                        fontSize = 12.sp,
                    )
                    OutlinedTextField(
                        value = repoInput,
                        onValueChange = { repoInput = it },
                        placeholder = { Text("https://.../CNC.json", fontSize = 12.sp) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = {
                            vm.addRepo(repoInput)
                            repoInput = ""
                        },
                        enabled = !vm.addingRepo && repoInput.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        if (vm.addingRepo) {
                            CircularProgressIndicator(color = Color.White, modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                            Spacer(Modifier.width(8.dp))
                            Text("Fetching Repository...")
                        } else {
                            Icon(Icons.Default.Add, contentDescription = null)
                            Spacer(Modifier.width(6.dp))
                            Text("Add Repository")
                        }
                    }
                }
            }
        }

        if (vm.errorMessage != null) {
            item {
                Surface(color = Color(0xFF3F1518), shape = RoundedCornerShape(10.dp)) {
                    Text(
                        text = vm.errorMessage ?: "",
                        color = ErrorRed,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                    )
                }
            }
        }

        if (vm.statusMessage != null) {
            item {
                Surface(color = Color(0xFF0E2A19), shape = RoundedCornerShape(10.dp)) {
                    Text(
                        text = vm.statusMessage ?: "",
                        color = EmeraldBright,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                    )
                }
            }
        }

        item {
            Text(
                text = "Installed Plugins (${vm.installedPlugins.size})",
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 15.sp,
            )
        }

        if (vm.installedPlugins.isEmpty()) {
            item {
                Text("No plugins installed yet. Add a repo above and tap Install on any plugin below.", color = MutedText, fontSize = 12.sp)
            }
        } else {
            items(vm.installedPlugins, key = { it.plugin.internalName }) { st ->
                Surface(color = CardSurface, shape = RoundedCornerShape(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(st.plugin.name, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Text(
                                "${st.plugin.language.uppercase()} · v${st.plugin.version} · API v${st.plugin.apiVersion}",
                                color = MutedText,
                                fontSize = 11.sp,
                            )
                            if (st.loadError != null) {
                                Text(st.loadError, color = ErrorRed, fontSize = 11.sp, maxLines = 2)
                            }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Switch(
                                checked = st.enabled,
                                onCheckedChange = { vm.togglePluginEnabled(st) },
                                colors = SwitchDefaults.colors(
                                    checkedThumbColor = Color.White,
                                    checkedTrackColor = EmeraldAccent,
                                ),
                            )
                            IconButton(onClick = { vm.uninstallPlugin(st.plugin.internalName) }) {
                                Icon(Icons.Default.Delete, contentDescription = "Uninstall", tint = ErrorRed)
                            }
                        }
                    }
                }
            }
        }

        if (vm.repos.isNotEmpty()) {
            item {
                HorizontalDivider(color = Color.White.copy(alpha = 0.08f))
                Spacer(Modifier.height(4.dp))
                Text("Available Plugins from Repositories", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = pluginFilter,
                    onValueChange = { pluginFilter = it },
                    placeholder = { Text("Filter plugins by name...", fontSize = 12.sp) },
                    singleLine = true,
                    leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = EmeraldBright) },
                    modifier = Modifier.fillMaxWidth(),
                )
                LazyRow(
                    contentPadding = PaddingValues(top = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items(allLangs) { lang ->
                        FilterChip(
                            selected = langFilter == lang,
                            onClick = { langFilter = lang },
                            label = { Text(if (lang == "all") "All Languages" else lang.uppercase()) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = EmeraldAccent,
                                selectedLabelColor = Color.White,
                                containerColor = CardSurface,
                                labelColor = Color.White,
                            ),
                        )
                    }
                }
            }

            vm.repos.forEach { repo ->
                item(key = "header:${repo.url}") {
                    Surface(color = CardElevated, shape = RoundedCornerShape(12.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(repo.name, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                Text("${repo.plugins.size} plugins", color = EmeraldBright, fontSize = 11.sp)
                            }
                            Row {
                                IconButton(onClick = { vm.refreshRepo(repo) }) {
                                    Icon(Icons.Default.Refresh, contentDescription = "Refresh Repo", tint = EmeraldBright)
                                }
                                IconButton(onClick = { vm.removeRepo(repo.url) }) {
                                    Icon(Icons.Default.Delete, contentDescription = "Remove Repo", tint = ErrorRed)
                                }
                            }
                        }
                    }
                }

                val filtered = repo.plugins.filter { p ->
                    val matchesText = pluginFilter.isBlank() ||
                        p.name.contains(pluginFilter, ignoreCase = true) ||
                        p.description.contains(pluginFilter, ignoreCase = true)
                    val matchesLang = langFilter == "all" || p.language.equals(langFilter, ignoreCase = true)
                    matchesText && matchesLang
                }

                items(filtered, key = { "${repo.url}:${it.internalName}" }) { plug ->
                    val isInstalled = installedMap.containsKey(plug.internalName)
                    val isInstalling = vm.installingPluginId == plug.internalName
                    Surface(color = CardSurface, shape = RoundedCornerShape(10.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                                Text(plug.name, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                val meta = buildList {
                                    add(plug.language.uppercase())
                                    add("v${plug.version}")
                                    if (plug.tvTypes.isNotEmpty()) add(plug.tvTypes.take(2).joinToString("/"))
                                }.joinToString(" · ")
                                Text(meta, color = MutedText, fontSize = 11.sp)
                                if (plug.description.isNotBlank()) {
                                    Text(plug.description, color = MutedText, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                }
                            }

                            if (isInstalled) {
                                OutlinedButton(onClick = { vm.uninstallPlugin(plug.internalName) }) {
                                    Text("Uninstall", color = ErrorRed, fontSize = 12.sp)
                                }
                            } else {
                                Button(
                                    onClick = { vm.installAndEnablePlugin(plug, repo.url) },
                                    enabled = vm.installingPluginId == null,
                                    colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                                ) {
                                    if (isInstalling) {
                                        CircularProgressIndicator(color = Color.White, modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                                    } else {
                                        Text("Install", fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MediaPosterCard(
    item: MediaItem,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = CardSurface,
        modifier = modifier.clickable(onClick = onClick),
    ) {
        Column {
            NetworkPoster(
                url = item.posterUrl,
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(2f / 3f)
                    .clip(RoundedCornerShape(topStart = 12.dp, topEnd = 12.dp)),
            )
            Column(modifier = Modifier.padding(8.dp)) {
                Text(
                    text = item.title,
                    color = Color.White,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                val metaText = listOfNotNull(
                    item.year?.toString(),
                    item.rating?.let { "★ ${String.format(java.util.Locale.US, "%.1f", it)}" },
                    item.badge,
                ).joinToString(" · ")
                if (metaText.isNotEmpty()) {
                    Text(
                        text = metaText,
                        color = MutedText,
                        fontSize = 10.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MediaDetailsScreen(
    details: MediaDetails,
    links: List<StreamLink>,
    loading: Boolean,
    inWatchlist: Boolean,
    errorMessage: String?,
    onToggleWatchlist: () -> Unit,
    onBack: () -> Unit,
    onSelectEpisode: (String) -> Unit,
    onRetryLinks: () -> Unit,
    onPlay: (StreamLink) -> Unit,
) {
    val seasons = remember(details.episodes) {
        details.episodes.map { it.season }.distinct().sorted()
    }
    var selectedSeason by remember(details.url) {
        mutableIntStateOf(seasons.firstOrNull() ?: 1)
    }
    val visibleEpisodes = remember(details.episodes, selectedSeason, seasons) {
        if (seasons.size <= 1) details.episodes
        else details.episodes.filter { it.season == selectedSeason }
    }

    Scaffold(
        containerColor = ObsidianBg,
        topBar = {
            TopAppBar(
                title = { Text(details.title, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = Color.White)
                    }
                },
                actions = {
                    IconButton(onClick = onToggleWatchlist) {
                        Icon(
                            imageVector = if (inWatchlist) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                            contentDescription = "Watchlist",
                            tint = if (inWatchlist) EmeraldBright else Color.White,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = CardSurface),
            )
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    NetworkPoster(
                        url = details.posterUrl,
                        modifier = Modifier
                            .width(114.dp)
                            .aspectRatio(2f / 3f)
                            .clip(RoundedCornerShape(10.dp)),
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(details.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                        val info = listOfNotNull(
                            details.year?.toString(),
                            details.rating?.let { "★ ${String.format(java.util.Locale.US, "%.1f", it)}" },
                            details.kind.uppercase(),
                        ).joinToString(" · ")
                        if (info.isNotEmpty()) {
                            Text(info, color = EmeraldBright, fontSize = 12.sp)
                        }
                        if (details.genres.isNotEmpty()) {
                            Text(details.genres.take(4).joinToString(" · "), color = MutedText, fontSize = 11.sp)
                        }
                        if (details.providerName.isNotBlank()) {
                            Text("Source: ${details.providerName}", color = MutedText, fontSize = 11.sp)
                        }
                    }
                }
            }

            if (details.synopsis.isNotBlank()) {
                item {
                    Text(details.synopsis, color = Color(0xFFD1D5DB), fontSize = 13.sp, lineHeight = 19.sp)
                }
            }

            if (errorMessage != null) {
                item {
                    Text(errorMessage, color = ErrorRed, fontSize = 12.sp)
                }
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Choose Server (${links.size})",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp,
                    )
                    if (details.dataUrl != null || details.episodes.isNotEmpty()) {
                        TextButton(onClick = onRetryLinks) {
                            Text("Refresh Servers", color = EmeraldBright, fontSize = 12.sp)
                        }
                    }
                }
            }

            if (loading && links.isEmpty()) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        CircularProgressIndicator(color = EmeraldAccent, modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                        Text("Extracting available servers...", color = MutedText, fontSize = 12.sp)
                    }
                }
            } else if (links.isEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        val hint = if (details.episodes.isNotEmpty()) {
                            "Tap an episode below to load servers or retry extraction."
                        } else {
                            "No server links loaded yet."
                        }
                        Text(hint, color = MutedText, fontSize = 12.sp)
                    }
                }
            } else {
                itemsIndexed(links) { idx, link ->
                    val serverTitle = link.source.ifBlank { link.name }.ifBlank { "Server ${idx + 1}" }
                    val host = runCatching { Uri.parse(link.url).host ?: "" }.getOrDefault("")
                    Surface(
                        color = CardSurface,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onPlay(link) },
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f).padding(end = 10.dp)) {
                                Text(
                                    text = serverTitle,
                                    color = Color.White,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 14.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = listOfNotNull(
                                        link.quality.takeIf { it.isNotBlank() },
                                        link.type.uppercase(),
                                        host.takeIf { it.isNotBlank() },
                                    ).joinToString(" · "),
                                    color = EmeraldBright,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Surface(color = EmeraldAccent, shape = CircleShape) {
                                Icon(
                                    Icons.Default.PlayArrow,
                                    contentDescription = "Play on $serverTitle",
                                    tint = Color.White,
                                    modifier = Modifier.padding(8.dp).size(18.dp),
                                )
                            }
                        }
                    }
                }
            }

            if (details.episodes.isNotEmpty()) {
                item {
                    Spacer(Modifier.height(4.dp))
                    Text("Episodes (${details.episodes.size})", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    if (seasons.size > 1) {
                        LazyRow(
                            contentPadding = PaddingValues(top = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            items(seasons) { seasonNum ->
                                FilterChip(
                                    selected = selectedSeason == seasonNum,
                                    onClick = { selectedSeason = seasonNum },
                                    label = { Text("Season $seasonNum") },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = EmeraldAccent,
                                        selectedLabelColor = Color.White,
                                        containerColor = CardSurface,
                                        labelColor = Color.White,
                                    ),
                                )
                            }
                        }
                    }
                }

                items(visibleEpisodes, key = { it.id }) { ep ->
                    Surface(
                        color = CardSurface,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onSelectEpisode(ep.url) },
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    "S${ep.season} E${ep.episode} · ${ep.title}",
                                    color = Color.White,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 13.sp,
                                )
                                if (ep.synopsis.isNotBlank()) {
                                    Text(
                                        ep.synopsis,
                                        color = MutedText,
                                        fontSize = 11.sp,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            Icon(Icons.Default.PlayArrow, contentDescription = "Play Episode", tint = EmeraldBright)
                        }
                    }
                }
            }
        }
    }
}

private data class SubtitleTrackChoice(
    val label: String,
    val groupIndex: Int,
    val trackIndex: Int,
    val selected: Boolean,
)

private fun formatAndroidClock(ms: Long): String {
    if (ms <= 0L) return "00:00"
    val totalSec = ms / 1000L
    val h = totalSec / 3600L
    val m = (totalSec % 3600L) / 60L
    val s = totalSec % 60L
    return if (h > 0L) {
        String.format(java.util.Locale.US, "%d:%02d:%02d", h, m, s)
    } else {
        String.format(java.util.Locale.US, "%02d:%02d", m, s)
    }
}

@androidx.annotation.OptIn(UnstableApi::class)
@Composable
private fun ExoPlayerScreen(
    title: String,
    initialLink: StreamLink,
    initialPositionMs: Long,
    allLinks: List<StreamLink>,
    appSettings: AppSettings,
    hasNextEpisode: Boolean,
    onNextEpisode: () -> Unit,
    onSelectLink: (StreamLink, Long) -> Unit,
    onSaveProgress: (Long, Long) -> Unit,
    onClose: () -> Unit,
    onOpenExternal: (String) -> Unit,
) {
    val context = LocalContext.current
    val activity = context as? Activity
    val audioManager = remember(context) {
        context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    }

    var currentLink by remember(initialLink.url) { mutableStateOf(initialLink) }
    var playerError by remember(currentLink.url) { mutableStateOf<String?>(null) }
    var showServerDialog by remember { mutableStateOf(false) }
    var showSpeedDialog by remember { mutableStateOf(false) }
    var showSubtitleDialog by remember { mutableStateOf(false) }

    var isLandscape by remember { mutableStateOf(false) }
    var hudVisible by remember { mutableStateOf(true) }
    var hudInteractionTick by remember { mutableIntStateOf(0) }
    var locked by remember { mutableStateOf(false) }

    var isPlaying by remember { mutableStateOf(true) }
    var isBuffering by remember { mutableStateOf(true) }
    var positionMs by remember { mutableLongStateOf(initialPositionMs.coerceAtLeast(0L)) }
    var durationMs by remember { mutableLongStateOf(0L) }
    var isScrubbing by remember { mutableStateOf(false) }
    var scrubPositionMs by remember { mutableLongStateOf(0L) }

    var playbackSpeed by remember { mutableFloatStateOf(appSettings.defaultPlaybackSpeed) }
    var resizeModeIndex by remember { mutableIntStateOf(appSettings.defaultResizeMode) }
    var tracksTick by remember { mutableIntStateOf(0) }
    var containerSize by remember { mutableStateOf(IntSize.Zero) }

    var gestureFeedback by remember { mutableStateOf<String?>(null) }
    var currentBrightness by remember { mutableFloatStateOf(0.7f) }

    val exoPlayer = remember(currentLink.url) {
        val mergedHeaders = buildMap {
            put("User-Agent", USER_AGENT)
            putAll(currentLink.headers)
        }
        val httpFactory = OkHttpDataSource.Factory(HttpHelper.client)
            .setDefaultRequestProperties(mergedHeaders)
        val mediaSourceFactory = DefaultMediaSourceFactory(httpFactory)

        ExoPlayer.Builder(context)
            .setMediaSourceFactory(mediaSourceFactory)
            .build()
            .apply {
                val builder = Media3MediaItem.Builder().setUri(currentLink.url)
                when {
                    currentLink.type == "hls" || currentLink.url.contains(".m3u8", true) ->
                        builder.setMimeType(MimeTypes.APPLICATION_M3U8)
                    currentLink.type == "dash" || currentLink.url.contains(".mpd", true) ->
                        builder.setMimeType(MimeTypes.APPLICATION_MPD)
                }
                if (currentLink.subtitles.isNotEmpty()) {
                    val subConfigs = currentLink.subtitles.map { sub ->
                        val mime = if (sub.url.contains(".srt", true)) MimeTypes.APPLICATION_SUBRIP else MimeTypes.TEXT_VTT
                        Media3MediaItem.SubtitleConfiguration.Builder(Uri.parse(sub.url))
                            .setMimeType(mime)
                            .setLanguage(sub.lang)
                            .setLabel(sub.lang)
                            .build()
                    }
                    builder.setSubtitleConfigurations(subConfigs)
                }
                if (!currentLink.drmLicenseUrl.isNullOrBlank()) {
                    builder.setDrmConfiguration(
                        Media3MediaItem.DrmConfiguration.Builder(C.WIDEVINE_UUID)
                            .setLicenseUri(currentLink.drmLicenseUrl)
                            .setLicenseRequestHeaders(mergedHeaders)
                            .build()
                    )
                }
                setMediaItem(builder.build())
                if (initialPositionMs > 0L) {
                    seekTo(initialPositionMs)
                }
                if (!appSettings.defaultSubtitlesEnabled) {
                    trackSelectionParameters = trackSelectionParameters.buildUpon()
                        .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                        .build()
                }
                playbackParameters = PlaybackParameters(playbackSpeed)
                playWhenReady = true
                prepare()
            }
    }

    DisposableEffect(exoPlayer) {
        val listener = object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                isBuffering = false
                playerError = "Playback error (${error.errorCodeName}): ${error.message ?: "Stream failed"}"
            }

            override fun onIsPlayingChanged(playingNow: Boolean) {
                isPlaying = playingNow
                if (playingNow) {
                    playerError = null
                    isBuffering = false
                }
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                isBuffering = playbackState == Player.STATE_BUFFERING
                if (playbackState == Player.STATE_ENDED && appSettings.autoPlayNext && hasNextEpisode) {
                    onNextEpisode()
                }
            }

            override fun onTracksChanged(tracks: androidx.media3.common.Tracks) {
                tracksTick++
            }
        }
        exoPlayer.addListener(listener)
        onDispose {
            onSaveProgress(exoPlayer.currentPosition, exoPlayer.duration.coerceAtLeast(0L))
            exoPlayer.removeListener(listener)
            exoPlayer.release()
            activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            activity?.window?.let { win ->
                val lp = win.attributes
                lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
                win.attributes = lp
            }
        }
    }

    // Apply playback speed updates
    LaunchedEffect(playbackSpeed, exoPlayer) {
        exoPlayer.playbackParameters = PlaybackParameters(playbackSpeed)
    }

    // Poll position/duration smoothly + periodic save every 5s
    LaunchedEffect(exoPlayer) {
        var saveTicker = 0
        while (true) {
            delay(500)
            if (!isScrubbing) {
                positionMs = exoPlayer.currentPosition.coerceAtLeast(0L)
            }
            durationMs = exoPlayer.duration.coerceAtLeast(0L)
            saveTicker++
            if (saveTicker >= 10 && exoPlayer.isPlaying) {
                saveTicker = 0
                onSaveProgress(exoPlayer.currentPosition, exoPlayer.duration.coerceAtLeast(0L))
            }
        }
    }

    // Auto-hide HUD after 3.5s while playing
    LaunchedEffect(hudVisible, hudInteractionTick, isPlaying, locked) {
        if (hudVisible && isPlaying && !showServerDialog && !showSpeedDialog && !showSubtitleDialog) {
            delay(3500)
            hudVisible = false
        }
    }

    // Auto-clear transient gesture feedback badge
    LaunchedEffect(gestureFeedback) {
        if (gestureFeedback != null) {
            delay(900)
            gestureFeedback = null
        }
    }

    val resizeModeConst = when (resizeModeIndex) {
        1 -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
        2 -> AspectRatioFrameLayout.RESIZE_MODE_FILL
        else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
    }
    val resizeLabel = when (resizeModeIndex) {
        1 -> "Zoom"
        2 -> "Fill"
        else -> "Fit"
    }

    val textTracks = remember(tracksTick, exoPlayer) {
        val list = mutableListOf<SubtitleTrackChoice>()
        val groups = exoPlayer.currentTracks.groups
        for (gIdx in 0 until groups.size) {
            val g = groups[gIdx]
            if (g.type == C.TRACK_TYPE_TEXT) {
                for (tIdx in 0 until g.length) {
                    val fmt = g.getTrackFormat(tIdx)
                    val label = listOfNotNull(fmt.label, fmt.language)
                        .distinct()
                        .joinToString(" · ")
                        .ifBlank { "Subtitle ${list.size + 1}" }
                    list.add(SubtitleTrackChoice(label, gIdx, tIdx, g.isTrackSelected(tIdx)))
                }
            }
        }
        list
    }

    val seekByDelta: (Int) -> Unit = { deltaSec ->
        val dur = exoPlayer.duration.takeIf { it > 0L } ?: Long.MAX_VALUE
        val target = (exoPlayer.currentPosition + deltaSec * 1000L).coerceIn(0L, dur)
        exoPlayer.seekTo(target)
        positionMs = target
        hudInteractionTick++
        gestureFeedback = if (deltaSec >= 0) "+${deltaSec}s" else "${deltaSec}s"
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .onSizeChanged { containerSize = it }
            .pointerInput(locked, appSettings.playerGesturesEnabled, containerSize) {
                detectTapGestures(
                    onTap = {
                        hudVisible = !hudVisible
                        if (hudVisible) hudInteractionTick++
                    },
                    onDoubleTap = { offset ->
                        if (!locked && appSettings.playerGesturesEnabled && containerSize.width > 0) {
                            val isLeft = offset.x < containerSize.width / 2f
                            seekByDelta(if (isLeft) -appSettings.seekIncrementSec else appSettings.seekIncrementSec)
                        }
                    },
                )
            }
            .pointerInput(locked, appSettings.playerGesturesEnabled, containerSize) {
                if (!locked && appSettings.playerGesturesEnabled) {
                    var isLeftHalf = true
                    var dragAccum = 0f
                    detectVerticalDragGestures(
                        onDragStart = { startOffset ->
                            isLeftHalf = containerSize.width <= 0 || startOffset.x < containerSize.width / 2f
                            dragAccum = 0f
                        },
                        onVerticalDrag = { _, dragAmount ->
                            val heightPx = containerSize.height.coerceAtLeast(300).toFloat()
                            val deltaFraction = -dragAmount / (heightPx * 0.7f)
                            if (isLeftHalf) {
                                currentBrightness = (currentBrightness + deltaFraction).coerceIn(0.05f, 1.0f)
                                activity?.window?.let { win ->
                                    val lp = win.attributes
                                    lp.screenBrightness = currentBrightness
                                    win.attributes = lp
                                }
                                gestureFeedback = "Brightness ${(currentBrightness * 100).toInt()}%"
                            } else if (audioManager != null) {
                                dragAccum += deltaFraction
                                val maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
                                val steps = (dragAccum * maxVol).toInt()
                                if (steps != 0) {
                                    dragAccum -= steps.toFloat() / maxVol
                                    val curVol = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
                                    val nextVol = (curVol + steps).coerceIn(0, maxVol)
                                    audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, nextVol, 0)
                                    gestureFeedback = "Volume ${(nextVol * 100) / maxVol}%"
                                } else {
                                    val curVol = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
                                    gestureFeedback = "Volume ${(curVol * 100) / maxVol}%"
                                }
                            }
                        },
                    )
                }
            },
    ) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    useController = false
                    resizeMode = resizeModeConst
                    player = exoPlayer
                }
            },
            update = { view ->
                if (view.player !== exoPlayer) {
                    view.player = exoPlayer
                }
                if (view.resizeMode != resizeModeConst) {
                    view.resizeMode = resizeModeConst
                }
            },
            modifier = Modifier.fillMaxSize(),
        )

        // Buffering Indicator
        if (isBuffering && playerError == null) {
            CircularProgressIndicator(
                color = EmeraldBright,
                modifier = Modifier.align(Alignment.Center),
            )
        }

        // Transient Seek / Brightness / Volume Feedback Pill
        if (gestureFeedback != null) {
            Surface(
                color = Color.Black.copy(alpha = 0.78f),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 84.dp),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    when {
                        gestureFeedback?.startsWith("Brightness") == true ->
                            Icon(Icons.Default.Brightness6, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(18.dp))
                        gestureFeedback?.startsWith("Volume") == true ->
                            Icon(Icons.Default.VolumeUp, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(18.dp))
                    }
                    Text(
                        text = gestureFeedback ?: "",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                    )
                }
            }
        }

        // Playback Error Modal
        if (playerError != null) {
            Surface(
                color = Color.Black.copy(alpha = 0.88f),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(24.dp),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(playerError ?: "", color = ErrorRed, fontSize = 13.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (allLinks.size > 1) {
                            OutlinedButton(onClick = { showServerDialog = true }) {
                                Icon(Icons.Default.Dns, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Switch Server", color = EmeraldBright)
                            }
                        }
                        Button(
                            onClick = { onOpenExternal(currentLink.url) },
                            colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                        ) {
                            Text("Open External")
                        }
                    }
                }
            }
        }

        // Locked Mode Floating Unlock Pill
        AnimatedVisibility(
            visible = locked && hudVisible,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 28.dp),
        ) {
            Button(
                onClick = {
                    locked = false
                    hudInteractionTick++
                },
                colors = ButtonDefaults.buttonColors(containerColor = Color.Black.copy(alpha = 0.82f)),
                shape = RoundedCornerShape(24.dp),
            ) {
                Icon(Icons.Default.LockOpen, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Unlock Controls", color = Color.White, fontSize = 13.sp)
            }
        }

        // Full Unlocked Premium HUD
        AnimatedVisibility(
            visible = !locked && (hudVisible || !isPlaying),
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize(),
        ) {
            Box(modifier = Modifier.fillMaxSize()) {
                // Top Bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.82f), Color.Transparent))
                        )
                        .padding(horizontal = 10.dp, vertical = 22.dp)
                        .align(Alignment.TopCenter),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        IconButton(onClick = onClose) {
                            Icon(Icons.Default.Close, contentDescription = "Close Player", tint = Color.White)
                        }
                        Column(modifier = Modifier.padding(end = 8.dp)) {
                            Text(
                                title,
                                color = Color.White,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 14.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            val activeSrv = currentLink.source.ifBlank { currentLink.name }
                            Text(
                                "$activeSrv · ${currentLink.quality} · ${currentLink.type.uppercase()}",
                                color = EmeraldBright,
                                fontSize = 11.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (allLinks.isNotEmpty()) {
                            TextButton(
                                onClick = {
                                    hudInteractionTick++
                                    showServerDialog = true
                                }
                            ) {
                                Icon(Icons.Default.Dns, contentDescription = "Servers", tint = EmeraldBright, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Servers (${allLinks.size})", color = Color.White, fontSize = 12.sp)
                            }
                        }
                        IconButton(
                            onClick = {
                                locked = true
                                hudVisible = true
                            }
                        ) {
                            Icon(Icons.Default.Lock, contentDescription = "Lock Controls", tint = Color.White)
                        }
                        IconButton(
                            onClick = {
                                isLandscape = !isLandscape
                                activity?.requestedOrientation = if (isLandscape) {
                                    ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                                } else {
                                    ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                                }
                                hudInteractionTick++
                            }
                        ) {
                            Icon(
                                imageVector = if (isLandscape) Icons.Default.FullscreenExit else Icons.Default.Fullscreen,
                                contentDescription = "Orientation",
                                tint = Color.White,
                            )
                        }
                    }
                }

                // Center Transport Buttons
                if (playerError == null && !isBuffering) {
                    Row(
                        modifier = Modifier.align(Alignment.Center),
                        horizontalArrangement = Arrangement.spacedBy(26.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            color = Color.Black.copy(alpha = 0.62f),
                            shape = CircleShape,
                            modifier = Modifier
                                .size(52.dp)
                                .clickable { seekByDelta(-appSettings.seekIncrementSec) },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Default.Replay10, contentDescription = "Rewind", tint = Color.White, modifier = Modifier.size(28.dp))
                            }
                        }

                        Surface(
                            color = EmeraldAccent,
                            shape = CircleShape,
                            modifier = Modifier
                                .size(66.dp)
                                .clickable {
                                    hudInteractionTick++
                                    if (exoPlayer.isPlaying) exoPlayer.pause() else exoPlayer.play()
                                },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                                    contentDescription = if (isPlaying) "Pause" else "Play",
                                    tint = Color.White,
                                    modifier = Modifier.size(34.dp),
                                )
                            }
                        }

                        Surface(
                            color = Color.Black.copy(alpha = 0.62f),
                            shape = CircleShape,
                            modifier = Modifier
                                .size(52.dp)
                                .clickable { seekByDelta(appSettings.seekIncrementSec) },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Default.Forward10, contentDescription = "Forward", tint = Color.White, modifier = Modifier.size(28.dp))
                            }
                        }
                    }
                }

                // Bottom Controls Bar
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .align(Alignment.BottomCenter)
                        .background(
                            Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.90f)))
                        )
                        .padding(horizontal = 14.dp, vertical = 16.dp),
                ) {
                    val displayedPos = if (isScrubbing) scrubPositionMs else positionMs
                    val maxSlider = durationMs.coerceAtLeast(1L).toFloat()

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(formatAndroidClock(displayedPos), color = Color.White, fontSize = 11.sp)
                        Slider(
                            value = displayedPos.toFloat().coerceIn(0f, maxSlider),
                            onValueChange = { v ->
                                isScrubbing = true
                                scrubPositionMs = v.toLong()
                                hudInteractionTick++
                            },
                            onValueChangeFinished = {
                                exoPlayer.seekTo(scrubPositionMs)
                                positionMs = scrubPositionMs
                                isScrubbing = false
                                hudInteractionTick++
                            },
                            valueRange = 0f..maxSlider,
                            colors = SliderDefaults.colors(
                                thumbColor = EmeraldBright,
                                activeTrackColor = EmeraldBright,
                                inactiveTrackColor = Color.White.copy(alpha = 0.25f),
                            ),
                            modifier = Modifier.weight(1f),
                        )
                        Text(formatAndroidClock(durationMs), color = MutedText, fontSize = 11.sp)
                    }

                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        item {
                            PlayerHudChip(
                                icon = Icons.Default.Speed,
                                label = "${playbackSpeed}x",
                                onClick = {
                                    hudInteractionTick++
                                    showSpeedDialog = true
                                },
                            )
                        }
                        item {
                            PlayerHudChip(
                                icon = Icons.Default.Dns,
                                label = "Servers",
                                onClick = {
                                    hudInteractionTick++
                                    showServerDialog = true
                                },
                            )
                        }
                        item {
                            PlayerHudChip(
                                icon = Icons.Default.Subtitles,
                                label = "CC",
                                onClick = {
                                    hudInteractionTick++
                                    showSubtitleDialog = true
                                },
                            )
                        }
                        item {
                            PlayerHudChip(
                                icon = Icons.Default.AspectRatio,
                                label = resizeLabel,
                                onClick = {
                                    hudInteractionTick++
                                    resizeModeIndex = (resizeModeIndex + 1) % 3
                                },
                            )
                        }
                        if (hasNextEpisode) {
                            item {
                                PlayerHudChip(
                                    icon = Icons.Default.SkipNext,
                                    label = "Next Ep",
                                    highlight = true,
                                    onClick = { onNextEpisode() },
                                )
                            }
                        }
                        item {
                            PlayerHudChip(
                                icon = Icons.Default.OpenInNew,
                                label = "External",
                                onClick = { onOpenExternal(currentLink.url) },
                            )
                        }
                    }
                }
            }
        }
    }

    // Servers Picker Dialog (Preserves playback timestamp!)
    if (showServerDialog) {
        AlertDialog(
            onDismissRequest = { showServerDialog = false },
            containerColor = CardSurface,
            titleContentColor = Color.White,
            title = { Text("Choose Server (${allLinks.size})") },
            text = {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    itemsIndexed(allLinks) { idx, candidate ->
                        val active = candidate.url == currentLink.url
                        val srvName = candidate.source.ifBlank { candidate.name }.ifBlank { "Server ${idx + 1}" }
                        val host = runCatching { Uri.parse(candidate.url).host ?: "" }.getOrDefault("")
                        Surface(
                            color = if (active) EmeraldAccent.copy(alpha = 0.22f) else CardElevated,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    val resumeAt = exoPlayer.currentPosition.coerceAtLeast(0L)
                                    currentLink = candidate
                                    onSelectLink(candidate, resumeAt)
                                    showServerDialog = false
                                },
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                                    Text(
                                        srvName,
                                        color = if (active) EmeraldBright else Color.White,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 13.sp,
                                    )
                                    Text(
                                        listOfNotNull(
                                            candidate.quality.takeIf { it.isNotBlank() },
                                            candidate.type.uppercase(),
                                            host.takeIf { it.isNotBlank() },
                                        ).joinToString(" · "),
                                        color = MutedText,
                                        fontSize = 11.sp,
                                    )
                                }
                                if (active) {
                                    Icon(Icons.Default.Check, contentDescription = "Active", tint = EmeraldBright, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showServerDialog = false }) {
                    Text("Close", color = MutedText)
                }
            },
        )
    }

    // Playback Speed Dialog
    if (showSpeedDialog) {
        AlertDialog(
            onDismissRequest = { showSpeedDialog = false },
            containerColor = CardSurface,
            titleContentColor = Color.White,
            title = { Text("Playback Speed") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppSettings.VALID_SPEEDS.forEach { spd ->
                        val active = playbackSpeed == spd
                        Surface(
                            color = if (active) EmeraldAccent.copy(alpha = 0.22f) else CardElevated,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    playbackSpeed = spd
                                    showSpeedDialog = false
                                },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = if (spd == 1.0f) "1.0x (Normal)" else "${spd}x",
                                    color = if (active) EmeraldBright else Color.White,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 13.sp,
                                )
                                if (active) {
                                    Icon(Icons.Default.Check, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showSpeedDialog = false }) {
                    Text("Close", color = MutedText)
                }
            },
        )
    }

    // Subtitles / CC Dialog
    if (showSubtitleDialog) {
        AlertDialog(
            onDismissRequest = { showSubtitleDialog = false },
            containerColor = CardSurface,
            titleContentColor = Color.White,
            title = { Text("Subtitles / CC") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    val anySelected = textTracks.any { it.selected }
                    Surface(
                        color = if (!anySelected) EmeraldAccent.copy(alpha = 0.22f) else CardElevated,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters.buildUpon()
                                    .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                                    .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                                    .build()
                                tracksTick++
                                showSubtitleDialog = false
                            },
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Off", color = if (!anySelected) EmeraldBright else Color.White, fontSize = 13.sp)
                            if (!anySelected) Icon(Icons.Default.Check, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(18.dp))
                        }
                    }

                    if (textTracks.isEmpty()) {
                        Text(
                            "No embedded or external subtitle tracks detected for this server.",
                            color = MutedText,
                            fontSize = 12.sp,
                        )
                    } else {
                        textTracks.forEach { opt ->
                            Surface(
                                color = if (opt.selected) EmeraldAccent.copy(alpha = 0.22f) else CardElevated,
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        val group = exoPlayer.currentTracks.groups.getOrNull(opt.groupIndex)
                                        if (group != null) {
                                            exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters.buildUpon()
                                                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                                                .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                                                .addOverride(TrackSelectionOverride(group.mediaTrackGroup, opt.trackIndex))
                                                .build()
                                            tracksTick++
                                        }
                                        showSubtitleDialog = false
                                    },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(opt.label, color = if (opt.selected) EmeraldBright else Color.White, fontSize = 13.sp)
                                    if (opt.selected) Icon(Icons.Default.Check, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showSubtitleDialog = false }) {
                    Text("Close", color = MutedText)
                }
            },
        )
    }
}

@Composable
private fun PlayerHudChip(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    highlight: Boolean = false,
    onClick: () -> Unit,
) {
    Surface(
        color = if (highlight) EmeraldAccent else Color.White.copy(alpha = 0.14f),
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 11.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
            Text(label, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 11.sp)
        }
    }
}

@Composable
private fun NetworkPoster(url: String?, modifier: Modifier = Modifier) {
    val cached = remember(url) {
        if (!url.isNullOrBlank()) PosterMemoryCache.get(url) else null
    }
    var bitmap by remember(url) { mutableStateOf<Bitmap?>(cached) }

    LaunchedEffect(url) {
        if (!url.isNullOrBlank() && url.startsWith("http")) {
            val existing = PosterMemoryCache.get(url)
            if (existing != null) {
                bitmap = existing
                return@LaunchedEffect
            }
            val loaded = withContext(Dispatchers.IO) {
                runCatching {
                    val req = Request.Builder()
                        .url(url)
                        .header("User-Agent", USER_AGENT)
                        .build()
                    HttpHelper.client.newCall(req).execute().use { res ->
                        res.body?.byteStream()?.use { BitmapFactory.decodeStream(it) }
                    }
                }.getOrNull()
            }
            if (loaded != null) {
                PosterMemoryCache.put(url, loaded)
                bitmap = loaded
            }
        } else {
            bitmap = null
        }
    }

    Box(
        modifier = modifier.background(Color(0xFF18201D)),
        contentAlignment = Alignment.Center,
    ) {
        val bmp = bitmap
        if (bmp != null) {
            Image(
                bitmap = bmp.asImageBitmap(),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            Icon(
                Icons.Default.Movie,
                contentDescription = null,
                tint = Color(0xFF4B5563),
                modifier = Modifier.size(34.dp),
            )
        }
    }
}
