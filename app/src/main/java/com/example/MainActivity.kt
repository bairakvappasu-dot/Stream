package com.example
import androidx.appcompat.app.AppCompatActivity
import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Extension
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.FullscreenExit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Tune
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.media3.common.MediaItem as Media3MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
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
        ExoPlayerScreen(
            title = vm.playingTitle,
            initialLink = playingLink,
            allLinks = vm.activeLinks,
            onSelectLink = { next -> vm.playLink(next, vm.playingEpisodeUrl) },
            onSaveProgress = { pos, dur -> vm.saveProgress(pos, dur) },
            onClose = { vm.closePlayer() },
            onOpenExternal = { url ->
                runCatching {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                }
            },
        )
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
                    label = { Text("Home", fontSize = 11.sp) },
                    colors = navBarColors(),
                )
                NavigationBarItem(
                    selected = vm.currentTab == MainTab.SEARCH,
                    onClick = { vm.selectTab(MainTab.SEARCH) },
                    icon = { Icon(Icons.Default.Search, contentDescription = "Search") },
                    label = { Text("Search", fontSize = 11.sp) },
                    colors = navBarColors(),
                )
                NavigationBarItem(
                    selected = vm.currentTab == MainTab.LIBRARY,
                    onClick = { vm.selectTab(MainTab.LIBRARY) },
                    icon = { Icon(Icons.Default.Bookmark, contentDescription = "Library") },
                    label = { Text("Library", fontSize = 11.sp) },
                    colors = navBarColors(),
                )
                NavigationBarItem(
                    selected = vm.currentTab == MainTab.EXTENSIONS,
                    onClick = { vm.selectTab(MainTab.EXTENSIONS) },
                    icon = { Icon(Icons.Default.Extension, contentDescription = "Extensions") },
                    label = { Text("Extensions", fontSize = 11.sp) },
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
                        text = "Only content from repositories and .cs3 plugins you install appears here. Add your extension repository to get started.",
                        color = MutedText,
                        fontSize = 13.sp,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            onClick = { vm.selectTab(MainTab.EXTENSIONS) },
                            colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                        ) {
                            Text("Open Extensions")
                        }
                        OutlinedButton(onClick = onOpenAddRepo) {
                            Text("Add Repo URL", color = EmeraldBright)
                        }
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
                IconButton(onClick = { vm.loadHome(1) }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = EmeraldBright)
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
                        onClick = { vm.loadHome(vm.currentPage + 1) },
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
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Watchlist (${vm.watchlist.size})",
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp,
                )
            }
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
                Text("Available Streams", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
            }

            if (loading && links.isEmpty()) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        CircularProgressIndicator(color = EmeraldAccent, modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                        Text("Extracting stream links...", color = MutedText, fontSize = 12.sp)
                    }
                }
            } else if (links.isEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        val hint = if (details.episodes.isNotEmpty()) {
                            "Tap an episode below or retry stream extraction."
                        } else {
                            "No stream links found yet."
                        }
                        Text(hint, color = MutedText, fontSize = 12.sp)
                        if (details.dataUrl != null || details.episodes.isNotEmpty()) {
                            OutlinedButton(onClick = onRetryLinks) {
                                Text("Retry Extract Streams", color = EmeraldBright, fontSize = 12.sp)
                            }
                        }
                    }
                }
            } else {
                items(links) { link ->
                    Button(
                        onClick = { onPlay(link) },
                        colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(Icons.Default.PlayArrow, contentDescription = null)
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = "${link.name} · ${link.quality} (${link.type.uppercase()})",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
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

@androidx.annotation.OptIn(UnstableApi::class)
@Composable
private fun ExoPlayerScreen(
    title: String,
    initialLink: StreamLink,
    allLinks: List<StreamLink>,
    onSelectLink: (StreamLink) -> Unit,
    onSaveProgress: (Long, Long) -> Unit,
    onClose: () -> Unit,
    onOpenExternal: (String) -> Unit,
) {
    val context = LocalContext.current
    val activity = context as? Activity
    var currentLink by remember(initialLink.url) { mutableStateOf(initialLink) }
    var playerError by remember(currentLink.url) { mutableStateOf<String?>(null) }
    var showQualitySheet by remember { mutableStateOf(false) }
    var isLandscape by remember { mutableStateOf(false) }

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
                        Media3MediaItem.DrmConfiguration.Builder(androidx.media3.common.C.WIDEVINE_UUID)
                            .setLicenseUri(currentLink.drmLicenseUrl)
                            .setLicenseRequestHeaders(mergedHeaders)
                            .build()
                    )
                }
                setMediaItem(builder.build())
                playWhenReady = true
                prepare()
            }
    }

    DisposableEffect(exoPlayer) {
        val listener = object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                playerError = "Playback error (${error.errorCodeName}): ${error.message ?: "Stream failed"}"
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) playerError = null
            }
        }
        exoPlayer.addListener(listener)
        onDispose {
            onSaveProgress(exoPlayer.currentPosition, exoPlayer.duration.coerceAtLeast(0L))
            exoPlayer.removeListener(listener)
            exoPlayer.release()
            activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
    }

    LaunchedEffect(exoPlayer) {
        while (true) {
            delay(5000)
            if (exoPlayer.isPlaying) {
                onSaveProgress(exoPlayer.currentPosition, exoPlayer.duration.coerceAtLeast(0L))
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black),
    ) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    useController = true
                    controllerShowTimeoutMs = 3500
                    player = exoPlayer
                }
            },
            update = { view ->
                if (view.player !== exoPlayer) {
                    view.player = exoPlayer
                }
            },
            modifier = Modifier.fillMaxSize(),
        )

        if (playerError != null) {
            Surface(
                color = Color.Black.copy(alpha = 0.85f),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(24.dp),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(playerError ?: "", color = ErrorRed, fontSize = 13.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (allLinks.size > 1) {
                            OutlinedButton(onClick = { showQualitySheet = true }) {
                                Text("Switch Source", color = EmeraldBright)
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

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(
                    Brush.verticalGradient(
                        listOf(Color.Black.copy(alpha = 0.78f), Color.Transparent)
                    )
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
                Column {
                    Text(title, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("${currentLink.name} · ${currentLink.quality}", color = EmeraldBright, fontSize = 11.sp, maxLines = 1)
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                if (allLinks.size > 1) {
                    IconButton(onClick = { showQualitySheet = true }) {
                        Icon(Icons.Default.Tune, contentDescription = "Sources & Quality", tint = Color.White)
                    }
                }
                IconButton(
                    onClick = {
                        isLandscape = !isLandscape
                        activity?.requestedOrientation = if (isLandscape) {
                            ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                        } else {
                            ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                        }
                    }
                ) {
                    Icon(
                        imageVector = if (isLandscape) Icons.Default.FullscreenExit else Icons.Default.Fullscreen,
                        contentDescription = "Fullscreen",
                        tint = Color.White,
                    )
                }
                TextButton(onClick = { onOpenExternal(currentLink.url) }) {
                    Text("External", color = EmeraldBright, fontSize = 12.sp)
                }
            }
        }
    }

    if (showQualitySheet) {
        AlertDialog(
            onDismissRequest = { showQualitySheet = false },
            containerColor = CardSurface,
            titleContentColor = Color.White,
            title = { Text("Select Stream Source") },
            text = {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(allLinks) { candidate ->
                        val active = candidate.url == currentLink.url
                        Surface(
                            color = if (active) EmeraldAccent.copy(alpha = 0.22f) else CardElevated,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    currentLink = candidate
                                    onSelectLink(candidate)
                                    showQualitySheet = false
                                },
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Text(
                                    "${candidate.name} · ${candidate.quality}",
                                    color = if (active) EmeraldBright else Color.White,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 13.sp,
                                )
                                Text(candidate.type.uppercase(), color = MutedText, fontSize = 11.sp)
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showQualitySheet = false }) {
                    Text("Close", color = MutedText)
                }
            },
        )
    }
}

@Composable
private fun NetworkPoster(url: String?, modifier: Modifier = Modifier) {
    var bitmap by remember(url) { mutableStateOf<Bitmap?>(null) }

    LaunchedEffect(url) {
        bitmap = null
        if (!url.isNullOrBlank() && url.startsWith("http")) {
            bitmap = withContext(Dispatchers.IO) {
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
