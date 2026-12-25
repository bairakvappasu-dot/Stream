package com.example.ui

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.provider.AndroidSafetyReport
import com.example.provider.AppSettings
import com.example.provider.Cs3PluginEngine
import com.example.provider.EpisodeItem
import com.example.provider.ExtensionRepoManager
import com.example.provider.HomeSection
import com.example.provider.InstalledPluginState
import com.example.provider.MediaDetails
import com.example.provider.MediaItem
import com.example.provider.PlaybackHistoryEntry
import com.example.provider.Provider
import com.example.provider.RepoPluginEntry
import com.example.provider.SavedRepo
import com.example.provider.SecurityGuard
import com.example.provider.SpidyStorage
import com.example.provider.StreamLink
import com.example.provider.WatchlistEntry
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import java.lang.reflect.InvocationTargetException

enum class MainTab {
    HOME,
    SEARCH,
    LIBRARY,
    EXTENSIONS,
    SETTINGS,
}

data class SearchGroup(
    val provider: Provider,
    val items: List<MediaItem>,
    val error: String? = null,
)

class SpidyViewModel(application: Application) : AndroidViewModel(application) {
    private val storage = SpidyStorage(application)
    private val engine = Cs3PluginEngine(application)
    private val homeCache = mutableMapOf<String, List<HomeSection>>()
    private val detailsCache = mutableMapOf<String, Pair<MediaDetails, List<StreamLink>>>()

    var currentTab by mutableStateOf(MainTab.HOME)
        private set

    var appSettings by mutableStateOf(AppSettings())
        private set

    var repos by mutableStateOf<List<SavedRepo>>(emptyList())
        private set

    var installedPlugins by mutableStateOf<List<InstalledPluginState>>(emptyList())
        private set

    var providers by mutableStateOf<List<Provider>>(emptyList())
        private set

    var activeProviderIndex by mutableIntStateOf(0)
        private set

    var homeSections by mutableStateOf<List<HomeSection>>(emptyList())
        private set

    var currentPage by mutableIntStateOf(1)
        private set

    var searchQuery by mutableStateOf("")
        private set

    var searchProviderFilter by mutableStateOf<String?>(null)
        private set

    var searchGroups by mutableStateOf<List<SearchGroup>>(emptyList())
        private set

    var searching by mutableStateOf(false)
        private set

    var loading by mutableStateOf(false)
        private set

    var installingPluginId by mutableStateOf<String?>(null)
        private set

    var addingRepo by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    var statusMessage by mutableStateOf<String?>(null)
        private set

    var activeDetails by mutableStateOf<MediaDetails?>(null)
        private set

    var activeDetailsProvider by mutableStateOf<Provider?>(null)
        private set

    var activeLinks by mutableStateOf<List<StreamLink>>(emptyList())
        private set

    var playingLink by mutableStateOf<StreamLink?>(null)
        private set

    var playingTitle by mutableStateOf("")
        private set

    var playingEpisodeUrl by mutableStateOf("")
        private set

    var playingStartPositionMs by mutableLongStateOf(0L)
        private set

    var watchlist by mutableStateOf<List<WatchlistEntry>>(emptyList())
        private set

    var history by mutableStateOf<List<PlaybackHistoryEntry>>(emptyList())
        private set

    var safetyReport by mutableStateOf<AndroidSafetyReport?>(null)
        private set

    val activeProvider: Provider?
        get() = providers.getOrNull(activeProviderIndex) ?: providers.firstOrNull()

    init {
        bootFromStorage()
    }

    private fun bootFromStorage() {
        viewModelScope.launch {
            loading = true
            try {
                val bootData = withContext(Dispatchers.IO) {
                    BootSnapshot(
                        settings = storage.getSettings(),
                        repos = storage.getRepos(),
                        installed = storage.getInstalledPlugins(),
                        watchlist = storage.getWatchlist(),
                        history = storage.getHistory(),
                    )
                }
                appSettings = bootData.settings
                repos = bootData.repos
                installedPlugins = bootData.installed
                watchlist = bootData.watchlist
                history = bootData.history
                reloadEnabledProviders(loadHomeAfter = true)
            } catch (e: CancellationException) {
                throw e
            } catch (t: Throwable) {
                errorMessage = rootCauseMessage(t, "Failed initializing extensions")
            } finally {
                loading = false
            }
        }
    }

    private data class BootSnapshot(
        val settings: AppSettings,
        val repos: List<SavedRepo>,
        val installed: List<InstalledPluginState>,
        val watchlist: List<WatchlistEntry>,
        val history: List<PlaybackHistoryEntry>,
    )

    private fun belongsToPlugin(providerId: String, internalName: String): Boolean {
        return providerId == internalName || providerId.startsWith("$internalName:")
    }

    private fun rootCauseMessage(t: Throwable, fallback: String): String {
        if (t is TimeoutCancellationException) {
            return "Timed out ($fallback). Check network or try again."
        }
        var cur: Throwable = t
        var depth = 0
        while (depth < 6) {
            val next = when (cur) {
                is InvocationTargetException -> cur.targetException ?: cur.cause
                is ExceptionInInitializerError -> cur.exception ?: cur.cause
                else -> cur.cause
            } ?: break
            cur = next
            depth++
        }
        val msg = cur.message?.trim().takeIf { !it.isNullOrBlank() }
        return if (msg != null) msg else "${cur.javaClass.simpleName}: $fallback"
    }

    fun selectTab(tab: MainTab) {
        currentTab = tab
        errorMessage = null
    }

    fun clearMessages() {
        errorMessage = null
        statusMessage = null
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        val next = storage.saveSettings(transform(appSettings))
        appSettings = next
        statusMessage = "Settings saved"
    }

    fun resetSettingsToDefaults() {
        appSettings = storage.resetSettings()
        statusMessage = "Player settings reset to defaults"
    }

    fun clearAllCaches() {
        homeCache.clear()
        detailsCache.clear()
        statusMessage = "Cleared feed & details cache"
    }

    fun clearWatchlist() {
        watchlist = emptyList()
        storage.saveWatchlist(emptyList())
        statusMessage = "Cleared watchlist"
    }

    fun selectProvider(index: Int) {
        if (index in providers.indices) {
            activeProviderIndex = index
            storage.setActivePluginId(providers[index].id)
            loadHome(page = 1, forceRefresh = false)
        }
    }

    fun loadHome(page: Int = 1, forceRefresh: Boolean = false) {
        val prov = activeProvider
        if (prov == null) {
            homeSections = emptyList()
            currentPage = 1
            return
        }
        if (page == 1 && !forceRefresh) {
            val cached = homeCache[prov.id]
            if (cached != null) {
                homeSections = cached
                currentPage = 1
                errorMessage = null
                return
            }
        }
        viewModelScope.launch {
            loading = true
            errorMessage = null
            runCatching { prov.homeSections(page) }
                .onSuccess { fetchedSections ->
                    val sanitizedSections = fetchedSections.mapNotNull { sec ->
                        val (clean, _) = SecurityGuard.sanitizeItems(sec.items)
                        if (clean.isEmpty()) null else HomeSection(sec.title, clean)
                    }
                    currentPage = page
                    val nextList = if (page == 1) {
                        sanitizedSections
                    } else {
                        mergeSections(homeSections, sanitizedSections)
                    }
                    homeSections = nextList
                    if (nextList.isNotEmpty()) {
                        homeCache[prov.id] = nextList
                    }
                    if (homeSections.isEmpty() && page == 1) {
                        errorMessage = "${prov.name} returned no titles on home page. Try Search or another plugin."
                    }
                }
                .onFailure { err ->
                    errorMessage = "${prov.name}: ${err.message ?: "Unable to load home feed"}"
                }
            loading = false
        }
    }

    private fun mergeSections(
        existing: List<HomeSection>,
        incoming: List<HomeSection>,
    ): List<HomeSection> {
        val map = linkedMapOf<String, MutableList<MediaItem>>()
        existing.forEach { sec -> map.getOrPut(sec.title) { mutableListOf() }.addAll(sec.items) }
        incoming.forEach { sec -> map.getOrPut(sec.title) { mutableListOf() }.addAll(sec.items) }
        return map.map { (title, list) -> HomeSection(title, list.distinctBy { it.url }) }
    }

    fun setSearchFilter(providerId: String?) {
        searchProviderFilter = providerId
        if (searchQuery.isNotBlank()) {
            search(searchQuery)
        }
    }

    fun search(query: String) {
        searchQuery = query
        val clean = query.trim()
        if (clean.isEmpty()) {
            searchGroups = emptyList()
            return
        }
        val targets = searchProviderFilter?.let { id ->
            providers.filter { it.id == id }
        } ?: providers

        if (targets.isEmpty()) {
            searchGroups = emptyList()
            errorMessage = "No installed extensions enabled. Install & enable a plugin first."
            return
        }

        viewModelScope.launch {
            searching = true
            errorMessage = null
            val qNorm = clean.lowercase().replace(Regex("[^a-z0-9]"), "")
            val results = coroutineScope {
                targets.map { prov ->
                    async {
                        runCatching {
                            val raw = prov.search(clean, 1)
                            val (safeItems, _) = SecurityGuard.sanitizeItems(raw)
                            val sorted = safeItems.sortedBy { item ->
                                val tNorm = item.title.lowercase().replace(Regex("[^a-z0-9]"), "")
                                when {
                                    tNorm == qNorm -> 0
                                    tNorm.startsWith(qNorm) -> 1
                                    tNorm.contains(qNorm) -> 2
                                    else -> 3
                                }
                            }
                            SearchGroup(prov, sorted)
                        }.getOrElse { err ->
                            SearchGroup(prov, emptyList(), err.message ?: "Search failed")
                        }
                    }
                }.awaitAll()
            }
            searchGroups = results
            searching = false
        }
    }

    fun openDetails(item: MediaItem, explicitProvider: Provider? = null, forceRefresh: Boolean = false) {
        val prov = explicitProvider
            ?: providers.firstOrNull { it.id == item.providerId }
            ?: activeProvider
            ?: return

        val cacheKey = "${prov.id}:${item.url}"
        if (!forceRefresh) {
            val cached = detailsCache[cacheKey]
            if (cached != null) {
                activeDetailsProvider = prov
                activeDetails = cached.first
                activeLinks = cached.second
                errorMessage = null
                return
            }
        }

        viewModelScope.launch {
            loading = true
            errorMessage = null
            activeDetailsProvider = prov
            runCatching {
                val d = prov.details(item.url)
                val initialLinkTarget = d.dataUrl
                var linkErr: Throwable? = null
                val links = if (!initialLinkTarget.isNullOrBlank()) {
                    runCatching { prov.links(initialLinkTarget) }
                        .onFailure { linkErr = it }
                        .getOrDefault(emptyList())
                } else {
                    emptyList()
                }
                Triple(d, links, linkErr)
            }
                .onSuccess { (details, links, linkErr) ->
                    val (safeLinks, _) = SecurityGuard.sanitizeLinks(links)
                    val built = details.copy(
                        title = SecurityGuard.sanitizeText(details.title).ifBlank { item.title },
                        synopsis = SecurityGuard.sanitizeText(details.synopsis),
                        posterUrl = details.posterUrl ?: item.posterUrl,
                        backdropUrl = details.backdropUrl ?: item.backdropUrl ?: item.posterUrl,
                        providerId = prov.id,
                        providerName = prov.name,
                    )
                    activeDetails = built
                    activeLinks = safeLinks
                    detailsCache[cacheKey] = built to safeLinks
                    if (safeLinks.isEmpty() && linkErr != null) {
                        errorMessage = "${prov.name}: ${linkErr.message ?: linkErr.javaClass.simpleName}"
                    }
                }
                .onFailure { err ->
                    errorMessage = err.message ?: "Failed to load details from ${prov.name}"
                }
            loading = false
        }
    }

    fun retryLoadLinks() {
        val target = activeDetails?.dataUrl ?: activeDetails?.episodes?.firstOrNull()?.url ?: return
        loadEpisodeLinks(target, autoPlayFirst = false)
    }

    fun closeDetails() {
        activeDetails = null
        activeDetailsProvider = null
        activeLinks = emptyList()
    }

    fun loadEpisodeLinks(episodeUrl: String, autoPlayFirst: Boolean = true) {
        val prov = activeDetailsProvider ?: activeProvider ?: return
        viewModelScope.launch {
            loading = true
            errorMessage = null
            runCatching { prov.links(episodeUrl) }
                .onSuccess { rawLinks ->
                    val (safeLinks, _) = SecurityGuard.sanitizeLinks(rawLinks)
                    activeLinks = safeLinks
                    if (safeLinks.isEmpty()) {
                        errorMessage = "${prov.name} returned no stream links for this item."
                    } else if (autoPlayFirst) {
                        val preferred = pickPreferredLink(safeLinks, appSettings.preferredQuality)
                        if (preferred.type != "youtube") {
                            playLink(preferred, episodeUrl)
                        }
                    }
                }
                .onFailure { err ->
                    errorMessage = "${prov.name}: ${err.message ?: err.javaClass.simpleName}"
                }
            loading = false
        }
    }

    fun hasNextEpisode(): Boolean = findNextEpisode() != null

    private fun findNextEpisode(): EpisodeItem? {
        val eps = activeDetails?.episodes.orEmpty()
        if (eps.size < 2 || playingEpisodeUrl.isBlank()) return null
        val idx = eps.indexOfFirst { it.url == playingEpisodeUrl }
        return if (idx >= 0 && idx + 1 < eps.size) eps[idx + 1] else null
    }

    fun playNextEpisode() {
        val next = findNextEpisode() ?: return
        loadEpisodeLinks(next.url, autoPlayFirst = true)
    }

    fun playDirectUrl(rawUrl: String, customTitle: String = "", resumePositionMs: Long = 0L) {
        val clean = rawUrl.trim()
        if (!SecurityGuard.isSafeUrl(clean, requireHttps = false)) {
            errorMessage = "Enter a valid HTTP or HTTPS stream URL (.m3u8, .mp4, .mpd)."
            return
        }
        val lower = clean.lowercase()
        val type = when {
            lower.contains(".m3u8") -> "hls"
            lower.contains(".mpd") -> "dash"
            else -> "mp4"
        }
        val derivedTitle = customTitle.trim().ifBlank {
            runCatching { android.net.Uri.parse(clean).lastPathSegment }
                .getOrNull()
                ?.takeIf { it.isNotBlank() }
                ?: "Network Stream"
        }
        val link = StreamLink(
            name = "Network URL",
            url = clean,
            quality = "Direct",
            type = type,
            source = "Direct Stream",
        )
        errorMessage = null
        activeDetails = null
        activeDetailsProvider = null
        activeLinks = listOf(link)
        playingTitle = derivedTitle
        playingEpisodeUrl = clean
        playingStartPositionMs = resumePositionMs
        playingLink = link
    }

    fun playLink(
        link: StreamLink,
        episodeUrl: String = activeDetails?.url ?: "",
        preservePositionMs: Long? = null,
    ) {
        if (!SecurityGuard.isSafeUrl(link.url)) {
            errorMessage = "Security Shield blocked unsafe stream URL."
            return
        }
        val targetEpUrl = episodeUrl.ifBlank { activeDetails?.url ?: "" }
        val resumeMs = preservePositionMs ?: if (appSettings.rememberPosition) {
            history.firstOrNull {
                it.episodeUrl == targetEpUrl || it.mediaUrl == activeDetails?.url
            }?.let { h ->
                if (h.positionMs > 4000L && (h.durationMs <= 0L || h.positionMs < h.durationMs - 10_000L)) {
                    h.positionMs
                } else 0L
            } ?: 0L
        } else 0L

        val epObj = activeDetails?.episodes?.firstOrNull { it.url == targetEpUrl }
        val baseTitle = activeDetails?.title?.ifBlank { link.name } ?: link.name
        playingTitle = if (epObj != null && epObj.title.isNotBlank() && epObj.title != baseTitle) {
            "$baseTitle · S${epObj.season}E${epObj.episode}"
        } else {
            baseTitle
        }
        playingEpisodeUrl = targetEpUrl
        playingStartPositionMs = resumeMs
        playingLink = link
        if (resumeMs == 0L) {
            saveProgress(positionMs = 0L, durationMs = 0L)
        }
    }

    fun saveProgress(positionMs: Long, durationMs: Long) {
        if (!appSettings.rememberPosition) return
        val details = activeDetails
        val entry = if (details != null) {
            val prov = activeDetailsProvider ?: activeProvider ?: return
            val epUrl = playingEpisodeUrl.ifBlank { details.url }
            PlaybackHistoryEntry(
                mediaUrl = details.url,
                episodeUrl = epUrl,
                title = details.title,
                posterUrl = details.posterUrl,
                providerId = prov.id,
                providerName = prov.name,
                positionMs = positionMs,
                durationMs = durationMs,
                updatedAt = System.currentTimeMillis(),
            )
        } else {
            val url = playingEpisodeUrl.ifBlank { playingLink?.url.orEmpty() }
            if (url.isBlank()) return
            PlaybackHistoryEntry(
                mediaUrl = url,
                episodeUrl = url,
                title = playingTitle.ifBlank { "Network Stream" },
                posterUrl = null,
                providerId = "network-stream",
                providerName = "Network URL",
                positionMs = positionMs,
                durationMs = durationMs,
                updatedAt = System.currentTimeMillis(),
            )
        }
        val next = (listOf(entry) + history.filter { it.mediaUrl != entry.mediaUrl }).take(60)
        history = next
        storage.saveHistory(next)
    }

    fun resumeHistory(entry: PlaybackHistoryEntry) {
        if (entry.providerId == "network-stream") {
            val resumeAt = if (entry.positionMs > 4000L && (entry.durationMs <= 0L || entry.positionMs < entry.durationMs - 10_000L)) {
                entry.positionMs
            } else 0L
            playDirectUrl(entry.mediaUrl, entry.title, resumePositionMs = resumeAt)
            return
        }
        val prov = providers.firstOrNull { it.id == entry.providerId } ?: activeProvider ?: return
        openDetails(
            MediaItem(
                id = "${entry.providerId}:${entry.mediaUrl}",
                title = entry.title,
                url = entry.mediaUrl,
                posterUrl = entry.posterUrl,
                providerId = entry.providerId,
                providerName = entry.providerName,
            ),
            explicitProvider = prov,
        )
    }

    fun clearHistory() {
        history = emptyList()
        storage.saveHistory(emptyList())
        statusMessage = "Cleared watch history"
    }

    fun isInWatchlist(mediaUrl: String): Boolean = watchlist.any { it.item.url == mediaUrl }

    fun toggleWatchlist(details: MediaDetails) {
        val prov = activeDetailsProvider ?: activeProvider
        val existing = watchlist.any { it.item.url == details.url }
        val next = if (existing) {
            watchlist.filter { it.item.url != details.url }
        } else {
            val item = MediaItem(
                id = "${details.providerId}:${details.url}",
                title = details.title,
                url = details.url,
                posterUrl = details.posterUrl,
                backdropUrl = details.backdropUrl,
                year = details.year,
                kind = details.kind,
                rating = details.rating,
                badge = prov?.name ?: details.providerName,
                providerId = details.providerId.ifBlank { prov?.id.orEmpty() },
                providerName = details.providerName.ifBlank { prov?.name.orEmpty() },
            )
            listOf(WatchlistEntry(item = item)) + watchlist
        }
        watchlist = next
        storage.saveWatchlist(next)
    }

    fun closePlayer() {
        playingLink = null
        playingStartPositionMs = 0L
    }

    fun addRepo(rawUrl: String) {
        if (rawUrl.isBlank() || addingRepo) return
        viewModelScope.launch {
            addingRepo = true
            errorMessage = null
            statusMessage = null
            try {
                val repo = withTimeout(30_000L) {
                    ExtensionRepoManager.fetchRepo(rawUrl)
                }
                val next = listOf(repo) + repos.filter { it.url != repo.url }
                repos = next
                withContext(Dispatchers.IO) {
                    storage.saveRepos(next)
                }
                statusMessage = "Added ${repo.name} (${repo.plugins.size} plugins available)"
                currentTab = MainTab.EXTENSIONS
            } catch (e: TimeoutCancellationException) {
                errorMessage = rootCauseMessage(e, "Failed to load extension repository")
            } catch (e: CancellationException) {
                throw e
            } catch (err: Throwable) {
                errorMessage = rootCauseMessage(err, "Failed to load extension repository")
            } finally {
                addingRepo = false
            }
        }
    }

    fun refreshRepo(repo: SavedRepo) {
        addRepo(repo.url)
    }

    fun removeRepo(repoUrl: String) {
        val next = repos.filter { it.url != repoUrl }
        repos = next
        viewModelScope.launch(Dispatchers.IO) {
            storage.saveRepos(next)
        }
    }

    fun installAndEnablePlugin(plugin: RepoPluginEntry, repoUrl: String) {
        if (installingPluginId != null) return
        viewModelScope.launch {
            installingPluginId = plugin.internalName
            errorMessage = null
            statusMessage = null
            try {
                val localFile = if (plugin.isStremioAddon) {
                    null
                } else {
                    withTimeout(45_000L) {
                        engine.downloadAndVerifyPlugin(plugin)
                    }
                }
                val newState = InstalledPluginState(
                    plugin = plugin,
                    repoUrl = repoUrl,
                    localPath = localFile?.absolutePath,
                    enabled = true,
                    installedAt = System.currentTimeMillis(),
                    loadError = null,
                )
                val updatedList = installedPlugins.filter { it.plugin.internalName != plugin.internalName } + newState
                installedPlugins = updatedList
                withContext(Dispatchers.IO) {
                    storage.saveInstalledPlugins(updatedList)
                }

                val loaded = withTimeout(30_000L) {
                    engine.loadInstalledPlugin(newState)
                }

                val merged = providers.filterNot { belongsToPlugin(it.id, plugin.internalName) } + loaded
                providers = merged
                homeCache.clear()

                if (loaded.isNotEmpty()) {
                    val focusIdx = merged.indexOfFirst { belongsToPlugin(it.id, plugin.internalName) }
                        .takeIf { it >= 0 } ?: 0
                    activeProviderIndex = focusIdx
                    withContext(Dispatchers.IO) {
                        storage.setActivePluginId(loaded.first().id)
                    }
                    loadHome(page = 1, forceRefresh = false)
                    statusMessage = "Installed & enabled ${plugin.name}"
                } else {
                    statusMessage = "Installed & enabled ${plugin.name} (extractors loaded)"
                }
            } catch (e: TimeoutCancellationException) {
                val msg = rootCauseMessage(e, "Failed to install ${plugin.name}")
                errorMessage = msg
                val updatedList = installedPlugins.map {
                    if (it.plugin.internalName == plugin.internalName) {
                        it.copy(loadError = msg, enabled = false)
                    } else it
                }
                installedPlugins = updatedList
                withContext(Dispatchers.IO) {
                    storage.saveInstalledPlugins(updatedList)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (err: Throwable) {
                val msg = rootCauseMessage(err, "Failed to install ${plugin.name}")
                errorMessage = msg
                val updatedList = installedPlugins.map {
                    if (it.plugin.internalName == plugin.internalName) {
                        it.copy(loadError = msg, enabled = false)
                    } else it
                }
                installedPlugins = updatedList
                withContext(Dispatchers.IO) {
                    storage.saveInstalledPlugins(updatedList)
                }
            } finally {
                installingPluginId = null
            }
        }
    }

    fun togglePluginEnabled(state: InstalledPluginState) {
        if (installingPluginId != null) return
        viewModelScope.launch {
            installingPluginId = state.plugin.internalName
            errorMessage = null
            val nextEnabled = !state.enabled
            try {
                if (!nextEnabled) {
                    engine.unloadPlugin(state.plugin.internalName)
                    val updated = installedPlugins.map {
                        if (it.plugin.internalName == state.plugin.internalName) {
                            it.copy(enabled = false, loadError = null)
                        } else it
                    }
                    installedPlugins = updated
                    withContext(Dispatchers.IO) {
                        storage.saveInstalledPlugins(updated)
                    }
                    val remaining = providers.filterNot { belongsToPlugin(it.id, state.plugin.internalName) }
                    providers = remaining
                    activeProviderIndex = activeProviderIndex.coerceIn(0, (remaining.size - 1).coerceAtLeast(0))
                    homeCache.clear()
                    loadHome(page = 1, forceRefresh = false)
                } else {
                    val targetState = state.copy(enabled = true, loadError = null)
                    val loaded = withTimeout(30_000L) {
                        engine.loadInstalledPlugin(targetState)
                    }
                    val updated = installedPlugins.map {
                        if (it.plugin.internalName == state.plugin.internalName) targetState else it
                    }
                    installedPlugins = updated
                    withContext(Dispatchers.IO) {
                        storage.saveInstalledPlugins(updated)
                    }
                    val merged = providers.filterNot { belongsToPlugin(it.id, state.plugin.internalName) } + loaded
                    providers = merged
                    homeCache.clear()
                    if (loaded.isNotEmpty()) {
                        activeProviderIndex = merged.indexOfFirst { belongsToPlugin(it.id, state.plugin.internalName) }
                            .takeIf { it >= 0 } ?: 0
                        withContext(Dispatchers.IO) {
                            storage.setActivePluginId(loaded.first().id)
                        }
                        loadHome(page = 1, forceRefresh = false)
                    }
                    statusMessage = "Enabled ${state.plugin.name}"
                }
            } catch (e: TimeoutCancellationException) {
                val msg = rootCauseMessage(e, "Failed loading ${state.plugin.name}")
                errorMessage = msg
                val updated = installedPlugins.map {
                    if (it.plugin.internalName == state.plugin.internalName) {
                        it.copy(enabled = false, loadError = msg)
                    } else it
                }
                installedPlugins = updated
                withContext(Dispatchers.IO) {
                    storage.saveInstalledPlugins(updated)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (err: Throwable) {
                val msg = rootCauseMessage(err, "Failed loading ${state.plugin.name}")
                errorMessage = msg
                val updated = installedPlugins.map {
                    if (it.plugin.internalName == state.plugin.internalName) {
                        it.copy(enabled = false, loadError = msg)
                    } else it
                }
                installedPlugins = updated
                withContext(Dispatchers.IO) {
                    storage.saveInstalledPlugins(updated)
                }
            } finally {
                installingPluginId = null
            }
        }
    }

    fun uninstallPlugin(internalName: String) {
        viewModelScope.launch {
            errorMessage = null
            runCatching { engine.deletePluginFiles(internalName) }
            val updated = installedPlugins.filter { it.plugin.internalName != internalName }
            installedPlugins = updated
            withContext(Dispatchers.IO) {
                storage.saveInstalledPlugins(updated)
            }
            val remaining = providers.filterNot { belongsToPlugin(it.id, internalName) }
            providers = remaining
            activeProviderIndex = activeProviderIndex.coerceIn(0, (remaining.size - 1).coerceAtLeast(0))
            homeCache.clear()
            detailsCache.clear()
            loadHome(page = 1, forceRefresh = false)
            statusMessage = "Uninstalled $internalName"
        }
    }

    private suspend fun reloadEnabledProviders(
        loadHomeAfter: Boolean,
        focusInternalName: String? = null,
    ) {
        val loadedAll = mutableListOf<Provider>()
        val updatedStates = installedPlugins.toMutableList()
        for (idx in updatedStates.indices) {
            val st = updatedStates[idx]
            if (!st.enabled) continue
            try {
                val list = withTimeout(25_000L) {
                    engine.loadInstalledPlugin(st)
                }
                loadedAll.addAll(list)
                if (st.loadError != null) {
                    updatedStates[idx] = st.copy(loadError = null)
                }
            } catch (e: TimeoutCancellationException) {
                updatedStates[idx] = st.copy(
                    loadError = rootCauseMessage(e, "Load failed"),
                    enabled = false,
                )
            } catch (e: CancellationException) {
                throw e
            } catch (err: Throwable) {
                updatedStates[idx] = st.copy(
                    loadError = rootCauseMessage(err, "Load failed"),
                    enabled = false,
                )
            }
        }
        installedPlugins = updatedStates
        withContext(Dispatchers.IO) {
            storage.saveInstalledPlugins(updatedStates)
        }
        providers = loadedAll

        val savedId = withContext(Dispatchers.IO) { storage.getActivePluginId() }
        activeProviderIndex = when {
            focusInternalName != null -> {
                loadedAll.indexOfFirst { belongsToPlugin(it.id, focusInternalName) }
                    .takeIf { it >= 0 } ?: 0
            }
            savedId != null -> {
                loadedAll.indexOfFirst { it.id == savedId }.takeIf { it >= 0 } ?: 0
            }
            else -> 0
        }

        if (loadHomeAfter) {
            loadHome(page = 1, forceRefresh = false)
        }
    }

    fun runSafetyCheckAndHeal(): AndroidSafetyReport {
        var repaired = 0
        var blocked = 0

        val safeRepos = repos.filter { SecurityGuard.isSafeUrl(it.url, requireHttps = false) }
        blocked += (repos.size - safeRepos.size)
        if (safeRepos.size != repos.size) {
            repos = safeRepos
            storage.saveRepos(safeRepos)
        }

        val healedInstalled = mutableListOf<InstalledPluginState>()
        for (st in installedPlugins) {
            if (!SecurityGuard.isSafeUrl(st.plugin.url, requireHttps = false)) {
                blocked++
                continue
            }
            if (!st.plugin.isStremioAddon && st.localPath != null) {
                val f = java.io.File(st.localPath)
                if (f.exists()) {
                    val (ok, _) = SecurityGuard.inspectCs3Archive(f)
                    if (!ok) {
                        f.setWritable(true)
                        f.delete()
                        blocked++
                        healedInstalled.add(st.copy(enabled = false, localPath = null, loadError = "Quarantined invalid .cs3 archive"))
                        continue
                    } else if (f.canWrite()) {
                        f.setReadOnly()
                        repaired++
                    }
                }
            }
            healedInstalled.add(st)
        }
        if (healedInstalled != installedPlugins) {
            installedPlugins = healedInstalled
            storage.saveInstalledPlugins(healedInstalled)
        }

        val (cleanLinks, blockedLinks) = SecurityGuard.sanitizeLinks(activeLinks)
        activeLinks = cleanLinks
        blocked += blockedLinks

        val report = AndroidSafetyReport(
            healthy = repaired == 0 && blocked == 0,
            repairedCount = repaired,
            blockedCount = blocked,
            summary = if (repaired == 0 && blocked == 0) {
                "Verified ${repos.size} repo(s), ${installedPlugins.size} plugin(s), and ${activeLinks.size} stream link(s). No threats or corrupt files found."
            } else {
                "Auto-Healed $repaired permission(s)/item(s) and blocked/quarantined $blocked unsafe entry(s)."
            },
        )
        safetyReport = report
        return report
    }

    companion object {
        fun pickPreferredLink(links: List<StreamLink>, preferredQuality: String): StreamLink {
            val nonYoutube = links.filter { it.type != "youtube" }
            val candidates = nonYoutube.ifEmpty { links }
            if (preferredQuality.equals("auto", ignoreCase = true) || candidates.size <= 1) {
                return candidates.first()
            }
            val exact = candidates.firstOrNull {
                it.quality.contains(preferredQuality, ignoreCase = true) ||
                    it.name.contains(preferredQuality, ignoreCase = true)
            }
            return exact ?: candidates.first()
        }
    }
}
