package com.example

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioManager
import android.media.audiofx.LoudnessEnhancer
import android.net.Uri
import android.os.Build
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
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.isSystemInDarkTheme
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
import androidx.compose.material.icons.automirrored.filled.PlaylistPlay
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AspectRatio
import androidx.compose.material.icons.filled.Audiotrack
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Brightness6
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Dns
import androidx.compose.material.icons.filled.Equalizer
import androidx.compose.material.icons.filled.Extension
import androidx.compose.material.icons.filled.Forward10
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.FullscreenExit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PictureInPictureAlt
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Storage
import androidx.compose.material.icons.filled.Subtitles
import androidx.compose.material.icons.filled.Timer
import androidx.compose.material.icons.filled.VolumeOff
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
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.media3.common.C
import androidx.media3.common.MediaItem as Media3MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultRenderersFactory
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
import kotlin.math.abs

private data class SpidyPalette(
    val isDark: Boolean,
    val bg: Color,
    val card: Color,
    val elevated: Color,
    val text: Color,
    val muted: Color,
    val accent: Color,
    val accentBright: Color,
    val divider: Color,
    val danger: Color,
    val successBg: Color,
    val errorBg: Color,
    val posterPlaceholder: Color,
)

private val DarkPalette = SpidyPalette(
    isDark = true,
    bg = Color(0xFF000000),
    card = Color(0xFF111111),
    elevated = Color(0xFF1A1A1A),
    text = Color.White,
    muted = Color(0xFFA3A3A3),
    accent = Color.White,
    accentBright = Color.White,
    divider = Color.White.copy(alpha = 0.12f),
    danger = Color(0xFFE5E5E5),
    successBg = Color(0xFF1A1A1A),
    errorBg = Color(0xFF1A1A1A),
    posterPlaceholder = Color(0xFF141414),
)

private val LightPalette = SpidyPalette(
    isDark = false,
    bg = Color(0xFFFFFFFF),
    card = Color(0xFFF5F5F5),
    elevated = Color(0xFFEBEBEB),
    text = Color.Black,
    muted = Color(0xFF525252),
    accent = Color.Black,
    accentBright = Color.Black,
    divider = Color.Black.copy(alpha = 0.12f),
    danger = Color(0xFF262626),
    successBg = Color(0xFFEBEBEB),
    errorBg = Color(0xFFEBEBEB),
    posterPlaceholder = Color(0xFFE5E5E5),
)

private fun accentContentColor(palette: SpidyPalette): Color =
    if (palette.isDark) Color.Black else Color.White

private fun isMagnetOrTorrent(rawUrl: String): Boolean {
    val clean = rawUrl.trim().lowercase()
    val withoutQuery = clean.substringBefore("?").substringBefore("#")
    return clean.startsWith("magnet:") || withoutQuery.endsWith(".torrent")
}

private fun launchStreamOrTorrent(
    context: Context,
    vm: SpidyViewModel,
    rawUrl: String,
    title: String = "",
) {
    val clean = rawUrl.trim()
    if (clean.isBlank()) return
    if (isMagnetOrTorrent(clean)) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(clean)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val opened = runCatching { context.startActivity(intent) }.isSuccess
        if (!opened) {
            android.widget.Toast.makeText(
                context,
                "Install TorrServe MatriX or a torrent player (Flud/LibreTorrent) to open magnet/.torrent links.",
                android.widget.Toast.LENGTH_LONG,
            ).show()
        }
    } else {
        vm.playDirectUrl(clean, title)
    }
}

private val LocalSpidyPalette = staticCompositionLocalOf { DarkPalette }

private val PosterMemoryCache = object : LruCache<String, Bitmap>(24 * 1024) {
    override fun sizeOf(key: String, value: Bitmap): Int = (value.byteCount / 1024).coerceAtLeast(1)
}

class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CommonActivity.activity = this
        enableEdgeToEdge()
        setContent {
            SpidyStreamAndroidApp()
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
    val activity = context as? Activity
    val systemDark = isSystemInDarkTheme()
    val isDark = when (vm.appSettings.themeMode) {
        "light" -> false
        "dark" -> true
        else -> systemDark
    }
    val palette = if (isDark) DarkPalette else LightPalette

    var showAddRepoDialog by remember { mutableStateOf(false) }
    var showSafetyDialog by remember { mutableStateOf(false) }
    var showDirectUrlDialog by remember { mutableStateOf(false) }
    var repoUrlInput by remember { mutableStateOf("") }
    var directUrlInput by remember { mutableStateOf("") }
    var directTitleInput by remember { mutableStateOf("") }

    val playingLink = vm.playingLink
    val details = vm.activeDetails

    SideEffect {
        activity?.window?.let { win ->
            val controller = WindowCompat.getInsetsController(win, win.decorView)
            val useDarkBars = !isDark && playingLink == null
            controller.isAppearanceLightStatusBars = useDarkBars
            controller.isAppearanceLightNavigationBars = useDarkBars
        }
    }

    MyApplicationTheme(darkTheme = isDark, dynamicColor = false) {
        CompositionLocalProvider(LocalSpidyPalette provides palette) {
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
                            val mxIntent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                                setDataAndType(Uri.parse(url), "video/*")
                                `package` = "com.mxtech.videoplayer.ad"
                            }
                            val mxProIntent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                                setDataAndType(Uri.parse(url), "video/*")
                                `package` = "com.mxtech.videoplayer.pro"
                            }
                            val genericIntent = Intent(Intent.ACTION_VIEW).apply {
                                setDataAndType(Uri.parse(url), "video/*")
                            }
                            runCatching { context.startActivity(mxIntent) }
                                .recoverCatching { context.startActivity(mxProIntent) }
                                .recoverCatching { context.startActivity(genericIntent) }
                                .recoverCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                        },
                    )
                }
                return@CompositionLocalProvider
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
                return@CompositionLocalProvider
            }

            Scaffold(
                containerColor = palette.bg,
                topBar = {
                    TopAppBar(
                        title = {
                            Column {
                                Text(
                                    text = "SPIDY STREAM",
                                    color = palette.text,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 18.sp,
                                )
                                val subtitle = when (vm.currentTab) {
                                    MainTab.HOME -> vm.activeProvider?.name ?: "Extensions Required"
                                    MainTab.SEARCH -> "Global Search (${vm.providers.size} active)"
                                    MainTab.LIBRARY -> "Watchlist & History"
                                    MainTab.EXTENSIONS -> "Repositories & .cs3 Plugins"
                                    MainTab.SETTINGS -> "Player, Theme, Security & Storage"
                                }
                                Text(
                                    text = subtitle,
                                    color = palette.accentBright,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        },
                        colors = TopAppBarDefaults.topAppBarColors(containerColor = palette.card),
                        actions = {
                            IconButton(
                                onClick = {
                                    val nextTheme = if (isDark) "light" else "dark"
                                    vm.updateSettings { it.copy(themeMode = nextTheme) }
                                }
                            ) {
                                Icon(
                                    imageVector = if (isDark) Icons.Default.LightMode else Icons.Default.DarkMode,
                                    contentDescription = if (isDark) "Switch to Light Mode" else "Switch to Dark Mode",
                                    tint = palette.text,
                                )
                            }
                            IconButton(onClick = { showDirectUrlDialog = true }) {
                                Icon(Icons.Default.Link, contentDescription = "Play Network Stream URL", tint = palette.accentBright)
                            }
                            IconButton(
                                onClick = {
                                    vm.runSafetyCheckAndHeal()
                                    showSafetyDialog = true
                                }
                            ) {
                                Icon(Icons.Default.Shield, contentDescription = "Security Shield", tint = palette.accentBright)
                            }
                            IconButton(onClick = { vm.selectTab(MainTab.SETTINGS) }) {
                                Icon(
                                    Icons.Default.Settings,
                                    contentDescription = "Settings",
                                    tint = if (vm.currentTab == MainTab.SETTINGS) palette.accentBright else palette.text,
                                )
                            }
                            IconButton(onClick = { showAddRepoDialog = true }) {
                                Icon(Icons.Default.Add, contentDescription = "Add Extension Repo", tint = palette.accentBright)
                            }
                        },
                    )
                },
                bottomBar = {
                    NavigationBar(containerColor = palette.card) {
                        NavigationBarItem(
                            selected = vm.currentTab == MainTab.HOME,
                            onClick = { vm.selectTab(MainTab.HOME) },
                            icon = { Icon(Icons.Default.Home, contentDescription = "Home") },
                            label = { Text("Home", fontSize = 10.sp, maxLines = 1) },
                            colors = navBarColors(palette),
                        )
                        NavigationBarItem(
                            selected = vm.currentTab == MainTab.SEARCH,
                            onClick = { vm.selectTab(MainTab.SEARCH) },
                            icon = { Icon(Icons.Default.Search, contentDescription = "Search") },
                            label = { Text("Search", fontSize = 10.sp, maxLines = 1) },
                            colors = navBarColors(palette),
                        )
                        NavigationBarItem(
                            selected = vm.currentTab == MainTab.LIBRARY,
                            onClick = { vm.selectTab(MainTab.LIBRARY) },
                            icon = { Icon(Icons.Default.Bookmark, contentDescription = "Library") },
                            label = { Text("Library", fontSize = 10.sp, maxLines = 1) },
                            colors = navBarColors(palette),
                        )
                        NavigationBarItem(
                            selected = vm.currentTab == MainTab.EXTENSIONS,
                            onClick = { vm.selectTab(MainTab.EXTENSIONS) },
                            icon = { Icon(Icons.Default.Extension, contentDescription = "Extensions") },
                            label = { Text("Plugins", fontSize = 10.sp, maxLines = 1) },
                            colors = navBarColors(palette),
                        )
                        NavigationBarItem(
                            selected = vm.currentTab == MainTab.SETTINGS,
                            onClick = { vm.selectTab(MainTab.SETTINGS) },
                            icon = { Icon(Icons.Default.Settings, contentDescription = "Settings") },
                            label = { Text("Settings", fontSize = 10.sp, maxLines = 1) },
                            colors = navBarColors(palette),
                        )
                    }
                },
            ) { innerPadding ->
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                        .background(palette.bg)
                ) {
                    when (vm.currentTab) {
                        MainTab.HOME -> HomeTabScreen(
                            vm = vm,
                            onOpenAddRepo = { showAddRepoDialog = true },
                            onOpenPlayUrl = { showDirectUrlDialog = true },
                        )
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
                            onOpenPlayUrl = { showDirectUrlDialog = true },
                        )
                    }
                    if (vm.loading || vm.addingRepo || vm.installingPluginId != null) {
                        LinearProgressIndicator(
                            color = palette.accentBright,
                            trackColor = palette.card,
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
                    containerColor = palette.card,
                    titleContentColor = palette.text,
                    textContentColor = palette.text,
                    title = { Text("Security Shield & Auto-Heal") },
                    text = {
                        Text(
                            text = report?.summary ?: "Scan complete.",
                            color = palette.muted,
                            fontSize = 13.sp,
                        )
                    },
                    confirmButton = {
                        Button(
                            onClick = { vm.runSafetyCheckAndHeal() },
                            colors = ButtonDefaults.buttonColors(containerColor = palette.accent, contentColor = accentContentColor(palette)),
                        ) {
                            Text("Rescan")
                        }
                    },
                    dismissButton = {
                        TextButton(onClick = { showSafetyDialog = false }) {
                            Text("Close", color = palette.muted)
                        }
                    },
                )
            }

            if (showDirectUrlDialog) {
                AlertDialog(
                    onDismissRequest = { showDirectUrlDialog = false },
                    containerColor = palette.card,
                    titleContentColor = palette.text,
                    textContentColor = palette.text,
                    title = { Text("Play Stream / Magnet / Torrent") },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                "Paste an HTTP/HTTPS stream (.m3u8, .mp4, .mpd), magnet:? link, or .torrent URL. Magnet & torrent links open directly in TorrServe or your installed torrent player.",
                                color = palette.muted,
                                fontSize = 12.sp,
                            )
                            OutlinedTextField(
                                value = directUrlInput,
                                onValueChange = { directUrlInput = it },
                                placeholder = { Text("https://.../.m3u8 or magnet:?xt=urn:btih:...", fontSize = 12.sp) },
                                singleLine = true,
                                colors = themedTextFieldColors(palette),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = directTitleInput,
                                onValueChange = { directTitleInput = it },
                                placeholder = { Text("Optional stream title", fontSize = 12.sp) },
                                singleLine = true,
                                colors = themedTextFieldColors(palette),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    },
                    confirmButton = {
                        Button(
                            onClick = {
                                val u = directUrlInput
                                val t = directTitleInput
                                showDirectUrlDialog = false
                                directUrlInput = ""
                                directTitleInput = ""
                                launchStreamOrTorrent(context, vm, u, t)
                            },
                            enabled = directUrlInput.isNotBlank(),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.accent, contentColor = accentContentColor(palette)),
                        ) {
                            Text(if (isMagnetOrTorrent(directUrlInput)) "Open Torrent" else "Play Now")
                        }
                    },
                    dismissButton = {
                        TextButton(onClick = { showDirectUrlDialog = false }) {
                            Text("Cancel", color = palette.muted)
                        }
                    },
                )
            }

            if (showAddRepoDialog) {
                AlertDialog(
                    onDismissRequest = { showAddRepoDialog = false },
                    containerColor = palette.card,
                    titleContentColor = palette.text,
                    textContentColor = palette.text,
                    title = { Text("Add Extension Repository") },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                "Paste a CloudStream repo JSON URL (with pluginLists/.cs3 plugins) or a Stremio addon manifest URL.",
                                color = palette.muted,
                                fontSize = 12.sp,
                            )
                            OutlinedTextField(
                                value = repoUrlInput,
                                onValueChange = { repoUrlInput = it },
                                placeholder = { Text("https://.../CNC.json") },
                                singleLine = true,
                                colors = themedTextFieldColors(palette),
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
                            colors = ButtonDefaults.buttonColors(containerColor = palette.accent, contentColor = accentContentColor(palette)),
                        ) {
                            Text("Add Repo")
                        }
                    },
                    dismissButton = {
                        TextButton(onClick = { showAddRepoDialog = false }) {
                            Text("Cancel", color = palette.muted)
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun themedTextFieldColors(palette: SpidyPalette) = OutlinedTextFieldDefaults.colors(
    focusedTextColor = palette.text,
    unfocusedTextColor = palette.text,
    focusedPlaceholderColor = palette.muted,
    unfocusedPlaceholderColor = palette.muted,
    focusedBorderColor = palette.accentBright,
    unfocusedBorderColor = palette.divider,
    cursorColor = palette.accentBright,
)

@Composable
private fun navBarColors(palette: SpidyPalette) = NavigationBarItemDefaults.colors(
    selectedIconColor = palette.accentBright,
    selectedTextColor = palette.accentBright,
    indicatorColor = palette.accent.copy(alpha = 0.16f),
    unselectedIconColor = palette.muted,
    unselectedTextColor = palette.muted,
)

@Composable
private fun chipColors(palette: SpidyPalette, elevated: Boolean = false) = FilterChipDefaults.filterChipColors(
    selectedContainerColor = palette.accent,
    selectedLabelColor = accentContentColor(palette),
    containerColor = if (elevated) palette.elevated else palette.card,
    labelColor = palette.text,
)

@Composable
private fun HomeTabScreen(
    vm: SpidyViewModel,
    onOpenAddRepo: () -> Unit,
    onOpenPlayUrl: () -> Unit,
) {
    val palette = LocalSpidyPalette.current
    var showPluginSheet by remember { mutableStateOf(false) }

    if (vm.providers.isEmpty()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            contentAlignment = Alignment.Center,
        ) {
            Surface(
                color = palette.card,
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
                        tint = palette.accentBright,
                        modifier = Modifier.size(44.dp),
                    )
                    Text(
                        text = "No Extension Plugins Active",
                        color = palette.text,
                        fontWeight = FontWeight.Bold,
                        fontSize = 17.sp,
                    )
                    Text(
                        text = "Only content from repositories and .cs3 plugins you install appears here — or play any direct .m3u8/.mp4/magnet link.",
                        color = palette.muted,
                        fontSize = 13.sp,
                        textAlign = TextAlign.Center,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            onClick = { vm.selectTab(MainTab.EXTENSIONS) },
                            colors = ButtonDefaults.buttonColors(
                                containerColor = palette.accent,
                                contentColor = accentContentColor(palette),
                            ),
                        ) {
                            Text("Extensions")
                        }
                        OutlinedButton(onClick = onOpenAddRepo) {
                            Text("Add Repo", color = palette.text)
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = onOpenPlayUrl) {
                            Icon(Icons.Default.Link, contentDescription = null, tint = palette.text, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Play URL / Magnet", color = palette.text, fontSize = 12.sp)
                        }
                        TextButton(onClick = { vm.selectTab(MainTab.SETTINGS) }) {
                            Icon(Icons.Default.Settings, contentDescription = null, tint = palette.text, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Settings", color = palette.text, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
        return
    }

    Box(modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(top = 12.dp, bottom = 92.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (vm.errorMessage != null) {
                item {
                    Text(
                        text = vm.errorMessage ?: "",
                        color = palette.muted,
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
                            color = palette.text,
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
                                    color = palette.card,
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier
                                        .width(190.dp)
                                        .clickable { vm.resumeHistory(entry) },
                                ) {
                                    Column(modifier = Modifier.padding(10.dp)) {
                                        Text(
                                            text = entry.title,
                                            color = palette.text,
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 13.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = entry.providerName,
                                            color = palette.muted,
                                            fontSize = 11.sp,
                                            maxLines = 1,
                                        )
                                        if (entry.durationMs > 0L) {
                                            val progress = (entry.positionMs.toFloat() / entry.durationMs.toFloat()).coerceIn(0f, 1f)
                                            Spacer(Modifier.height(6.dp))
                                            LinearProgressIndicator(
                                                progress = { progress },
                                                color = palette.accentBright,
                                                trackColor = palette.divider,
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
                        CircularProgressIndicator(color = palette.accent)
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
                                color = palette.text,
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                text = "${section.items.size} titles",
                                color = palette.muted,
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
                            border = BorderStroke(1.dp, palette.divider),
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp),
                        ) {
                            Text(
                                text = if (vm.loading) "Loading more..." else "Load Page ${vm.currentPage + 1}",
                                color = palette.text,
                            )
                        }
                    }
                }
            }
        }

        // Bottom-right floating Plugin picker pill
        Surface(
            onClick = { showPluginSheet = true },
            color = if (palette.isDark) Color(0xFF1A1A1A).copy(alpha = 0.94f) else Color(0xFFEBEBEB).copy(alpha = 0.96f),
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, palette.divider),
            shadowElevation = 6.dp,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 16.dp, bottom = 16.dp),
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(
                    Icons.Default.Menu,
                    contentDescription = "Choose Plugin",
                    tint = palette.text,
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = vm.activeProvider?.name ?: "Plugins",
                    color = palette.text,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        // Bottom Plugins Picker Sheet Overlay
        AnimatedVisibility(
            visible = showPluginSheet,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize(),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.65f))
                    .clickable { showPluginSheet = false },
            )
        }

        AnimatedVisibility(
            visible = showPluginSheet,
            enter = slideInVertically(initialOffsetY = { it }),
            exit = slideOutVertically(targetOffsetY = { it }),
            modifier = Modifier.align(Alignment.BottomCenter),
        ) {
            Surface(
                color = palette.card,
                shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
                border = BorderStroke(1.dp, palette.divider),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Plugins",
                            color = palette.text,
                            fontWeight = FontWeight.Bold,
                            fontSize = 17.sp,
                        )
                        IconButton(onClick = { showPluginSheet = false }) {
                            Icon(Icons.Default.Close, contentDescription = "Close", tint = palette.text)
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Button(
                            onClick = {
                                showPluginSheet = false
                                onOpenPlayUrl()
                            },
                            colors = ButtonDefaults.buttonColors(
                                containerColor = palette.accent,
                                contentColor = accentContentColor(palette),
                            ),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Default.Link, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Play URL / Magnet", fontSize = 12.sp, maxLines = 1)
                        }
                        OutlinedButton(
                            onClick = {
                                showPluginSheet = false
                                vm.loadHome(page = 1, forceRefresh = true)
                            },
                            border = BorderStroke(1.dp, palette.divider),
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = palette.text, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Refresh", color = palette.text, fontSize = 12.sp)
                        }
                    }

                    HorizontalDivider(color = palette.divider)

                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.fillMaxWidth().height(260.dp),
                    ) {
                        item {
                            Surface(
                                color = palette.elevated.copy(alpha = 0.5f),
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        showPluginSheet = false
                                        vm.selectTab(MainTab.EXTENSIONS)
                                    },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("Manage Extensions / Add Repo", color = palette.muted, fontSize = 13.sp)
                                    Icon(Icons.Default.Extension, contentDescription = null, tint = palette.muted, modifier = Modifier.size(16.dp))
                                }
                            }
                        }

                        itemsIndexed(vm.providers) { idx, prov ->
                            val selected = idx == vm.activeProviderIndex
                            Surface(
                                color = if (selected) palette.accent else palette.elevated,
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        vm.selectProvider(idx)
                                        showPluginSheet = false
                                    },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = prov.name,
                                        color = if (selected) accentContentColor(palette) else palette.text,
                                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                        fontSize = 14.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (selected) {
                                        Icon(
                                            Icons.Default.Check,
                                            contentDescription = "Selected",
                                            tint = accentContentColor(palette),
                                            modifier = Modifier.size(18.dp),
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
}

@Composable
private fun SettingsTabScreen(
    vm: SpidyViewModel,
    onClearImageCache: () -> Unit,
    onRunSafetyScan: () -> Unit,
    onOpenPlayUrl: () -> Unit,
) {
    val context = LocalContext.current
    val palette = LocalSpidyPalette.current
    val s = vm.appSettings
    var inlineStreamUrl by remember { mutableStateOf("") }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (vm.statusMessage != null) {
            item {
                Surface(color = palette.successBg, shape = RoundedCornerShape(10.dp)) {
                    Text(
                        text = vm.statusMessage ?: "",
                        color = palette.accentBright,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                    )
                }
            }
        }

        // 0. Theme Mode (Dark / Light / System)
        item {
            Surface(color = palette.card, shape = RoundedCornerShape(14.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Appearance & Theme", color = palette.text, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("dark" to "Dark", "light" to "Light", "system" to "System").forEach { (mode, label) ->
                            FilterChip(
                                selected = s.themeMode == mode,
                                onClick = { vm.updateSettings { it.copy(themeMode = mode) } },
                                label = { Text(label, fontSize = 12.sp) },
                                colors = chipColors(palette, elevated = true),
                            )
                        }
                    }
                }
            }
        }

        // 1. Network Stream / Magnet / Torrent Launcher
        item {
            Surface(color = palette.card, shape = RoundedCornerShape(14.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Network & Torrent Launcher", color = palette.text, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        TextButton(onClick = onOpenPlayUrl) {
                            Text("Full Dialog", color = palette.accentBright, fontSize = 12.sp)
                        }
                    }
                    OutlinedTextField(
                        value = inlineStreamUrl,
                        onValueChange = { inlineStreamUrl = it },
                        placeholder = { Text("https://.../.m3u8, .mp4, or magnet:?xt=...", fontSize = 12.sp) },
                        singleLine = true,
                        colors = themedTextFieldColors(palette),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = {
                            val u = inlineStreamUrl
                            inlineStreamUrl = ""
                            launchStreamOrTorrent(context, vm, u)
                        },
                        enabled = inlineStreamUrl.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(containerColor = palette.accent, contentColor = accentContentColor(palette)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(Icons.Default.PlayArrow, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(if (isMagnetOrTorrent(inlineStreamUrl)) "Open Magnet / Torrent" else "Play Direct Network Stream")
                    }
                }
            }
        }

        // 2. Pro Player & Engine Settings
        item {
            Surface(color = palette.card, shape = RoundedCornerShape(14.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Pro Player & Decoder Engine", color = palette.text, fontWeight = FontWeight.Bold, fontSize = 15.sp)

                    Text("Decoder Engine (MX / MPV / BSPlayer)", color = palette.muted, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("auto" to "Auto", "hw" to "HW+ Hardware", "sw" to "SW Fallback").forEach { (mode, label) ->
                            FilterChip(
                                selected = s.decoderMode == mode,
                                onClick = { vm.updateSettings { it.copy(decoderMode = mode) } },
                                label = { Text(label, fontSize = 12.sp) },
                                colors = chipColors(palette, elevated = true),
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("Default Audio Boost", color = palette.muted, fontSize = 12.sp)
                        Text("${s.audioBoostPercent}%", color = palette.accentBright, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                    Slider(
                        value = s.audioBoostPercent.toFloat(),
                        onValueChange = { v ->
                            val snapped = ((v / 10f).toInt() * 10).coerceIn(100, 200)
                            vm.updateSettings { it.copy(audioBoostPercent = snapped) }
                        },
                        valueRange = 100f..200f,
                        steps = 9,
                        colors = SliderDefaults.colors(
                            thumbColor = palette.accentBright,
                            activeTrackColor = palette.accentBright,
                            inactiveTrackColor = palette.divider,
                        ),
                    )

                    Text("Default Playback Speed", color = palette.muted, fontSize = 12.sp)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(AppSettings.VALID_SPEEDS) { spd ->
                            FilterChip(
                                selected = s.defaultPlaybackSpeed == spd,
                                onClick = { vm.updateSettings { it.copy(defaultPlaybackSpeed = spd) } },
                                label = { Text("${spd}x", fontSize = 12.sp) },
                                colors = chipColors(palette, elevated = true),
                            )
                        }
                    }

                    Text("Skip / Double-Tap Seek Interval", color = palette.muted, fontSize = 12.sp)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(AppSettings.VALID_SEEK_STEPS) { step ->
                            FilterChip(
                                selected = s.seekIncrementSec == step,
                                onClick = { vm.updateSettings { it.copy(seekIncrementSec = step) } },
                                label = { Text("${step}s", fontSize = 12.sp) },
                                colors = chipColors(palette, elevated = true),
                            )
                        }
                    }

                    Text("Preferred Server Quality", color = palette.muted, fontSize = 12.sp)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(AppSettings.VALID_QUALITIES) { q ->
                            FilterChip(
                                selected = s.preferredQuality.equals(q, ignoreCase = true),
                                onClick = { vm.updateSettings { it.copy(preferredQuality = q) } },
                                label = { Text(if (q == "auto") "Auto" else q, fontSize = 12.sp) },
                                colors = chipColors(palette, elevated = true),
                            )
                        }
                    }

                    Text("Default Video Aspect Fit", color = palette.muted, fontSize = 12.sp)
                    val aspectOptions = listOf(0 to "Fit", 1 to "Zoom", 2 to "Fill")
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(aspectOptions) { (mode, label) ->
                            FilterChip(
                                selected = s.defaultResizeMode == mode,
                                onClick = { vm.updateSettings { it.copy(defaultResizeMode = mode) } },
                                label = { Text(label, fontSize = 12.sp) },
                                colors = chipColors(palette, elevated = true),
                            )
                        }
                    }

                    HorizontalDivider(color = palette.divider)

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
                        title = "Pro Gestures (Swipe Seek, Brightness & Volume)",
                        subtitle = "Horizontal swipe seeks timeline, vertical left/right adjusts brightness & volume",
                        checked = s.playerGesturesEnabled,
                        onCheckedChange = { v -> vm.updateSettings { it.copy(playerGesturesEnabled = v) } },
                    )
                    SettingsSwitchRow(
                        title = "Auto-Enable Subtitles",
                        subtitle = "Enable subtitle tracks by default when available",
                        checked = s.defaultSubtitlesEnabled,
                        onCheckedChange = { v -> vm.updateSettings { it.copy(defaultSubtitlesEnabled = v) } },
                    )
                    SettingsSwitchRow(
                        title = "Background / Network Wake Lock",
                        subtitle = "Keep network buffers & audio alive with PiP / screen lock",
                        checked = s.backgroundPlay,
                        onCheckedChange = { v -> vm.updateSettings { it.copy(backgroundPlay = v) } },
                    )
                    SettingsSwitchRow(
                        title = "Auto Frame Rate Matching",
                        subtitle = "Match display refresh rate seamlessly for smooth 24fps/60fps video",
                        checked = s.autoFrameRate,
                        onCheckedChange = { v -> vm.updateSettings { it.copy(autoFrameRate = v) } },
                    )
                }
            }
        }

        // 3. Security & Extensions
        item {
            Surface(color = palette.card, shape = RoundedCornerShape(14.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Security & Extensions", color = palette.text, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Text(
                        "${vm.repos.size} repo(s) · ${vm.installedPlugins.size} installed plugin(s) · ${vm.providers.size} active",
                        color = palette.muted,
                        fontSize = 12.sp,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Button(
                            onClick = onRunSafetyScan,
                            colors = ButtonDefaults.buttonColors(containerColor = palette.accent, contentColor = accentContentColor(palette)),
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
                            Icon(Icons.Default.Extension, contentDescription = null, tint = palette.accentBright, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Manage Plugins", color = palette.accentBright, fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        // 4. Storage & Maintenance
        item {
            Surface(color = palette.card, shape = RoundedCornerShape(14.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Default.Storage, contentDescription = null, tint = palette.accentBright, modifier = Modifier.size(18.dp))
                        Text("Storage & Maintenance", color = palette.text, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = {
                                onClearImageCache()
                                vm.clearAllCaches()
                            },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("Clear Cache", color = palette.text, fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { vm.clearHistory() },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("Clear History", color = palette.danger, fontSize = 12.sp)
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = { vm.clearWatchlist() },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("Clear Watchlist", color = palette.danger, fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { vm.resetSettingsToDefaults() },
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Default.RestartAlt, contentDescription = null, tint = palette.accentBright, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Reset Settings", color = palette.accentBright, fontSize = 12.sp)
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
    val palette = LocalSpidyPalette.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, color = palette.text, fontWeight = FontWeight.Medium, fontSize = 13.sp)
            Text(subtitle, color = palette.muted, fontSize = 11.sp)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = accentContentColor(palette),
                checkedTrackColor = palette.accent,
                uncheckedThumbColor = palette.muted,
                uncheckedTrackColor = palette.elevated,
            ),
        )
    }
}

@Composable
private fun SearchTabScreen(vm: SpidyViewModel) {
    val palette = LocalSpidyPalette.current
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
                Text("Search exact title across installed extensions...", color = palette.muted, fontSize = 13.sp)
            },
            singleLine = true,
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = palette.accentBright) },
            trailingIcon = {
                if (input.isNotEmpty()) {
                    IconButton(
                        onClick = {
                            input = ""
                            vm.search("")
                        }
                    ) {
                        Icon(Icons.Default.Close, contentDescription = "Clear", tint = palette.muted)
                    }
                }
            },
            colors = themedTextFieldColors(palette),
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
                        colors = chipColors(palette),
                    )
                }
                items(vm.providers, key = { it.id }) { prov ->
                    FilterChip(
                        selected = vm.searchProviderFilter == prov.id,
                        onClick = { vm.setSearchFilter(prov.id) },
                        label = { Text(prov.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                        colors = chipColors(palette),
                    )
                }
            }
        }

        if (vm.providers.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("No active extensions to search.", color = palette.text, fontWeight = FontWeight.SemiBold)
                    Button(
                        onClick = { vm.selectTab(MainTab.EXTENSIONS) },
                        colors = ButtonDefaults.buttonColors(containerColor = palette.accent, contentColor = accentContentColor(palette)),
                    ) {
                        Text("Install Extensions")
                    }
                }
            }
            return
        }

        if (vm.searching) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = palette.accent)
            }
            return
        }

        if (vm.searchQuery.isBlank()) {
            Box(modifier = Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                Text(
                    text = "Type a movie, series, or anime name and tap Search on your keyboard to search all active extensions with exact matches first.",
                    color = palette.muted,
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
                        Text(group.provider.name, color = palette.text, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text("${group.items.size} results", color = palette.muted, fontSize = 12.sp)
                    }
                    when {
                        group.error != null -> {
                            Text(group.error, color = palette.danger, fontSize = 12.sp)
                        }
                        group.items.isEmpty() -> {
                            Text("No exact or close matches.", color = palette.muted, fontSize = 12.sp)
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
    val palette = LocalSpidyPalette.current
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Text(
                text = "Watchlist (${vm.watchlist.size})",
                color = palette.text,
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp,
            )
        }

        if (vm.watchlist.isEmpty()) {
            item {
                Text("Bookmark any title on its details page to save it here.", color = palette.muted, fontSize = 13.sp)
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
            HorizontalDivider(color = palette.divider)
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Watch History (${vm.history.size})",
                    color = palette.text,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp,
                )
                if (vm.history.isNotEmpty()) {
                    TextButton(onClick = { vm.clearHistory() }) {
                        Text("Clear", color = palette.danger, fontSize = 12.sp)
                    }
                }
            }
        }

        if (vm.history.isEmpty()) {
            item {
                Text("No playback history yet.", color = palette.muted, fontSize = 13.sp)
            }
        } else {
            items(vm.history, key = { it.mediaUrl }) { entry ->
                Surface(
                    color = palette.card,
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
                            Text(entry.title, color = palette.text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(entry.providerName, color = palette.accentBright, fontSize = 12.sp)
                        }
                        Icon(Icons.Default.PlayArrow, contentDescription = "Resume", tint = palette.accentBright)
                    }
                }
            }
        }
    }
}

@Composable
private fun ExtensionsTabScreen(vm: SpidyViewModel) {
    val palette = LocalSpidyPalette.current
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
            Surface(color = palette.card, shape = RoundedCornerShape(14.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Add Extension Repository", color = palette.text, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Text(
                        "Supports CloudStream3 repo JSON (with pluginLists / .cs3 plugins) and Stremio addon manifests.",
                        color = palette.muted,
                        fontSize = 12.sp,
                    )
                    OutlinedTextField(
                        value = repoInput,
                        onValueChange = { repoInput = it },
                        placeholder = { Text("https://.../CNC.json", fontSize = 12.sp) },
                        singleLine = true,
                        colors = themedTextFieldColors(palette),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = {
                            vm.addRepo(repoInput)
                            repoInput = ""
                        },
                        enabled = !vm.addingRepo && repoInput.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(containerColor = palette.accent, contentColor = accentContentColor(palette)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        if (vm.addingRepo) {
                            CircularProgressIndicator(color = accentContentColor(palette), modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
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

        if (vm.installingPluginId != null) {
            item {
                Surface(color = palette.card, shape = RoundedCornerShape(10.dp), border = BorderStroke(1.dp, palette.divider)) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        CircularProgressIndicator(
                            color = palette.accentBright,
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                        )
                        Text(
                            text = "Installing ${vm.installingPluginId} in background...",
                            color = palette.text,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }
        }

        if (vm.errorMessage != null) {
            item {
                Surface(color = palette.errorBg, shape = RoundedCornerShape(10.dp)) {
                    Text(
                        text = vm.errorMessage ?: "",
                        color = palette.danger,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                    )
                }
            }
        }

        if (vm.statusMessage != null) {
            item {
                Surface(color = palette.successBg, shape = RoundedCornerShape(10.dp)) {
                    Text(
                        text = vm.statusMessage ?: "",
                        color = palette.accentBright,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                    )
                }
            }
        }

        item {
            Text(
                text = "Installed Plugins (${vm.installedPlugins.size})",
                color = palette.text,
                fontWeight = FontWeight.Bold,
                fontSize = 15.sp,
            )
        }

        if (vm.installedPlugins.isEmpty()) {
            item {
                Text("No plugins installed yet. Add a repo above and tap Install on any plugin below.", color = palette.muted, fontSize = 12.sp)
            }
        } else {
            items(vm.installedPlugins, key = { it.plugin.internalName }) { st ->
                Surface(color = palette.card, shape = RoundedCornerShape(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(st.plugin.name, color = palette.text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Text(
                                "${st.plugin.language.uppercase()} · v${st.plugin.version} · API v${st.plugin.apiVersion}",
                                color = palette.muted,
                                fontSize = 11.sp,
                            )
                            if (st.loadError != null) {
                                Text(st.loadError, color = palette.danger, fontSize = 11.sp, maxLines = 2)
                            }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Switch(
                                checked = st.enabled,
                                onCheckedChange = { vm.togglePluginEnabled(st) },
                                colors = SwitchDefaults.colors(
                                    checkedThumbColor = Color.White,
                                    checkedTrackColor = palette.accent,
                                ),
                            )
                            IconButton(onClick = { vm.uninstallPlugin(st.plugin.internalName) }) {
                                Icon(Icons.Default.Delete, contentDescription = "Uninstall", tint = palette.danger)
                            }
                        }
                    }
                }
            }
        }

        if (vm.repos.isNotEmpty()) {
            item {
                HorizontalDivider(color = palette.divider)
                Spacer(Modifier.height(4.dp))
                Text("Available Plugins from Repositories", color = palette.text, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = pluginFilter,
                    onValueChange = { pluginFilter = it },
                    placeholder = { Text("Filter plugins by name...", fontSize = 12.sp) },
                    singleLine = true,
                    colors = themedTextFieldColors(palette),
                    leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = palette.accentBright) },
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
                            colors = chipColors(palette),
                        )
                    }
                }
            }

            vm.repos.forEach { repo ->
                item(key = "header:${repo.url}") {
                    Surface(color = palette.elevated, shape = RoundedCornerShape(12.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(repo.name, color = palette.text, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                Text("${repo.plugins.size} plugins", color = palette.accentBright, fontSize = 11.sp)
                            }
                            Row {
                                IconButton(onClick = { vm.refreshRepo(repo) }) {
                                    Icon(Icons.Default.Refresh, contentDescription = "Refresh Repo", tint = palette.accentBright)
                                }
                                IconButton(onClick = { vm.removeRepo(repo.url) }) {
                                    Icon(Icons.Default.Delete, contentDescription = "Remove Repo", tint = palette.danger)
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
                    Surface(color = palette.card, shape = RoundedCornerShape(10.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                                Text(plug.name, color = palette.text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                val meta = buildList {
                                    add(plug.language.uppercase())
                                    add("v${plug.version}")
                                    if (plug.tvTypes.isNotEmpty()) add(plug.tvTypes.take(2).joinToString("/"))
                                }.joinToString(" · ")
                                Text(meta, color = palette.muted, fontSize = 11.sp)
                                if (plug.description.isNotBlank()) {
                                    Text(plug.description, color = palette.muted, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                }
                            }

                            if (isInstalled) {
                                OutlinedButton(onClick = { vm.uninstallPlugin(plug.internalName) }) {
                                    Text("Uninstall", color = palette.danger, fontSize = 12.sp)
                                }
                            } else {
                                Button(
                                    onClick = { vm.installAndEnablePlugin(plug, repo.url) },
                                    enabled = vm.installingPluginId == null,
                                    colors = ButtonDefaults.buttonColors(containerColor = palette.accent, contentColor = accentContentColor(palette)),
                                ) {
                                    if (isInstalling) {
                                        CircularProgressIndicator(color = accentContentColor(palette), modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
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
    val palette = LocalSpidyPalette.current
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = palette.card,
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
                    color = palette.text,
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
                        color = palette.muted,
                        fontSize = 10.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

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
    val palette = LocalSpidyPalette.current
    val seasons = remember(details.episodes) {
        details.episodes.map { it.season }.distinct().sorted()
    }
    var selectedSeason by remember(details.url) {
        mutableIntStateOf(seasons.firstOrNull() ?: 1)
    }
    var showServersList by remember(details.url) { mutableStateOf(false) }
    val visibleEpisodes = remember(details.episodes, selectedSeason, seasons) {
        if (seasons.size <= 1) details.episodes
        else details.episodes.filter { it.season == selectedSeason }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.bg),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(bottom = 92.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Full-bleed hero backdrop with floating top bar
            item {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(290.dp),
                ) {
                    NetworkPoster(
                        url = details.backdropUrl ?: details.posterUrl,
                        modifier = Modifier.fillMaxSize(),
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    colors = listOf(
                                        Color.Black.copy(alpha = 0.65f),
                                        Color.Transparent,
                                        palette.bg.copy(alpha = 0.85f),
                                        palette.bg,
                                    )
                                )
                            ),
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 8.dp, vertical = 28.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IconButton(onClick = onBack) {
                            Icon(
                                Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = "Back",
                                tint = Color.White,
                            )
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = { showServersList = !showServersList }) {
                                Icon(
                                    Icons.Default.Dns,
                                    contentDescription = "Servers",
                                    tint = Color.White,
                                )
                            }
                            IconButton(onClick = onToggleWatchlist) {
                                Icon(
                                    imageVector = if (inWatchlist) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                                    contentDescription = "Watchlist",
                                    tint = Color.White,
                                )
                            }
                            IconButton(onClick = onRetryLinks) {
                                Icon(
                                    Icons.Default.Refresh,
                                    contentDescription = "Refresh Servers",
                                    tint = Color.White,
                                )
                            }
                        }
                    }
                }
            }

            // Metadata row + title + synopsis
            item {
                Column(
                    modifier = Modifier.padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (details.providerName.isNotBlank()) {
                            Surface(
                                color = palette.card,
                                shape = RoundedCornerShape(6.dp),
                                border = BorderStroke(1.dp, palette.divider),
                            ) {
                                Text(
                                    text = details.providerName,
                                    color = palette.text,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 11.sp,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                )
                            }
                        }
                        val meta = listOfNotNull(
                            details.kind.replaceFirstChar { it.uppercase() }.takeIf { it.isNotBlank() },
                            details.year?.toString(),
                            details.rating?.let { String.format(java.util.Locale.US, "%.1f/10", it) },
                        ).joinToString("  ")
                        if (meta.isNotEmpty()) {
                            Text(meta, color = palette.muted, fontSize = 12.sp)
                        }
                    }

                    Text(
                        text = details.title,
                        color = palette.text,
                        fontWeight = FontWeight.Bold,
                        fontSize = 20.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )

                    if (details.synopsis.isNotBlank()) {
                        Text(
                            text = details.synopsis,
                            color = palette.muted,
                            fontSize = 13.sp,
                            lineHeight = 19.sp,
                            maxLines = 4,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    if (details.genres.isNotEmpty()) {
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            items(details.genres.take(6)) { g ->
                                Surface(
                                    color = palette.card,
                                    shape = RoundedCornerShape(8.dp),
                                    border = BorderStroke(1.dp, palette.divider),
                                ) {
                                    Text(
                                        text = g,
                                        color = palette.text,
                                        fontSize = 11.sp,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Primary full-width Play + secondary Servers buttons (Image 2 style)
            item {
                Column(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Button(
                        onClick = {
                            when {
                                links.isNotEmpty() -> onPlay(links.first())
                                visibleEpisodes.isNotEmpty() -> onSelectEpisode(visibleEpisodes.first().url)
                                else -> onRetryLinks()
                            }
                        },
                        enabled = !loading || links.isNotEmpty(),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = palette.accent,
                            contentColor = accentContentColor(palette),
                        ),
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                    ) {
                        if (loading && links.isEmpty()) {
                            CircularProgressIndicator(
                                color = accentContentColor(palette),
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                            )
                            Spacer(Modifier.width(8.dp))
                            Text("Finding Links...", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        } else {
                            Icon(Icons.Default.PlayArrow, contentDescription = null, modifier = Modifier.size(22.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Play", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                    }

                    Button(
                        onClick = { showServersList = !showServersList },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = palette.elevated,
                            contentColor = palette.text,
                        ),
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                    ) {
                        Icon(Icons.Default.Dns, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = if (links.isEmpty()) "Servers" else "Servers (${links.size})",
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp,
                        )
                    }

                    if (errorMessage != null) {
                        Text(errorMessage, color = palette.muted, fontSize = 12.sp)
                    }
                }
            }

            // Expandable server chooser list
            if (showServersList) {
                if (links.isEmpty()) {
                    item {
                        Surface(
                            color = palette.card,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, palette.divider),
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = if (loading) "Extracting available servers..." else "No Links Found",
                                    color = palette.muted,
                                    fontSize = 12.sp,
                                )
                                if (!loading) {
                                    OutlinedButton(
                                        onClick = onRetryLinks,
                                        border = BorderStroke(1.dp, palette.divider),
                                    ) {
                                        Text("Retry Servers", color = palette.text, fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }
                } else {
                    itemsIndexed(links) { idx, link ->
                        val serverTitle = link.source.ifBlank { link.name }.ifBlank { "Server ${idx + 1}" }
                        val host = runCatching { Uri.parse(link.url).host ?: "" }.getOrDefault("")
                        Surface(
                            color = palette.card,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, palette.divider),
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp)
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
                                        color = palette.text,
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
                                        color = palette.muted,
                                        fontSize = 11.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Surface(color = palette.accent, shape = CircleShape) {
                                    Icon(
                                        Icons.Default.PlayArrow,
                                        contentDescription = "Play on $serverTitle",
                                        tint = accentContentColor(palette),
                                        modifier = Modifier.padding(7.dp).size(16.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            if (details.episodes.isNotEmpty()) {
                item {
                    Column(modifier = Modifier.padding(horizontal = 16.dp)) {
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Episodes (${details.episodes.size})",
                            color = palette.text,
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                        )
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
                                        colors = chipColors(palette),
                                    )
                                }
                            }
                        }
                    }
                }

                items(visibleEpisodes, key = { it.id }) { ep ->
                    Surface(
                        color = palette.card,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, palette.divider),
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp)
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
                                    color = palette.text,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 13.sp,
                                )
                                if (ep.synopsis.isNotBlank()) {
                                    Text(
                                        ep.synopsis,
                                        color = palette.muted,
                                        fontSize = 11.sp,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            Icon(Icons.Default.PlayArrow, contentDescription = "Play Episode", tint = palette.text)
                        }
                    }
                }
            }
        }

        // Bottom-right floating Bookmark button (Image 2 style)
        Surface(
            onClick = onToggleWatchlist,
            color = palette.elevated,
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, palette.divider),
            shadowElevation = 6.dp,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 16.dp, bottom = 18.dp)
                .size(52.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = if (inWatchlist) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                    contentDescription = "Watchlist",
                    tint = palette.text,
                    modifier = Modifier.size(22.dp),
                )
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

private data class AudioTrackChoice(
    val label: String,
    val meta: String,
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

@OptIn(ExperimentalMaterial3Api::class)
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
    var showAudioDialog by remember { mutableStateOf(false) }
    var showSpeedDialog by remember { mutableStateOf(false) }
    var showSubtitleDialog by remember { mutableStateOf(false) }
    var showSleepDialog by remember { mutableStateOf(false) }
    var showStatsHud by remember { mutableStateOf(false) }

    val previousOrientation = remember(activity) {
        activity?.requestedOrientation ?: ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }
    DisposableEffect(activity) {
        val act = activity
        if (act != null) {
            act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            val controller = WindowCompat.getInsetsController(act.window, act.window.decorView)
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        }
        onDispose {
            if (act != null) {
                act.requestedOrientation = previousOrientation
                val controller = WindowCompat.getInsetsController(act.window, act.window.decorView)
                controller.show(WindowInsetsCompat.Type.systemBars())
            }
        }
    }

    var isLandscape by remember { mutableStateOf(true) }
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
    var audioBoostPercent by remember { mutableIntStateOf(appSettings.audioBoostPercent) }
    var sleepRemainingSec by remember { mutableIntStateOf(0) }
    var tracksTick by remember { mutableIntStateOf(0) }
    var videoSizeTick by remember { mutableIntStateOf(0) }
    var containerSize by remember { mutableStateOf(IntSize.Zero) }

    var gestureFeedback by remember { mutableStateOf<String?>(null) }
    var currentBrightness by remember { mutableFloatStateOf(0.7f) }
    var isMuted by remember { mutableStateOf(false) }

    val exoPlayer = remember(currentLink.url, appSettings.decoderMode, appSettings.autoFrameRate, appSettings.backgroundPlay) {
        val mergedHeaders = buildMap {
            put("User-Agent", USER_AGENT)
            putAll(currentLink.headers)
        }
        val httpFactory = OkHttpDataSource.Factory(HttpHelper.client)
            .setDefaultRequestProperties(mergedHeaders)
        val mediaSourceFactory = DefaultMediaSourceFactory(httpFactory)

        val extMode = when (appSettings.decoderMode) {
            "hw" -> DefaultRenderersFactory.EXTENSION_RENDERER_MODE_OFF
            "sw" -> DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER
            else -> DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON
        }
        val renderersFactory = DefaultRenderersFactory(context)
            .setExtensionRendererMode(extMode)
            .setEnableDecoderFallback(true)

        val frameRateStrategy = if (appSettings.autoFrameRate) {
            C.VIDEO_CHANGE_FRAME_RATE_STRATEGY_ONLY_IF_SEAMLESS
        } else {
            C.VIDEO_CHANGE_FRAME_RATE_STRATEGY_OFF
        }
        val wakeMode = if (appSettings.backgroundPlay) C.WAKE_MODE_NETWORK else C.WAKE_MODE_NONE

        ExoPlayer.Builder(context)
            .setRenderersFactory(renderersFactory)
            .setMediaSourceFactory(mediaSourceFactory)
            .setWakeMode(wakeMode)
            .setVideoChangeFrameRateStrategy(frameRateStrategy)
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

    val loudnessEnhancer = remember(exoPlayer) {
        runCatching { LoudnessEnhancer(exoPlayer.audioSessionId) }.getOrNull()
    }

    LaunchedEffect(loudnessEnhancer, audioBoostPercent) {
        loudnessEnhancer?.let { enh ->
            runCatching {
                enh.setTargetGain(((audioBoostPercent - 100) * 20).coerceIn(0, 2000))
                enh.enabled = audioBoostPercent > 100
            }
        }
    }

    LaunchedEffect(exoPlayer, isMuted) {
        exoPlayer.volume = if (isMuted) 0f else 1f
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

            override fun onVideoSizeChanged(videoSize: VideoSize) {
                videoSizeTick++
            }
        }
        exoPlayer.addListener(listener)
        onDispose {
            onSaveProgress(exoPlayer.currentPosition, exoPlayer.duration.coerceAtLeast(0L))
            runCatching { loudnessEnhancer?.release() }
            exoPlayer.removeListener(listener)
            exoPlayer.release()
            activity?.window?.let { win ->
                win.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                val lp = win.attributes
                lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
                win.attributes = lp
            }
        }
    }

    // Keep screen on while video is playing or buffering
    LaunchedEffect(isPlaying, isBuffering, playerError, activity) {
        val keepAwake = (isPlaying || isBuffering) && playerError == null
        activity?.window?.let { win ->
            if (keepAwake) {
                win.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                win.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }

    // Apply playback speed updates
    LaunchedEffect(playbackSpeed, exoPlayer) {
        exoPlayer.playbackParameters = PlaybackParameters(playbackSpeed)
    }

    // Sleep timer countdown
    LaunchedEffect(sleepRemainingSec > 0, exoPlayer) {
        while (sleepRemainingSec > 0) {
            delay(1000)
            sleepRemainingSec = (sleepRemainingSec - 1).coerceAtLeast(0)
            if (sleepRemainingSec == 0) {
                exoPlayer.pause()
                gestureFeedback = "Sleep Timer Paused"
            }
        }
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
        if (hudVisible && isPlaying && !showServerDialog && !showAudioDialog && !showSpeedDialog && !showSubtitleDialog && !showSleepDialog) {
            delay(3500)
            hudVisible = false
        }
    }

    // Auto-clear transient gesture feedback badge
    LaunchedEffect(gestureFeedback) {
        if (gestureFeedback != null) {
            delay(950)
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

    val audioTracks = remember(tracksTick, exoPlayer) {
        val list = mutableListOf<AudioTrackChoice>()
        val groups = exoPlayer.currentTracks.groups
        for (gIdx in 0 until groups.size) {
            val g = groups[gIdx]
            if (g.type == C.TRACK_TYPE_AUDIO) {
                for (tIdx in 0 until g.length) {
                    val fmt = g.getTrackFormat(tIdx)
                    val label = listOfNotNull(fmt.label, fmt.language?.uppercase())
                        .distinct()
                        .joinToString(" · ")
                        .ifBlank { "Audio Track ${list.size + 1}" }
                    val meta = listOfNotNull(
                        fmt.channelCount.takeIf { it > 0 }?.let { "${it}ch" },
                        fmt.sampleMimeType?.substringAfter("/")?.uppercase(),
                        fmt.codecs?.takeIf { it.isNotBlank() },
                    ).joinToString(" · ")
                    list.add(AudioTrackChoice(label, meta, gIdx, tIdx, g.isTrackSelected(tIdx)))
                }
            }
        }
        list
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
                    var dragMode = 0 // 0=pending, 1=horizontal, 2=left vertical, 3=right vertical
                    var dragAccumY = 0f
                    var dragTotalX = 0f
                    var basePosMs = 0L
                    var pendingScrubMs = 0L
                    detectDragGestures(
                        onDragStart = { startOffset ->
                            dragMode = 0
                            dragAccumY = 0f
                            dragTotalX = 0f
                            basePosMs = exoPlayer.currentPosition.coerceAtLeast(0L)
                            pendingScrubMs = basePosMs
                            val isLeftHalf = containerSize.width <= 0 || startOffset.x < containerSize.width / 2f
                            // Store half in sign of pending tag if needed after lock
                            dragAccumY = if (isLeftHalf) 0.0001f else -0.0001f
                        },
                        onDrag = { change, dragAmount ->
                            change.consume()
                            if (dragMode == 0) {
                                if (abs(dragAmount.x) > abs(dragAmount.y) && abs(dragAmount.x) > 3f) {
                                    dragMode = 1
                                } else if (abs(dragAmount.y) > 3f) {
                                    dragMode = if (dragAccumY > 0f) 2 else 3
                                    dragAccumY = 0f
                                } else {
                                    return@detectDragGestures
                                }
                            }
                            when (dragMode) {
                                1 -> {
                                    dragTotalX += dragAmount.x
                                    val widthPx = containerSize.width.coerceAtLeast(360).toFloat()
                                    val deltaSec = ((dragTotalX / widthPx) * 90f).toLong()
                                    val dur = exoPlayer.duration.takeIf { it > 0L } ?: Long.MAX_VALUE
                                    pendingScrubMs = (basePosMs + deltaSec * 1000L).coerceIn(0L, dur)
                                    val sign = if (deltaSec >= 0) "+" else ""
                                    gestureFeedback = "${sign}${deltaSec}s (${formatAndroidClock(pendingScrubMs)})"
                                }
                                2 -> {
                                    val heightPx = containerSize.height.coerceAtLeast(300).toFloat()
                                    val deltaFraction = -dragAmount.y / (heightPx * 0.7f)
                                    currentBrightness = (currentBrightness + deltaFraction).coerceIn(0.05f, 1.0f)
                                    activity?.window?.let { win ->
                                        val lp = win.attributes
                                        lp.screenBrightness = currentBrightness
                                        win.attributes = lp
                                    }
                                    gestureFeedback = "Brightness ${(currentBrightness * 100).toInt()}%"
                                }
                                3 -> if (audioManager != null) {
                                    val heightPx = containerSize.height.coerceAtLeast(300).toFloat()
                                    val deltaFraction = -dragAmount.y / (heightPx * 0.7f)
                                    dragAccumY += deltaFraction
                                    val maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
                                    val steps = (dragAccumY * maxVol).toInt()
                                    if (steps != 0) {
                                        dragAccumY -= steps.toFloat() / maxVol
                                        val curVol = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
                                        val nextVol = (curVol + steps).coerceIn(0, maxVol)
                                        audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, nextVol, 0)
                                        gestureFeedback = "Volume ${(nextVol * 100) / maxVol}%"
                                    } else {
                                        val curVol = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
                                        gestureFeedback = "Volume ${(curVol * 100) / maxVol}%"
                                    }
                                }
                            }
                        },
                        onDragEnd = {
                            if (dragMode == 1) {
                                exoPlayer.seekTo(pendingScrubMs)
                                positionMs = pendingScrubMs
                                hudInteractionTick++
                            }
                        },
                    )
                }
            },
    ) {
        val subtitleBottomPadding = if (!locked && playerError == null && (hudVisible || !isPlaying)) 0.22f else 0.08f
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    useController = false
                    resizeMode = resizeModeConst
                    keepScreenOn = (isPlaying || isBuffering) && playerError == null
                    subtitleView?.setBottomPaddingFraction(subtitleBottomPadding)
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
                view.subtitleView?.setBottomPaddingFraction(subtitleBottomPadding)
                val shouldKeepAwake = (isPlaying || isBuffering) && playerError == null
                if (view.keepScreenOn != shouldKeepAwake) {
                    view.keepScreenOn = shouldKeepAwake
                }
            },
            modifier = Modifier.fillMaxSize(),
        )

        // Stats for Nerds / Codec HUD
        if (showStatsHud) {
            val vFmt = exoPlayer.videoFormat
            val aFmt = exoPlayer.audioFormat
            val resText = if (vFmt != null && vFmt.width > 0) "${vFmt.width}x${vFmt.height}" else "Probing"
            val fpsText = if (vFmt != null && vFmt.frameRate > 0f) String.format(java.util.Locale.US, "%.1ffps", vFmt.frameRate) else "--"
            val vCodec = vFmt?.codecs ?: vFmt?.sampleMimeType?.substringAfter("/") ?: "video"
            val aCodec = aFmt?.sampleMimeType?.substringAfter("/") ?: "audio"
            val chText = if (aFmt != null && aFmt.channelCount > 0) "${aFmt.channelCount}ch" else ""
            Surface(
                color = Color.Black.copy(alpha = 0.82f),
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.16f)),
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(top = 68.dp, start = 14.dp),
            ) {
                Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Stream Stats · ${currentLink.type.uppercase()}", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                    Text("Video: $resText · $fpsText · $vCodec", color = Color.White, fontSize = 10.sp)
                    Text("Audio: $aCodec $chText · Boost $audioBoostPercent% · Tracks ${audioTracks.size.coerceAtLeast(1)}", color = Color.White, fontSize = 10.sp)
                    Text("Decoder: ${appSettings.decoderMode.uppercase()} · Speed ${playbackSpeed}x · Fit $resizeLabel", color = Color(0xFFA3A3A3), fontSize = 10.sp)
                }
            }
        }

        // Buffering Indicator
        if (isBuffering && playerError == null) {
            CircularProgressIndicator(
                color = Color.White,
                modifier = Modifier.align(Alignment.Center),
            )
        }

        // Transient Seek / Brightness / Volume Feedback Pill
        if (gestureFeedback != null) {
            Surface(
                color = Color.Black.copy(alpha = 0.82f),
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.16f)),
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 74.dp),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    when {
                        gestureFeedback?.startsWith("Brightness") == true ->
                            Icon(Icons.Default.Brightness6, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                        gestureFeedback?.startsWith("Volume") == true ->
                            Icon(Icons.Default.VolumeUp, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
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
                color = Color(0xFF111111).copy(alpha = 0.94f),
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.18f)),
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(24.dp),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(playerError ?: "", color = Color.White, fontSize = 13.sp, textAlign = TextAlign.Center)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (allLinks.size > 1) {
                            OutlinedButton(
                                onClick = { showServerDialog = true },
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.35f)),
                            ) {
                                Icon(Icons.Default.Dns, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Switch Server", color = Color.White)
                            }
                        }
                        Button(
                            onClick = { onOpenExternal(currentLink.url) },
                            colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black),
                        ) {
                            Text("Open MX")
                        }
                    }
                }
            }
        }

        // Locked Mode Floating Unlock Pill (Kids Lock)
        AnimatedVisibility(
            visible = locked && hudVisible && playerError == null,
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
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1C1C1C).copy(alpha = 0.9f), contentColor = Color.White),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.2f)),
                shape = RoundedCornerShape(24.dp),
            ) {
                Icon(Icons.Default.LockOpen, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Unlock Controls", color = Color.White, fontSize = 13.sp)
            }
        }

        // Reference-Accurate Player HUD
        AnimatedVisibility(
            visible = !locked && playerError == null && (hudVisible || !isPlaying),
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize(),
        ) {
            val vFmt = remember(tracksTick, videoSizeTick, exoPlayer) { exoPlayer.videoFormat }
            val aFmt = remember(tracksTick, videoSizeTick, exoPlayer) { exoPlayer.audioFormat }
            val qualPrefix = currentLink.quality.takeIf { it.isNotBlank() && !it.equals("Unknown", true) } ?: "Auto"
            val resDims = if (vFmt != null && vFmt.width > 0 && vFmt.height > 0) "${vFmt.width}x${vFmt.height}" else null
            val topQualityLine = if (resDims != null) "$qualPrefix - $resDims" else qualPrefix
            val vCodecLabel = when {
                vFmt?.sampleMimeType?.contains("avc", true) == true || vFmt?.codecs?.startsWith("avc", true) == true -> "AVC"
                vFmt?.sampleMimeType?.contains("hevc", true) == true || vFmt?.codecs?.startsWith("hev", true) == true || vFmt?.codecs?.startsWith("hvc", true) == true -> "HEVC"
                vFmt?.sampleMimeType?.contains("vp9", true) == true -> "VP9"
                vFmt?.sampleMimeType?.contains("av01", true) == true -> "AV1"
                !vFmt?.sampleMimeType.isNullOrBlank() -> vFmt!!.sampleMimeType!!.substringAfter("/").uppercase()
                else -> "AVC"
            }
            val chLabel = when (aFmt?.channelCount ?: 2) {
                1 -> "Mono"
                2 -> "Stereo"
                6 -> "5.1"
                8 -> "7.1"
                else -> "${aFmt?.channelCount ?: 2}ch"
            }
            val aCodecLabel = when {
                aFmt?.sampleMimeType?.contains("aac", true) == true || aFmt?.sampleMimeType?.contains("mp4a", true) == true -> "AAC"
                aFmt?.sampleMimeType?.contains("eac3", true) == true -> "EAC3"
                aFmt?.sampleMimeType?.contains("ac3", true) == true -> "AC3"
                aFmt?.sampleMimeType?.contains("opus", true) == true -> "OPUS"
                !aFmt?.sampleMimeType.isNullOrBlank() -> aFmt!!.sampleMimeType!!.substringAfter("/").uppercase()
                else -> "AAC"
            }
            val topCodecLine = "$vCodecLabel • $chLabel • $aCodecLabel"

            Box(modifier = Modifier.fillMaxSize()) {
                // Top Bar: Back arrow on left, Quality/Codec/Title stacked top-center
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.72f), Color.Transparent))
                        )
                        .padding(horizontal = 12.dp, vertical = 14.dp)
                        .align(Alignment.TopCenter),
                ) {
                    IconButton(
                        onClick = onClose,
                        modifier = Modifier.align(Alignment.CenterStart),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = "Back",
                            tint = Color.White,
                            modifier = Modifier.size(26.dp),
                        )
                    }
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier
                            .align(Alignment.Center)
                            .padding(horizontal = 56.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = topQualityLine,
                            color = Color.White.copy(alpha = 0.90f),
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = topCodecLine,
                            color = Color.White.copy(alpha = 0.85f),
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = title,
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                // Center Playback Controls: Replay 10s, Play/Pause, Forward 10s
                Row(
                    modifier = Modifier.align(Alignment.Center),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(84.dp),
                ) {
                    IconButton(
                        onClick = { seekByDelta(-appSettings.seekIncrementSec) },
                        modifier = Modifier.size(56.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Replay10,
                            contentDescription = "Rewind 10s",
                            tint = Color.White,
                            modifier = Modifier.size(40.dp),
                        )
                    }

                    if (!isBuffering) {
                        IconButton(
                            onClick = {
                                hudInteractionTick++
                                if (exoPlayer.isPlaying) exoPlayer.pause() else exoPlayer.play()
                            },
                            modifier = Modifier.size(64.dp),
                        ) {
                            Icon(
                                imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                                contentDescription = if (isPlaying) "Pause" else "Play",
                                tint = Color.White,
                                modifier = Modifier.size(54.dp),
                            )
                        }
                    } else {
                        Spacer(Modifier.size(64.dp))
                    }

                    IconButton(
                        onClick = { seekByDelta(appSettings.seekIncrementSec) },
                        modifier = Modifier.size(56.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Forward10,
                            contentDescription = "Forward 10s",
                            tint = Color.White,
                            modifier = Modifier.size(40.dp),
                        )
                    }
                }

                // Bottom Overlay: Timestamp + Blue-thumb Seek Bar, then Lock / Resize / Sync subs / Source / Tracks
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .align(Alignment.BottomCenter)
                        .background(
                            Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.80f)))
                        )
                        .padding(horizontal = 18.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    val displayedPos = if (isScrubbing) scrubPositionMs else positionMs
                    val maxSlider = durationMs.coerceAtLeast(1L).toFloat()

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = formatAndroidClock(displayedPos),
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                        )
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
                            thumb = {
                                Box(
                                    modifier = Modifier
                                        .size(18.dp)
                                        .background(Color(0xFF4C6EF5), CircleShape),
                                )
                            },
                            track = { sliderState ->
                                val fraction = if (sliderState.valueRange.endInclusive > sliderState.valueRange.start) {
                                    ((sliderState.value - sliderState.valueRange.start) /
                                        (sliderState.valueRange.endInclusive - sliderState.valueRange.start)).coerceIn(0f, 1f)
                                } else 0f
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(3.dp)
                                        .clip(CircleShape)
                                        .background(Color.White.copy(alpha = 0.30f)),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth(fraction)
                                            .height(3.dp)
                                            .background(Color(0xFF4C6EF5), CircleShape),
                                    )
                                }
                            },
                            modifier = Modifier
                                .weight(1f)
                                .padding(horizontal = 10.dp)
                                .height(26.dp),
                        )
                        Text(
                            text = formatAndroidClock(durationMs),
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 4.dp),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        PlayerBottomAction(
                            icon = Icons.Default.LockOpen,
                            label = "Lock",
                            onClick = {
                                locked = true
                                hudVisible = true
                            },
                        )
                        PlayerBottomAction(
                            icon = Icons.Default.AspectRatio,
                            label = "Resize",
                            onClick = {
                                hudInteractionTick++
                                resizeModeIndex = (resizeModeIndex + 1) % 3
                                val nextLabel = when (resizeModeIndex) {
                                    1 -> "Zoom"
                                    2 -> "Fill"
                                    else -> "Fit"
                                }
                                gestureFeedback = "Resize: $nextLabel"
                            },
                        )
                        PlayerBottomAction(
                            icon = Icons.Default.Subtitles,
                            label = "Sync subs",
                            onClick = {
                                hudInteractionTick++
                                showSubtitleDialog = true
                            },
                        )
                        PlayerBottomAction(
                            icon = Icons.AutoMirrored.Filled.PlaylistPlay,
                            label = "Source",
                            onClick = {
                                hudInteractionTick++
                                showServerDialog = true
                            },
                        )
                        PlayerBottomAction(
                            icon = Icons.Default.Equalizer,
                            label = "Tracks",
                            onClick = {
                                hudInteractionTick++
                                showAudioDialog = true
                            },
                        )
                    }
                }
            }
        }
    }

    // Audio Tracks & Volume Boost Dialog
    if (showAudioDialog) {
        AlertDialog(
            onDismissRequest = { showAudioDialog = false },
            containerColor = DarkPalette.card,
            titleContentColor = Color.White,
            title = { Text("Audio Tracks & Volume Boost") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("Volume Boost (Loudness)", color = Color(0xFFA3A3A3), fontSize = 12.sp)
                        Text("$audioBoostPercent%", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                    Slider(
                        value = audioBoostPercent.toFloat(),
                        onValueChange = { v -> audioBoostPercent = ((v / 10f).toInt() * 10).coerceIn(100, 200) },
                        valueRange = 100f..200f,
                        steps = 9,
                        colors = SliderDefaults.colors(
                            thumbColor = Color.White,
                            activeTrackColor = Color.White,
                            inactiveTrackColor = Color.White.copy(alpha = 0.24f),
                        ),
                    )
                    HorizontalDivider(color = Color.White.copy(alpha = 0.12f))
                    Text("Available Audio Streams (${audioTracks.size.coerceAtLeast(1)})", color = Color(0xFFA3A3A3), fontSize = 12.sp)
                    if (audioTracks.isEmpty()) {
                        Surface(
                            color = Color.White,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Default Audio Track", color = Color.Black, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                                Icon(Icons.Default.Check, contentDescription = null, tint = Color.Black, modifier = Modifier.size(18.dp))
                            }
                        }
                    } else {
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(audioTracks) { opt ->
                                Surface(
                                    color = if (opt.selected) Color.White else DarkPalette.elevated,
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            val group = exoPlayer.currentTracks.groups.getOrNull(opt.groupIndex)
                                            if (group != null) {
                                                exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters.buildUpon()
                                                    .setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false)
                                                    .clearOverridesOfType(C.TRACK_TYPE_AUDIO)
                                                    .addOverride(TrackSelectionOverride(group.mediaTrackGroup, opt.trackIndex))
                                                    .build()
                                                tracksTick++
                                            }
                                            showAudioDialog = false
                                        },
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(opt.label, color = if (opt.selected) Color.Black else Color.White, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                                            if (opt.meta.isNotBlank()) {
                                                Text(opt.meta, color = if (opt.selected) Color(0xFF404040) else Color(0xFFA3A3A3), fontSize = 11.sp)
                                            }
                                        }
                                        if (opt.selected) {
                                            Icon(Icons.Default.Check, contentDescription = null, tint = Color.Black, modifier = Modifier.size(18.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showAudioDialog = false }) {
                    Text("Close", color = Color(0xFFA3A3A3))
                }
            },
        )
    }

    // Sleep Timer Dialog
    if (showSleepDialog) {
        AlertDialog(
            onDismissRequest = { showSleepDialog = false },
            containerColor = DarkPalette.card,
            titleContentColor = Color.White,
            title = { Text("Sleep Timer") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppSettings.VALID_SLEEP_MINUTES.forEach { mins ->
                        val label = if (mins == 0) "Off (No Timer)" else "Pause after $mins minutes"
                        val active = if (mins == 0) sleepRemainingSec == 0 else sleepRemainingSec > 0 && sleepRemainingSec <= mins * 60 && sleepRemainingSec > (mins - 15) * 60
                        Surface(
                            color = if (active) Color.White else DarkPalette.elevated,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    sleepRemainingSec = mins * 60
                                    showSleepDialog = false
                                },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(label, color = if (active) Color.Black else Color.White, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal, fontSize = 13.sp)
                                if (active) Icon(Icons.Default.Check, contentDescription = null, tint = Color.Black, modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showSleepDialog = false }) {
                    Text("Close", color = Color(0xFFA3A3A3))
                }
            },
        )
    }

    // Servers Picker Dialog (Preserves playback timestamp!)
    if (showServerDialog) {
        AlertDialog(
            onDismissRequest = { showServerDialog = false },
            containerColor = DarkPalette.card,
            titleContentColor = Color.White,
            title = { Text("Choose Server (${allLinks.size})") },
            text = {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    itemsIndexed(allLinks) { idx, candidate ->
                        val active = candidate.url == currentLink.url
                        val srvName = candidate.source.ifBlank { candidate.name }.ifBlank { "Server ${idx + 1}" }
                        val host = runCatching { Uri.parse(candidate.url).host ?: "" }.getOrDefault("")
                        Surface(
                            color = if (active) Color.White else DarkPalette.elevated,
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
                                        color = if (active) Color.Black else Color.White,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 13.sp,
                                    )
                                    Text(
                                        listOfNotNull(
                                            candidate.quality.takeIf { it.isNotBlank() },
                                            candidate.type.uppercase(),
                                            host.takeIf { it.isNotBlank() },
                                        ).joinToString(" · "),
                                        color = if (active) Color(0xFF404040) else Color(0xFFA3A3A3),
                                        fontSize = 11.sp,
                                    )
                                }
                                if (active) {
                                    Icon(Icons.Default.Check, contentDescription = "Active", tint = Color.Black, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showServerDialog = false }) {
                    Text("Close", color = Color(0xFFA3A3A3))
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        showServerDialog = false
                        onOpenExternal(currentLink.url)
                    }
                ) {
                    Text("Open MX", color = Color.White)
                }
            },
        )
    }

    // Playback Speed Dialog
    if (showSpeedDialog) {
        AlertDialog(
            onDismissRequest = { showSpeedDialog = false },
            containerColor = DarkPalette.card,
            titleContentColor = Color.White,
            title = { Text("Playback Speed") },
            text = {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(AppSettings.VALID_SPEEDS) { spd ->
                        val active = playbackSpeed == spd
                        Surface(
                            color = if (active) Color.White else DarkPalette.elevated,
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
                                    color = if (active) Color.Black else Color.White,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 13.sp,
                                )
                                if (active) {
                                    Icon(Icons.Default.Check, contentDescription = null, tint = Color.Black, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showSpeedDialog = false }) {
                    Text("Close", color = Color(0xFFA3A3A3))
                }
            },
        )
    }

    // Subtitles / CC Dialog
    if (showSubtitleDialog) {
        AlertDialog(
            onDismissRequest = { showSubtitleDialog = false },
            containerColor = DarkPalette.card,
            titleContentColor = Color.White,
            title = { Text("Subtitles / CC") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    val anySelected = textTracks.any { it.selected }
                    Surface(
                        color = if (!anySelected) Color.White else DarkPalette.elevated,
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
                            Text("Off", color = if (!anySelected) Color.Black else Color.White, fontWeight = if (!anySelected) FontWeight.SemiBold else FontWeight.Normal, fontSize = 13.sp)
                            if (!anySelected) Icon(Icons.Default.Check, contentDescription = null, tint = Color.Black, modifier = Modifier.size(18.dp))
                        }
                    }

                    if (textTracks.isEmpty()) {
                        Text(
                            "No embedded or external subtitle tracks detected for this server.",
                            color = Color(0xFFA3A3A3),
                            fontSize = 12.sp,
                        )
                    } else {
                        textTracks.forEach { opt ->
                            Surface(
                                color = if (opt.selected) Color.White else DarkPalette.elevated,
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
                                    Text(opt.label, color = if (opt.selected) Color.Black else Color.White, fontWeight = if (opt.selected) FontWeight.SemiBold else FontWeight.Normal, fontSize = 13.sp)
                                    if (opt.selected) Icon(Icons.Default.Check, contentDescription = null, tint = Color.Black, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showSubtitleDialog = false }) {
                    Text("Close", color = Color(0xFFA3A3A3))
                }
            },
        )
    }
}

@Composable
private fun PlayerBottomAction(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, contentDescription = label, tint = Color.White, modifier = Modifier.size(20.dp))
        Text(label, color = Color.White, fontWeight = FontWeight.Medium, fontSize = 12.sp, maxLines = 1)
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
        color = if (highlight) Color.White else Color.White.copy(alpha = 0.14f),
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        val fg = if (highlight) Color.Black else Color.White
        Row(
            modifier = Modifier.padding(horizontal = 11.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(15.dp))
            Text(label, color = fg, fontWeight = FontWeight.SemiBold, fontSize = 11.sp)
        }
    }
}

@Composable
private fun NetworkPoster(url: String?, modifier: Modifier = Modifier) {
    val palette = LocalSpidyPalette.current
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
        modifier = modifier.background(palette.posterPlaceholder),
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
                tint = palette.muted,
                modifier = Modifier.size(34.dp),
            )
        }
    }
}
