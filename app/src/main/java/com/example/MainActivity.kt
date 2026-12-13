package com.example

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import android.widget.MediaController
import android.widget.VideoView
import androidx.activity.ComponentActivity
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
import androidx.compose.foundation.lazy.grid.GridItemSpan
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
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
import com.example.provider.HttpHelper
import com.example.provider.MediaDetails
import com.example.provider.MediaItem
import com.example.provider.StreamLink
import com.example.ui.SpidyViewModel
import com.example.ui.theme.MyApplicationTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request

private val ObsidianBg = Color(0xFF0A0D0C)
private val CardSurface = Color(0xFF121816)
private val EmeraldAccent = Color(0xFF16A34A)
private val MutedText = Color(0xFF9CA3AF)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MyApplicationTheme(darkTheme = true, dynamicColor = false) {
                SpidyStreamAndroidApp()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SpidyStreamAndroidApp(vm: SpidyViewModel = viewModel()) {
    val context = LocalContext.current
    var showAddAddonDialog by remember { mutableStateOf(false) }
    var showSafetyDialog by remember { mutableStateOf(false) }
    var addonUrlInput by remember { mutableStateOf("") }
    var queryInput by remember { mutableStateOf(vm.searchQuery) }

    val playingLink = vm.playingLink
    val details = vm.activeDetails

    if (playingLink != null) {
        NativeVideoPlayerScreen(
            link = playingLink,
            onClose = { vm.closePlayer() },
            onOpenExternal = { url ->
                runCatching {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                }
            }
        )
        return
    }

    if (details != null) {
        MediaDetailsScreen(
            details = details,
            links = vm.activeLinks,
            loading = vm.loading,
            onBack = { vm.closeDetails() },
            onSelectEpisode = { epUrl -> vm.openEpisode(epUrl) },
            onPlay = { link ->
                if (link.type == "youtube") {
                    runCatching {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link.url)))
                    }
                } else {
                    vm.playLink(link)
                }
            }
        )
        return
    }

    Scaffold(
        containerColor = ObsidianBg,
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = "SPIDY STREAM",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 18.sp
                    )
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = CardSurface),
                actions = {
                    IconButton(
                        onClick = {
                            vm.runSafetyCheckAndHeal()
                            showSafetyDialog = true
                        }
                    ) {
                        Icon(Icons.Default.Shield, contentDescription = "Security Shield", tint = EmeraldAccent)
                    }
                    IconButton(onClick = { showAddAddonDialog = true }) {
                        Icon(Icons.Default.Add, contentDescription = "Add Stremio Addon", tint = EmeraldAccent)
                    }
                }
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .background(ObsidianBg)
        ) {
            OutlinedTextField(
                value = queryInput,
                onValueChange = { queryInput = it },
                placeholder = { Text("Search movies, Tamil cinema, series...", color = MutedText, fontSize = 13.sp) },
                singleLine = true,
                leadingIcon = {
                    Icon(Icons.Default.Search, contentDescription = null, tint = EmeraldAccent)
                },
                trailingIcon = {
                    if (queryInput.isNotEmpty()) {
                        IconButton(
                            onClick = {
                                queryInput = ""
                                vm.loadHome(1)
                            }
                        ) {
                            Icon(Icons.Default.Close, contentDescription = "Clear", tint = MutedText)
                        }
                    }
                },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { vm.search(queryInput, 1) }),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp)
            )

            LazyRow(
                contentPadding = PaddingValues(horizontal = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                itemsIndexed(vm.providers) { idx, provider ->
                    val selected = idx == vm.activeProviderIndex
                    FilterChip(
                        selected = selected,
                        onClick = { vm.selectProvider(idx) },
                        label = { Text(provider.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = EmeraldAccent,
                            selectedLabelColor = Color.White,
                            containerColor = CardSurface,
                            labelColor = Color.White
                        )
                    )
                }
            }

            if (vm.errorMessage != null) {
                Text(
                    text = vm.errorMessage ?: "",
                    color = Color(0xFFF87171),
                    fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp)
                )
            }

            if (vm.loading && vm.items.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = EmeraldAccent)
                }
            } else {
                LazyVerticalGrid(
                    columns = GridCells.Fixed(2),
                    contentPadding = PaddingValues(12.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.fillMaxSize()
                ) {
                    items(vm.items, key = { it.id + it.url }) { item ->
                        MediaGridCard(item = item, onClick = { vm.openDetails(item) })
                    }

                    if (vm.items.isNotEmpty() && vm.searchQuery.isBlank()) {
                        item(span = { GridItemSpan(2) }) {
                            OutlinedButton(
                                onClick = { vm.loadHome(vm.currentPage + 1) },
                                enabled = !vm.loading,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 8.dp)
                            ) {
                                Text(
                                    text = if (vm.loading) "Loading..." else "Load Page ${vm.currentPage + 1}",
                                    color = EmeraldAccent
                                )
                            }
                        }
                    }
                }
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
                    fontSize = 13.sp
                )
            },
            confirmButton = {
                Button(
                    onClick = { vm.runSafetyCheckAndHeal() },
                    colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent)
                ) {
                    Text("Rescan")
                }
            },
            dismissButton = {
                TextButton(onClick = { showSafetyDialog = false }) {
                    Text("Close", color = MutedText)
                }
            }
        )
    }

    if (showAddAddonDialog) {
        AlertDialog(
            onDismissRequest = { showAddAddonDialog = false },
            containerColor = CardSurface,
            titleContentColor = Color.White,
            textContentColor = Color.White,
            title = { Text("Add Stremio Addon URL") },
            text = {
                OutlinedTextField(
                    value = addonUrlInput,
                    onValueChange = { addonUrlInput = it },
                    placeholder = { Text("https://.../manifest.json") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        vm.addStremioAddon(addonUrlInput)
                        addonUrlInput = ""
                        showAddAddonDialog = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent)
                ) {
                    Text("Add")
                }
            },
            dismissButton = {
                TextButton(onClick = { showAddAddonDialog = false }) {
                    Text("Cancel", color = MutedText)
                }
            }
        )
    }
}

@Composable
private fun MediaGridCard(item: MediaItem, onClick: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = CardSurface,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
    ) {
        Column {
            NetworkPoster(
                url = item.posterUrl,
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(2f / 3f)
                    .clip(RoundedCornerShape(topStart = 12.dp, topEnd = 12.dp))
            )
            Column(modifier = Modifier.padding(10.dp)) {
                Text(
                    text = item.title,
                    color = Color.White,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                val metaText = listOfNotNull(
                    item.year?.toString(),
                    item.badge,
                    item.rating?.let { "★ $it" }
                ).joinToString(" · ")
                if (metaText.isNotEmpty()) {
                    Text(
                        text = metaText,
                        color = MutedText,
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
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
    onBack: () -> Unit,
    onSelectEpisode: (String) -> Unit,
    onPlay: (StreamLink) -> Unit,
) {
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
                colors = TopAppBarDefaults.topAppBarColors(containerColor = CardSurface)
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    NetworkPoster(
                        url = details.posterUrl,
                        modifier = Modifier
                            .width(110.dp)
                            .aspectRatio(2f / 3f)
                            .clip(RoundedCornerShape(10.dp))
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(details.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                        val info = listOfNotNull(
                            details.year?.toString(),
                            details.rating?.let { "★ $it" },
                            details.genres.firstOrNull()
                        ).joinToString(" · ")
                        if (info.isNotEmpty()) {
                            Text(info, color = MutedText, fontSize = 12.sp)
                        }
                        if (!details.director.isNullOrBlank()) {
                            Text("Director: ${details.director}", color = MutedText, fontSize = 12.sp)
                        }
                    }
                }
            }

            if (details.synopsis.isNotBlank()) {
                item {
                    Text(details.synopsis, color = Color(0xFFD1D5DB), fontSize = 13.sp, lineHeight = 19.sp)
                }
            }

            item {
                Text("Available Streams", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
            }

            if (loading && links.isEmpty()) {
                item { CircularProgressIndicator(color = EmeraldAccent, modifier = Modifier.size(28.dp)) }
            } else if (links.isEmpty()) {
                item {
                    Text(
                        "No stream links returned by this provider. Add a Stremio HTTP stream addon to play full streams.",
                        color = MutedText,
                        fontSize = 12.sp
                    )
                }
            } else {
                items(links) { link ->
                    Button(
                        onClick = { onPlay(link) },
                        colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Default.PlayArrow, contentDescription = null)
                        Spacer(Modifier.width(6.dp))
                        Text("${link.name} (${link.quality})", maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }

            if (details.episodes.isNotEmpty()) {
                item {
                    Spacer(Modifier.height(4.dp))
                    Text("Episodes (${details.episodes.size})", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                }
                items(details.episodes) { ep ->
                    Surface(
                        color = CardSurface,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onSelectEpisode(ep.url) }
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    "S${ep.season} E${ep.episode} · ${ep.title}",
                                    color = Color.White,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 13.sp
                                )
                                if (ep.synopsis.isNotBlank()) {
                                    Text(ep.synopsis, color = MutedText, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                }
                            }
                            Icon(Icons.Default.PlayArrow, contentDescription = "Play Episode", tint = EmeraldAccent)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun NativeVideoPlayerScreen(
    link: StreamLink,
    onClose: () -> Unit,
    onOpenExternal: (String) -> Unit,
) {
    var playerError by remember(link.url) { mutableStateOf<String?>(null) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
    ) {
        AndroidView(
            factory = { ctx ->
                VideoView(ctx).apply {
                    val controller = MediaController(ctx)
                    controller.setAnchorView(this)
                    setMediaController(controller)
                    if (link.headers.isNotEmpty()) {
                        setVideoURI(Uri.parse(link.url), link.headers)
                    } else {
                        setVideoURI(Uri.parse(link.url))
                    }
                    setOnPreparedListener { mp ->
                        playerError = null
                        mp.start()
                    }
                    setOnErrorListener { _, what, extra ->
                        playerError = "Playback failed (code $what/$extra). Try Open External."
                        true
                    }
                }
            },
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.Center)
        )

        if (playerError != null) {
            Column(
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(playerError ?: "", color = Color(0xFFFCA5A5), fontSize = 13.sp)
                Button(
                    onClick = { onOpenExternal(link.url) },
                    colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent)
                ) {
                    Text("Open External Player")
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp)
                .align(Alignment.TopCenter),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onClose) {
                Icon(Icons.Default.Close, contentDescription = "Close Player", tint = Color.White)
            }
            TextButton(onClick = { onOpenExternal(link.url) }) {
                Text("Open External", color = EmeraldAccent)
            }
        }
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
                    val req = Request.Builder().url(url).build()
                    HttpHelper.client.newCall(req).execute().use { res ->
                        res.body?.byteStream()?.use { BitmapFactory.decodeStream(it) }
                    }
                }.getOrNull()
            }
        }
    }

    Box(
        modifier = modifier.background(Color(0xFF18201D)),
        contentAlignment = Alignment.Center
    ) {
        val bmp = bitmap
        if (bmp != null) {
            Image(
                bitmap = bmp.asImageBitmap(),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Icon(Icons.Default.Movie, contentDescription = null, tint = Color(0xFF4B5563), modifier = Modifier.size(36.dp))
        }
    }
}
