package com.example.provider

data class MediaItem(
    val id: String,
    val title: String,
    val url: String,
    val posterUrl: String? = null,
    val backdropUrl: String? = null,
    val year: Int? = null,
    val kind: String = "movie",
    val rating: Double? = null,
    val badge: String? = null,
    val providerId: String = "",
    val providerName: String = "",
)

data class HomeSection(
    val title: String,
    val items: List<MediaItem>,
)

data class EpisodeItem(
    val id: String,
    val season: Int,
    val episode: Int,
    val title: String,
    val url: String,
    val synopsis: String = "",
    val posterUrl: String? = null,
)

data class MediaDetails(
    val title: String,
    val url: String,
    val synopsis: String,
    val posterUrl: String? = null,
    val backdropUrl: String? = null,
    val year: Int? = null,
    val rating: Double? = null,
    val kind: String = "movie",
    val genres: List<String> = emptyList(),
    val cast: List<String> = emptyList(),
    val director: String? = null,
    val episodes: List<EpisodeItem> = emptyList(),
    val dataUrl: String? = null,
    val providerId: String = "",
    val providerName: String = "",
)

data class SubtitleItem(
    val lang: String,
    val url: String,
    val headers: Map<String, String> = emptyMap(),
)

data class StreamLink(
    val name: String,
    val url: String,
    val quality: String = "Auto",
    val type: String = "mp4",
    val headers: Map<String, String> = emptyMap(),
    val source: String = "",
    val subtitles: List<SubtitleItem> = emptyList(),
    val drmKid: String? = null,
    val drmKey: String? = null,
    val drmLicenseUrl: String? = null,
)

data class RepoPluginEntry(
    val internalName: String,
    val name: String,
    val url: String,
    val version: Int = 1,
    val apiVersion: Int = 1,
    val language: String = "multi",
    val description: String = "",
    val iconUrl: String? = null,
    val tvTypes: List<String> = emptyList(),
    val authors: List<String> = emptyList(),
    val status: Int = 1,
    val isStremioAddon: Boolean = false,
)

data class SavedRepo(
    val url: String,
    val name: String,
    val description: String = "",
    val iconUrl: String? = null,
    val manifestVersion: Int = 1,
    val plugins: List<RepoPluginEntry> = emptyList(),
    val addedAt: Long = System.currentTimeMillis(),
)

data class InstalledPluginState(
    val plugin: RepoPluginEntry,
    val repoUrl: String,
    val localPath: String? = null,
    val enabled: Boolean = true,
    val installedAt: Long = System.currentTimeMillis(),
    val loadError: String? = null,
)

data class WatchlistEntry(
    val item: MediaItem,
    val addedAt: Long = System.currentTimeMillis(),
)

data class PlaybackHistoryEntry(
    val mediaUrl: String,
    val episodeUrl: String,
    val title: String,
    val posterUrl: String? = null,
    val providerId: String,
    val providerName: String,
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val updatedAt: Long = System.currentTimeMillis(),
)

data class AppSettings(
    val defaultPlaybackSpeed: Float = 1.0f,
    val seekIncrementSec: Int = 10,
    val autoPlayNext: Boolean = true,
    val rememberPosition: Boolean = true,
    val defaultResizeMode: Int = 0, // 0=Fit, 1=Zoom, 2=Fill
    val preferredQuality: String = "auto", // auto, 1080p, 720p, 480p
    val playerGesturesEnabled: Boolean = true,
    val defaultSubtitlesEnabled: Boolean = true,
) {
    companion object {
        val VALID_SPEEDS = listOf(0.5f, 0.75f, 1.0f, 1.25f, 1.5f, 2.0f)
        val VALID_SEEK_STEPS = listOf(5, 10, 15, 30)
        val VALID_QUALITIES = listOf("auto", "1080p", "720p", "480p")

        fun normalize(raw: AppSettings): AppSettings = AppSettings(
            defaultPlaybackSpeed = if (raw.defaultPlaybackSpeed in VALID_SPEEDS) raw.defaultPlaybackSpeed else 1.0f,
            seekIncrementSec = if (raw.seekIncrementSec in VALID_SEEK_STEPS) raw.seekIncrementSec else 10,
            autoPlayNext = raw.autoPlayNext,
            rememberPosition = raw.rememberPosition,
            defaultResizeMode = raw.defaultResizeMode.coerceIn(0, 2),
            preferredQuality = if (raw.preferredQuality in VALID_QUALITIES) raw.preferredQuality else "auto",
            playerGesturesEnabled = raw.playerGesturesEnabled,
            defaultSubtitlesEnabled = raw.defaultSubtitlesEnabled,
        )
    }
}

interface Provider {
    val id: String
    val apiVersion: Int get() = 1
    val name: String
    val lang: String
    val baseUrl: String
    suspend fun homeSections(page: Int): List<HomeSection> =
        listOf(HomeSection(name, home(page)))
    suspend fun home(page: Int): List<MediaItem>
    suspend fun search(q: String, page: Int): List<MediaItem>
    suspend fun details(url: String): MediaDetails
    suspend fun links(url: String): List<StreamLink>
}
