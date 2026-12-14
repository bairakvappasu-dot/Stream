package com.example.ui

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.provider.AndroidSafetyReport
import com.example.provider.Cs3PluginEngine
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
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

enum class MainTab {
    HOME,
    SEARCH,
    LIBRARY,
    EXTENSIONS,
}

data class SearchGroup(
    val provider: Provider,
    val items: List<MediaItem>,
    val error: String? = null,
)

class SpidyViewModel(application: Application) : AndroidViewModel(application) {
    private val storage = SpidyStorage(application)
    private val engine = Cs3PluginEngine(application)

    var currentTab by mutableStateOf(MainTab.HOME)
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
            repos = storage.getRepos()
            installedPlugins = storage.getInstalledPlugins()
            watchlist = storage.getWatchlist()
            history = storage.getHistory()
            reloadEnabledProviders(loadHomeAfter = true)
            loading = false
        }
    }

    fun selectTab(tab: MainTab) {
        currentTab = tab
        errorMessage = null
    }

    fun clearMessages() {
        errorMessage = null
        statusMessage = null
    }

    fun selectProvider(index: Int) {
        if (index in providers.indices) {
            activeProviderIndex = index
            storage.setActivePluginId(providers[index].id)
            loadHome(1)
        }
    }

    fun loadHome(page: Int = 1) {
        val prov = activeProvider
        if (prov == null) {
            homeSections = emptyList()
            currentPage = 1
            return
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
                    homeSections = if (page == 1) {
                        sanitizedSections
                    } else {
                        mergeSections(homeSections, sanitizedSections)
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

    fun openDetails(item: MediaItem, explicitProvider: Provider? = null) {
        val prov = explicitProvider
            ?: providers.firstOrNull { it.id == item.providerId }
            ?: activeProvider
            ?: return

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
                    activeDetails = details.copy(
                        title = SecurityGuard.sanitizeText(details.title).ifBlank { item.title },
                        synopsis = SecurityGuard.sanitizeText(details.synopsis),
                        posterUrl = details.posterUrl ?: item.posterUrl,
                        backdropUrl = details.backdropUrl ?: item.backdropUrl ?: item.posterUrl,
                        providerId = prov.id,
                        providerName = prov.name,
                    )
                    activeLinks = safeLinks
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
                        val direct = safeLinks.firstOrNull { it.type != "youtube" } ?: safeLinks.first()
                        if (direct.type != "youtube") {
                            playLink(direct, episodeUrl)
                        }
                    }
                }
                .onFailure { err ->
                    errorMessage = "${prov.name}: ${err.message ?: err.javaClass.simpleName}"
                }
            loading = false
        }
    }

    fun playLink(link: StreamLink, episodeUrl: String = activeDetails?.url ?: "") {
        if (!SecurityGuard.isSafeUrl(link.url)) {
            errorMessage = "Security Shield blocked unsafe stream URL."
            return
        }
        playingLink = link
        playingTitle = activeDetails?.title?.ifBlank { link.name } ?: link.name
        playingEpisodeUrl = episodeUrl
        saveProgress(positionMs = 0L, durationMs = 0L)
    }

    fun saveProgress(positionMs: Long, durationMs: Long) {
        val details = activeDetails ?: return
        val prov = activeDetailsProvider ?: activeProvider ?: return
        val epUrl = playingEpisodeUrl.ifBlank { details.url }
        val entry = PlaybackHistoryEntry(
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
        val next = (listOf(entry) + history.filter { it.mediaUrl != entry.mediaUrl }).take(60)
        history = next
        storage.saveHistory(next)
    }

    fun resumeHistory(entry: PlaybackHistoryEntry) {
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
    }

    fun addRepo(rawUrl: String) {
        if (rawUrl.isBlank() || addingRepo) return
        viewModelScope.launch {
            addingRepo = true
            errorMessage = null
            statusMessage = null
            runCatching { ExtensionRepoManager.fetchRepo(rawUrl) }
                .onSuccess { repo ->
                    val next = listOf(repo) + repos.filter { it.url != repo.url }
                    repos = next
                    storage.saveRepos(next)
                    statusMessage = "Added ${repo.name} (${repo.plugins.size} plugins available)"
                    currentTab = MainTab.EXTENSIONS
                }
                .onFailure { err ->
                    errorMessage = err.message ?: "Failed to load extension repository"
                }
            addingRepo = false
        }
    }

    fun refreshRepo(repo: SavedRepo) {
        addRepo(repo.url)
    }

    fun removeRepo(repoUrl: String) {
        val next = repos.filter { it.url != repoUrl }
        repos = next
        storage.saveRepos(next)
    }

    fun installAndEnablePlugin(plugin: RepoPluginEntry, repoUrl: String) {
        if (installingPluginId != null) return
        viewModelScope.launch {
            installingPluginId = plugin.internalName
            errorMessage = null
            statusMessage = null
            runCatching {
                val localFile = if (plugin.isStremioAddon) {
                    null
                } else {
                    engine.downloadAndVerifyPlugin(plugin)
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
                storage.saveInstalledPlugins(updatedList)
                val loaded = engine.loadInstalledPlugin(newState)
                storage.setActivePluginId(loaded.firstOrNull()?.id)
            }
                .onSuccess {
                    reloadEnabledProviders(loadHomeAfter = true, focusInternalName = plugin.internalName)
                    statusMessage = "Installed & enabled ${plugin.name}"
                }
                .onFailure { err ->
                    val msg = err.message ?: "Failed to install ${plugin.name}"
                    errorMessage = msg
                    val updatedList = installedPlugins.map {
                        if (it.plugin.internalName == plugin.internalName) it.copy(loadError = msg, enabled = false)
                        else it
                    }
                    installedPlugins = updatedList
                    storage.saveInstalledPlugins(updatedList)
                }
            installingPluginId = null
        }
    }

    fun togglePluginEnabled(state: InstalledPluginState) {
        viewModelScope.launch {
            errorMessage = null
            val nextEnabled = !state.enabled
            val updated = installedPlugins.map {
                if (it.plugin.internalName == state.plugin.internalName) {
                    it.copy(enabled = nextEnabled, loadError = null)
                } else it
            }
            installedPlugins = updated
            storage.saveInstalledPlugins(updated)
            if (!nextEnabled) {
                engine.unloadPlugin(state.plugin.internalName)
            }
            reloadEnabledProviders(loadHomeAfter = true)
        }
    }

    fun uninstallPlugin(internalName: String) {
        viewModelScope.launch {
            errorMessage = null
            engine.deletePluginFiles(internalName)
            val updated = installedPlugins.filter { it.plugin.internalName != internalName }
            installedPlugins = updated
            storage.saveInstalledPlugins(updated)
            reloadEnabledProviders(loadHomeAfter = true)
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
            runCatching { engine.loadInstalledPlugin(st) }
                .onSuccess { list ->
                    loadedAll.addAll(list)
                    if (st.loadError != null) {
                        updatedStates[idx] = st.copy(loadError = null)
                    }
                }
                .onFailure { err ->
                    updatedStates[idx] = st.copy(loadError = err.message ?: "Load failed", enabled = false)
                }
        }
        installedPlugins = updatedStates
        storage.saveInstalledPlugins(updatedStates)
        providers = loadedAll

        val savedId = storage.getActivePluginId()
        activeProviderIndex = when {
            focusInternalName != null -> {
                loadedAll.indexOfFirst { it.id == focusInternalName || it.id.startsWith("$focusInternalName:") }
                    .takeIf { it >= 0 } ?: 0
            }
            savedId != null -> {
                loadedAll.indexOfFirst { it.id == savedId }.takeIf { it >= 0 } ?: 0
            }
            else -> 0
        }

        if (loadHomeAfter) {
            loadHome(1)
        }
    }

    fun runSafetyCheckAndHeal(): AndroidSafetyReport {
        var repaired = 0
        var blocked = 0

        val safeRepos = repos.filter { SecurityGuard.isSafeUrl(it.url, requireHttps = true) }
        blocked += (repos.size - safeRepos.size)
        if (safeRepos.size != repos.size) {
            repos = safeRepos
            storage.saveRepos(safeRepos)
        }

        val healedInstalled = mutableListOf<InstalledPluginState>()
        for (st in installedPlugins) {
            if (!SecurityGuard.isSafeUrl(st.plugin.url, requireHttps = true)) {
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
}
