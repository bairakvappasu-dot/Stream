package com.example.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.provider.MediaDetails
import com.example.provider.MediaItem
import com.example.provider.Provider
import com.example.provider.ProviderRegistry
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
                    currentPage = page
                    items = if (page == 1) fetched else (items + fetched).distinctBy { it.id }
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
                    currentPage = page
                    items = fetched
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
                    activeDetails = details
                    activeLinks = links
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
                    activeLinks = links
                    val playable = links.firstOrNull { it.type != "youtube" }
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
        playingLink = link
    }

    fun closePlayer() {
        playingLink = null
    }

    fun addStremioAddon(manifestUrl: String) {
        if (manifestUrl.isBlank()) return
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
