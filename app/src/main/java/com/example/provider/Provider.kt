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
)

data class EpisodeItem(
    val id: String,
    val season: Int,
    val episode: Int,
    val title: String,
    val url: String,
    val synopsis: String = "",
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
)

data class StreamLink(
    val name: String,
    val url: String,
    val quality: String = "720p",
    val type: String = "mp4",
    val headers: Map<String, String> = emptyMap(),
)

interface Provider {
    val apiVersion: Int get() = 1
    val name: String
    val lang: String
    val baseUrl: String
    suspend fun home(page: Int): List<MediaItem>
    suspend fun search(q: String, page: Int): List<MediaItem>
    suspend fun details(url: String): MediaDetails
    suspend fun links(url: String): List<StreamLink>
}
