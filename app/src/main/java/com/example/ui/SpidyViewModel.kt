package com.example.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.provider.AndroidSafetyReport
import com.example.provider.MediaDetails
import com.example.provider.MediaItem
import com.example.provider.Provider
import com.example.provider.ProviderRegistry
import com.example.provider.SecurityGuard
import com.example.provider.StreamLink
import com.example.provider.loadStremioAddonProvider
import kotlinx.coroutines.launch

class SpidyViewModel : ViewModel() {
    var providers by mutableStateOf(ProviderRegistry.builtInProviders)
        private set

    var activeProviderIndex by mutableIntStateOf(0)
        private set

    var items by mutableStateOf<List<MediaItem>>(emptyList())
        private set

    var currentPage by mutableIntStateOf(1)
        private set

    var searchQuery by mutableStateOf("")
        private set

    var loading by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    var activeDetails by mutableStateOf<MediaDetails?>(null)
        private set

    var activeLinks by mutableStateOf<List<StreamLink>>(emptyList())
        private set

    var playingLink by mutableStateOf<StreamLink?>(null)
        private set

    var safetyReport by mutableStateOf<AndroidSafetyReport?>(null)
        private set

    val activeProvider: Provider
        get() = providers.getOrElse(activeProviderIndex) { providers.first() }

    init {
        loadHome(1)
    }

    fun selectProvider(index: Int) {
        if (index in providers.indices) {
            activeProviderIndex = index
            searchQuery = ""
            loadHome(1)
        }
    }

    fun loadHome(page: Int) {
        viewModelScope.launch {
            loading = true
            errorMessage = null
            runCatching { activeProvider.home(page) }
                .onSuccess { fetched ->
                    val (clean, _) = SecurityGuard.sanitizeItems(fetched)
                    currentPage = page
                    items = if (page == 1) clean else (items + clean).distinctBy { it.id }
                }
                .onFailure { err ->
                    errorMessage = err.message ?: "Unable to load ${activeProvider.name}"
                }
            loading = false
        }
    }

    fun search(query: String, page: Int = 1) {
        searchQuery = query
        if (query.isBlank()) {
            loadHome(1)
            return
        }
        viewModelScope.launch {
            loading = true
            errorMessage = null
            runCatching { activeProvider.search(query, page) }
                .onSuccess { fetched ->
                    val (clean, _) = SecurityGuard.sanitizeItems(fetched)
                    currentPage = page
                    items = clean
                }
                .onFailure { err ->
                    errorMessage = err.message ?: "Search failed"
                }
            loading = false
        }
    }

    fun openDetails(item: MediaItem) {
        viewModelScope.launch {
            loading = true
            errorMessage = null
            runCatching {
                val d = activeProvider.details(item.url)
                val l = activeProvider.links(item.url)
                d to l
            }
                .onSuccess { (details, links) ->
                    val (safeLinks, _) = SecurityGuard.sanitizeLinks(links)
                    activeDetails = details.copy(
                        title = SecurityGuard.sanitizeText(details.title).ifBlank { "Untitled" },
                        synopsis = SecurityGuard.sanitizeText(details.synopsis),
                    )
                    activeLinks = safeLinks
                }
                .onFailure { err ->
                    errorMessage = err.message ?: "Failed to load details"
                }
            loading = false
        }
    }

    fun closeDetails() {
        activeDetails = null
        activeLinks = emptyList()
    }

    fun openEpisode(episodeUrl: String) {
        viewModelScope.launch {
            loading = true
            errorMessage = null
            runCatching { activeProvider.links(episodeUrl) }
                .onSuccess { links ->
                    val (safeLinks, _) = SecurityGuard.sanitizeLinks(links)
                    activeLinks = safeLinks
                    val playable = safeLinks.firstOrNull { it.type != "youtube" }
                    if (playable != null) {
                        playingLink = playable
                    }
                }
                .onFailure { err ->
                    errorMessage = err.message ?: "Failed to load episode links"
                }
            loading = false
        }
    }

    fun playLink(link: StreamLink) {
        if (SecurityGuard.isSafeUrl(link.url)) {
            playingLink = link
        } else {
            errorMessage = "Security Shield blocked unsafe stream URL."
        }
    }

    fun closePlayer() {
        playingLink = null
    }

    fun runSafetyCheckAndHeal(): AndroidSafetyReport {
        val (cleanItems, repairedItems) = SecurityGuard.sanitizeItems(items)
        val (cleanLinks, blockedLinks) = SecurityGuard.sanitizeLinks(activeLinks)
        items = cleanItems
        activeLinks = cleanLinks
        val safeProviders = providers.filter { SecurityGuard.isSafeUrl(it.baseUrl, requireHttps = true) }
        val removedProviders = providers.size - safeProviders.size
        if (removedProviders > 0 && safeProviders.isNotEmpty()) {
            providers = safeProviders
            if (activeProviderIndex >= safeProviders.size) {
                activeProviderIndex = 0
            }
        }
        val totalBlocked = blockedLinks + removedProviders
        val report = AndroidSafetyReport(
            healthy = repairedItems == 0 && totalBlocked == 0,
            repairedCount = repairedItems,
            blockedCount = totalBlocked,
            summary = if (repairedItems == 0 && totalBlocked == 0) {
                "All ${providers.size} providers, ${items.size} items, and ${activeLinks.size} stream links passed HTTPS & script safety checks."
            } else {
                "Auto-Healed $repairedItems item(s) and blocked $totalBlocked unsafe URL(s) or provider(s)."
            },
        )
        safetyReport = report
        return report
    }

    fun addStremioAddon(manifestUrl: String) {
        if (manifestUrl.isBlank()) return
        val normalized = manifestUrl.trim().replace("stremio://", "https://")
        if (!SecurityGuard.isSafeUrl(normalized, requireHttps = true)) {
            errorMessage = "Security Shield blocked addon: HTTPS URL required."
            return
        }
        viewModelScope.launch {
            loading = true
            errorMessage = null
            runCatching { loadStremioAddonProvider(manifestUrl) }
                .onSuccess { addon ->
                    providers = providers + addon
                    activeProviderIndex = providers.lastIndex
                    loadHome(1)
                }
                .onFailure { err ->
                    errorMessage = err.message ?: "Invalid Stremio manifest URL"
                    loading = false
                }
        }
    }
}
