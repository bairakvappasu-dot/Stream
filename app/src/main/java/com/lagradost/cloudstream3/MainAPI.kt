@file:Suppress("unused", "DEPRECATION")

package com.lagradost.cloudstream3

import android.util.Base64
import com.fasterxml.jackson.annotation.JsonAutoDetect
import com.fasterxml.jackson.annotation.JsonProperty
import com.fasterxml.jackson.databind.DeserializationFeature
import com.fasterxml.jackson.databind.json.JsonMapper
import com.fasterxml.jackson.module.kotlin.kotlinModule
import com.lagradost.api.Log
import com.lagradost.cloudstream3.mvvm.logError
import com.lagradost.cloudstream3.mvvm.safe
import com.lagradost.cloudstream3.syncproviders.SyncIdName
import com.lagradost.cloudstream3.utils.AppUtils.toJson
import com.lagradost.cloudstream3.utils.AppUtils.tryParseJson
import com.lagradost.cloudstream3.utils.Coroutines.atomicListOf
import com.lagradost.cloudstream3.utils.ExtractorLink
import com.lagradost.cloudstream3.utils.SubtitleHelper.fromCodeToLangTagIETF
import com.lagradost.cloudstream3.utils.SubtitleHelper.fromLanguageToTagIETF
import kotlinx.serialization.json.Json
import java.net.URI
import java.net.URLDecoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.absoluteValue
import kotlin.math.roundToInt

val json: Json = Json {
    ignoreUnknownKeys = true
    isLenient = true
    coerceInputValues = true
    encodeDefaults = true
}

val mapper: JsonMapper = JsonMapper.builder()
    .addModule(kotlinModule())
    .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)
    .configure(DeserializationFeature.ACCEPT_SINGLE_VALUE_AS_ARRAY, true)
    .build()

interface IDownloadableMinimum {
    val url: String
    val referer: String
    val headers: Map<String, String>
}

class ErrorLoadingException(message: String? = null) : Exception(message)

object APIHolder {
    private const val TAG = "APIHolder"
    var allProviders = atomicListOf<MainAPI>()

    val unixTime: Long
        get() = System.currentTimeMillis() / 1000L

    fun initAll() {
        allProviders.withLock { list ->
            for (api in list) {
                api.init()
            }
        }
    }

    private val pluginMap: MutableMap<String, MainAPI> = mutableMapOf()

    fun addPluginMapping(plugin: MainAPI) {
        synchronized(pluginMap) {
            pluginMap[plugin.name] = plugin
        }
    }

    fun getApiFromName(apiName: String): MainAPI {
        return getApiFromNameNull(apiName) ?: throw ErrorLoadingException("No provider $apiName")
    }

    fun getApiFromNameNull(apiName: String?): MainAPI? {
        if (apiName == null) return null
        return synchronized(pluginMap) {
            pluginMap[apiName]
        } ?: allProviders.withLock { list -> list.firstOrNull { it.name == apiName } }
    }

    fun getApiFromUrlNull(url: String?): MainAPI? {
        if (url == null) return null
        return allProviders.withLock { list -> list.firstOrNull { url.startsWith(it.mainUrl) } }
    }

    fun removePluginMapping(plugin: MainAPI) {
        synchronized(pluginMap) {
            pluginMap.remove(plugin.name)
        }
    }
}

data class ProvidersInfoJson(
    @JsonProperty("name") val name: String,
    @JsonProperty("url") val url: String,
    @JsonProperty("credentials") val credentials: String? = null,
)

data class SettingsJson(
    @JsonProperty("enableAdult") val enableAdult: Boolean = false,
)

data class MainPageData(
    val name: String,
    val data: String,
    val horizontalImages: Boolean = false,
)

data class MainPageRequest(
    val name: String,
    val data: String,
    val horizontalImages: Boolean = false,
)

fun mainPage(url: String, name: String, horizontalImages: Boolean = false): MainPageData {
    return MainPageData(name = name, data = url, horizontalImages = horizontalImages)
}

fun mainPageOf(vararg elements: MainPageData): List<MainPageData> {
    return elements.toList()
}

fun mainPageOf(vararg elements: Pair<String, String>): List<MainPageData> {
    return elements.map { (url, name) -> MainPageData(name = name, data = url) }
}

fun newHomePageResponse(
    name: String,
    list: List<SearchResponse>,
    hasNext: Boolean? = null,
): HomePageResponse {
    return HomePageResponse(
        listOf(HomePageList(name, list)),
        hasNext = hasNext ?: list.isNotEmpty(),
    )
}

fun newHomePageResponse(
    list: HomePageList,
    hasNext: Boolean? = null,
): HomePageResponse {
    return HomePageResponse(
        listOf(list),
        hasNext = hasNext ?: list.list.isNotEmpty(),
    )
}

fun newHomePageResponse(
    list: List<HomePageList>,
    hasNext: Boolean? = null,
): HomePageResponse {
    return HomePageResponse(
        list,
        hasNext = hasNext ?: list.any { it.list.isNotEmpty() },
    )
}

fun newSearchResponseList(
    items: List<SearchResponse>,
    hasNext: Boolean? = null,
): SearchResponseList {
    return SearchResponseList(items = items, hasNext = hasNext ?: items.isNotEmpty())
}

fun List<SearchResponse>.toNewSearchResponseList(hasNext: Boolean? = null): SearchResponseList {
    return newSearchResponseList(this, hasNext)
}

enum class ProviderType {
    MetaProvider,
    DirectProvider,
}

enum class VPNStatus {
    None,
    MightBeNeeded,
    Torrent,
}

enum class ShowStatus {
    Completed,
    Ongoing,
}

enum class DubStatus(val id: Int) {
    None(-1),
    Dubbed(1),
    Subbed(0),
}

enum class AutoDownloadMode(val value: Int) {
    Disable(0),
    Alpha(1),
    All(2),
}

enum class TvType(val value: Int?) {
    Movie(1),
    AnimeMovie(2),
    TvSeries(3),
    Cartoon(4),
    Anime(5),
    OVA(6),
    Torrent(7),
    Documentary(8),
    AsianDrama(9),
    Live(10),
    NSFW(11),
    Others(12),
    Music(13),
    AudioBook(14),
    CustomMedia(15),
    Audio(16),
    Podcast(17),
    Video(18),
}

fun TvType.isMovieType(): Boolean =
    this == TvType.Movie || this == TvType.AnimeMovie || this == TvType.Torrent || this == TvType.Live

fun TvType.isAudioType(): Boolean =
    this == TvType.Music || this == TvType.AudioBook || this == TvType.Audio || this == TvType.Podcast

fun TvType.isLiveStream(): Boolean = this == TvType.Live

fun TvType.isAnimeOp(): Boolean = this == TvType.Anime || this == TvType.AnimeMovie || this == TvType.OVA

fun TvType?.isEpisodeBased(): Boolean {
    return this == TvType.TvSeries || this == TvType.Anime || this == TvType.Cartoon ||
        this == TvType.AsianDrama || this == TvType.OVA || this == TvType.Documentary
}

@JsonAutoDetect(fieldVisibility = JsonAutoDetect.Visibility.ANY)
class Score private constructor(
    @JsonProperty("data") private val data: Int,
) {
    override fun hashCode(): Int = this.data.hashCode()
    override fun equals(other: Any?): Boolean = other is Score && this.data == other.data

    fun toOld(): Int = toInt(10000)
    fun toByte(maxScore: Int): Byte = toLong(maxScore).toByte()
    fun toInt(maxScore: Int = 10): Int = toLong(maxScore).toInt()
    fun toLong(maxScore: Int = 10): Long = (data.toLong() * maxScore.toLong()) / MAX.toLong()
    fun toFloat(maxScore: Int = 10): Float = (data.toFloat() / MAX.toFloat()) * maxScore.toFloat()
    fun toDouble(maxScore: Int = 10): Double = (data.toDouble() / MAX.toDouble()) * maxScore.toDouble()
    override fun toString(): String = String.format(Locale.US, "%.1f", toDouble(10))

    companion object {
        private const val TAG = "Score"
        const val MAX = 1_000_000_000

        fun fromOld(value: Int?): Score? = from(value, 10000)

        fun from(value: Int?, maxScore: Int): Score? {
            if (value == null || maxScore <= 0 || value < 0 || value > maxScore) return null
            return Score(((MAX.toDouble() / maxScore.toDouble()) * value.toDouble()).roundToInt())
        }

        fun from(value: Double?, maxScore: Int): Score? {
            if (value == null || maxScore <= 0 || value < 0.0 || value > maxScore) return null
            return Score(((MAX.toDouble() / maxScore.toDouble()) * value).roundToInt())
        }

        fun from(value: Float?, maxScore: Int): Score? {
            if (value == null || maxScore <= 0 || value < 0.0f || value > maxScore) return null
            return Score(((MAX.toDouble() / maxScore.toDouble()) * value.toDouble()).roundToInt())
        }

        fun from(value: String?, maxScore: Int): Score? =
            from(value?.trim()?.toDoubleOrNull()?.absoluteValue, maxScore)

        fun from5(value: Int?): Score? = from(value, 5)
        fun from10(value: Int?): Score? = from(value, 10)
        fun from100(value: Int?): Score? = from(value, 100)
        fun from5(value: Double?): Score? = from(value, 5)
        fun from10(value: Double?): Score? = from(value, 10)
        fun from100(value: Double?): Score? = from(value, 100)
        fun from5(value: Float?): Score? = from(value, 5)
        fun from10(value: Float?): Score? = from(value, 10)
        fun from100(value: Float?): Score? = from(value, 100)
        fun from5(value: String?): Score? = from(value, 5)
        fun from10(value: String?): Score? = from(value, 10)
        fun from100(value: String?): Score? = from(value, 100)
    }
}

enum class SearchQuality(val value: Int?) {
    Cam(1),
    CamRip(2),
    HdCam(3),
    Telesync(4),
    WorkPrint(5),
    Telecine(6),
    HQ(7),
    HD(8),
    HDR(9),
    BlueRay(10),
    DVD(11),
    SD(12),
    FourK(13),
    UHD(14),
    SDR(15),
    WebRip(16),
}

fun getQualityFromString(string: String?): SearchQuality? {
    val clean = string?.lowercase()?.replace(" ", "")?.trim() ?: return null
    return when {
        clean.contains("4k") -> SearchQuality.FourK
        clean.contains("uhd") -> SearchQuality.UHD
        clean.contains("bluray") || clean.contains("blueray") -> SearchQuality.BlueRay
        clean.contains("hdr") -> SearchQuality.HDR
        clean.contains("hdcam") -> SearchQuality.HdCam
        clean.contains("camrip") -> SearchQuality.CamRip
        clean.contains("cam") -> SearchQuality.Cam
        clean.contains("webrip") || clean.contains("webdl") || clean.contains("web-dl") -> SearchQuality.WebRip
        clean.contains("dvd") -> SearchQuality.DVD
        clean.contains("sd") -> SearchQuality.SD
        clean.contains("hq") -> SearchQuality.HQ
        clean.contains("hd") || clean.contains("1080") || clean.contains("720") -> SearchQuality.HD
        else -> null
    }
}

data class SubtitleFile(
    val lang: String,
    val url: String,
    var headers: Map<String, String>? = null,
) {
    constructor(lang: String, url: String) : this(lang = lang, url = url, headers = null)

    val langTag: String?
        get() = fromCodeToLangTagIETF(lang) ?: fromLanguageToTagIETF(lang, true)

    fun copy(lang: String = this.lang, url: String = this.url): SubtitleFile =
        SubtitleFile(lang = lang, url = url, headers = this.headers)
}

suspend fun newSubtitleFile(
    lang: String,
    url: String,
    initializer: suspend SubtitleFile.() -> Unit = {},
): SubtitleFile {
    val builder = SubtitleFile(lang, url)
    builder.initializer()
    return builder
}

data class AudioFile(
    @JsonProperty("url") var url: String,
    @JsonProperty("headers") var headers: Map<String, String>? = null,
)

suspend fun newAudioFile(
    url: String,
    initializer: suspend AudioFile.() -> Unit = {},
): AudioFile {
    val builder = AudioFile(url)
    builder.initializer()
    return builder
}

data class HomePageResponse(
    val items: List<HomePageList>,
    val hasNext: Boolean = false,
)

data class HomePageList(
    val name: String,
    var list: List<SearchResponse>,
    val isHorizontalImages: Boolean = false,
)

data class SearchResponseList(
    val items: List<SearchResponse>,
    val hasNext: Boolean = false,
)

enum class ActorRole {
    Main,
    Supporting,
    Background,
}

data class Actor(
    val name: String,
    val image: String? = null,
)

data class ActorData(
    val actor: Actor,
    val role: ActorRole? = null,
    val roleString: String? = null,
    val voiceActor: Actor? = null,
)

interface SearchResponse {
    val name: String
    val url: String
    val apiName: String
    var type: TvType?
    var posterUrl: String?
    var posterHeaders: Map<String, String>?
    var id: Int?
    var quality: SearchQuality?
    var score: Score?
}

data class AnimeSearchResponse(
    override val name: String,
    override val url: String,
    override val apiName: String,
    override var type: TvType? = null,
    override var posterUrl: String? = null,
    var year: Int? = null,
    var dubStatus: MutableSet<DubStatus>? = null,
    var otherName: String? = null,
    var episodes: MutableMap<DubStatus, Int> = mutableMapOf(),
    override var id: Int? = null,
    override var quality: SearchQuality? = null,
    override var posterHeaders: Map<String, String>? = null,
    override var score: Score? = null,
) : SearchResponse

data class TorrentSearchResponse(
    override val name: String,
    override val url: String,
    override val apiName: String,
    override var type: TvType? = null,
    override var posterUrl: String? = null,
    override var id: Int? = null,
    override var quality: SearchQuality? = null,
    override var posterHeaders: Map<String, String>? = null,
    override var score: Score? = null,
) : SearchResponse

data class MovieSearchResponse(
    override val name: String,
    override val url: String,
    override val apiName: String,
    override var type: TvType? = null,
    override var posterUrl: String? = null,
    var year: Int? = null,
    override var id: Int? = null,
    override var quality: SearchQuality? = null,
    override var posterHeaders: Map<String, String>? = null,
    override var score: Score? = null,
) : SearchResponse

data class LiveSearchResponse(
    override val name: String,
    override val url: String,
    override val apiName: String,
    override var type: TvType? = null,
    override var posterUrl: String? = null,
    override var id: Int? = null,
    override var quality: SearchQuality? = null,
    override var posterHeaders: Map<String, String>? = null,
    var lang: String? = null,
    override var score: Score? = null,
) : SearchResponse

data class TvSeriesSearchResponse(
    override val name: String,
    override val url: String,
    override val apiName: String,
    override var type: TvType? = null,
    override var posterUrl: String? = null,
    var year: Int? = null,
    var episodes: Int? = null,
    override var id: Int? = null,
    override var quality: SearchQuality? = null,
    override var posterHeaders: Map<String, String>? = null,
    override var score: Score? = null,
) : SearchResponse

fun AnimeSearchResponse.addDubStatus(status: DubStatus, episodes: Int? = null) {
    this.dubStatus = dubStatus?.also { it.add(status) } ?: mutableSetOf(status)
    if (this.type?.isMovieType() != true && episodes != null && episodes > 0) {
        this.episodes[status] = episodes
    }
}

fun AnimeSearchResponse.addDubStatus(isDub: Boolean, episodes: Int? = null) {
    addDubStatus(if (isDub) DubStatus.Dubbed else DubStatus.Subbed, episodes)
}

fun AnimeSearchResponse.addDub(episodes: Int?) {
    if (episodes != null && episodes > 0) addDubStatus(DubStatus.Dubbed, episodes)
}

fun AnimeSearchResponse.addSub(episodes: Int?) {
    if (episodes != null && episodes > 0) addDubStatus(DubStatus.Subbed, episodes)
}

fun AnimeSearchResponse.addDubStatus(
    dubExist: Boolean,
    subExist: Boolean,
    dubEpisodes: Int? = null,
    subEpisodes: Int? = null,
) {
    if (dubExist) addDubStatus(DubStatus.Dubbed, dubEpisodes)
    if (subExist) addDubStatus(DubStatus.Subbed, subEpisodes)
}

fun AnimeSearchResponse.addDubStatus(status: String, episodes: Int? = null) {
    val dub = status.contains("dub", ignoreCase = true)
    val sub = status.contains("sub", ignoreCase = true)
    if (dub || sub) addDubStatus(dub, sub, episodes, episodes)
}

fun SearchResponse.addQuality(quality: String) {
    this.quality = getQualityFromString(quality)
}

fun SearchResponse.addPoster(url: String?, headers: Map<String, String>? = null) {
    this.posterUrl = url
    this.posterHeaders = headers
}

fun LoadResponse.addPoster(url: String?, headers: Map<String, String>? = null) {
    this.posterUrl = url
    this.posterHeaders = headers
}

data class TrailerData(
    val extractorUrl: String,
    val referer: String?,
    val raw: Boolean,
    val headers: Map<String, String> = mapOf(),
)

data class NextAiring(
    val episode: Int,
    val unixTime: Long,
    val season: Int? = null,
)

data class SeasonData(
    val season: Int,
    val name: String? = null,
    val displaySeason: Int? = null,
)

enum class SimklSyncServices(val originalName: String) {
    Simkl("simkl"),
    Imdb("imdb"),
    Tmdb("tmdb"),
    AniList("anilist"),
    Mal("mal"),
}

interface LoadResponse {
    var name: String
    var url: String
    var apiName: String
    var type: TvType
    var posterUrl: String?
    var year: Int?
    var plot: String?
    var score: Score?
    var tags: List<String>?
    var duration: Int?
    var trailers: MutableList<TrailerData>
    var recommendations: List<SearchResponse>?
    var actors: List<ActorData>?
    var comingSoon: Boolean
    var syncData: MutableMap<String, String>
    var posterHeaders: Map<String, String>?
    var backgroundPosterUrl: String?
    var logoUrl: String?
    var contentRating: String?
    var uniqueUrl: String

    var rating: Int?
        set(value) {
            this.score = Score.fromOld(value)
        }
        get() = score?.toOld()

    companion object {
        var malIdPrefix = "mal"
        var kitsuIdPrefix = "kitsu"
        var aniListIdPrefix = "anilist"
        var simklIdPrefix = "simkl"
        var isTrailersEnabled = true

        fun addIdToString(idString: String?, database: SimklSyncServices, id: String?): String? {
            if (id == null) return idString
            return (readIdFromString(idString) + mapOf(database to id)).toJson()
        }

        fun readIdFromString(idString: String?): Map<SimklSyncServices, String> {
            return tryParseJson<Map<SimklSyncServices, String>>(idString) ?: emptyMap()
        }

        fun LoadResponse.isMovie(): Boolean = this.type.isMovieType() || this is MovieLoadResponse

        @JvmName("addActorNames")
        fun LoadResponse.addActors(actors: List<String>?) {
            this.actors = actors?.map { ActorData(Actor(it)) }
        }

        @JvmName("addActors")
        fun LoadResponse.addActors(actors: List<Pair<Actor, String?>>?) {
            this.actors = actors?.map { (actor, role) -> ActorData(actor, roleString = role) }
        }

        @JvmName("addActorsRole")
        fun LoadResponse.addActors(actors: List<Pair<Actor, ActorRole?>>?) {
            this.actors = actors?.map { (actor, role) -> ActorData(actor, role = role) }
        }

        @JvmName("addActorsOnly")
        fun LoadResponse.addActors(actors: List<Actor>?) {
            this.actors = actors?.map { actor -> ActorData(actor) }
        }

        private fun LoadResponse.addSimklId(database: SimklSyncServices, id: String?) {
            safe {
                this.syncData[simklIdPrefix] =
                    addIdToString(this.syncData[simklIdPrefix], database, id) ?: return@safe
            }
        }

        fun LoadResponse.getMalId(): String? = this.syncData[malIdPrefix]
        fun LoadResponse.getKitsuId(): String? = this.syncData[kitsuIdPrefix]
        fun LoadResponse.getAniListId(): String? = this.syncData[aniListIdPrefix]
        fun LoadResponse.getImdbId(): String? = safe { readIdFromString(this.syncData[simklIdPrefix])[SimklSyncServices.Imdb] }
        fun LoadResponse.getTMDbId(): String? = safe { readIdFromString(this.syncData[simklIdPrefix])[SimklSyncServices.Tmdb] }

        fun LoadResponse.addMalId(id: Int?) {
            this.syncData[malIdPrefix] = (id ?: return).toString()
            this.addSimklId(SimklSyncServices.Mal, id.toString())
        }

        fun LoadResponse.addKitsuId(id: Int?) {
            this.syncData[kitsuIdPrefix] = (id ?: return).toString()
        }

        fun LoadResponse.addAniListId(id: Int?) {
            this.syncData[aniListIdPrefix] = (id ?: return).toString()
            this.addSimklId(SimklSyncServices.AniList, id.toString())
        }

        fun LoadResponse.addSimklId(id: Int?) {
            this.addSimklId(SimklSyncServices.Simkl, (id ?: return).toString())
        }

        fun LoadResponse.addImdbId(id: String?) {
            if (!id.isNullOrBlank()) this.addSimklId(SimklSyncServices.Imdb, id)
        }

        fun LoadResponse.addTMDbId(id: String?) {
            if (!id.isNullOrBlank()) this.addSimklId(SimklSyncServices.Tmdb, id)
        }

        fun LoadResponse.addImdbUrl(url: String?) {
            addImdbId(imdbUrlToIdNullable(url))
        }

        suspend fun LoadResponse.addTrailer(
            trailerUrl: String?,
            referer: String? = null,
            addRaw: Boolean = false,
        ) {
            if (!isTrailersEnabled || trailerUrl.isNullOrBlank()) return
            this.trailers.add(TrailerData(trailerUrl, referer, addRaw))
        }

        suspend fun LoadResponse.addTrailer(
            trailerUrl: String?,
            referer: String? = null,
            addRaw: Boolean = false,
            headers: Map<String, String> = mapOf(),
        ) {
            if (!isTrailersEnabled || trailerUrl.isNullOrBlank()) return
            this.trailers.add(TrailerData(trailerUrl, referer, addRaw, headers))
        }

        suspend fun LoadResponse.addTrailer(
            trailerUrls: List<String>?,
            referer: String? = null,
            addRaw: Boolean = false,
        ) {
            if (!isTrailersEnabled || trailerUrls == null) return
            for (t in trailerUrls) {
                if (t.isNotBlank()) this.trailers.add(TrailerData(t, referer, addRaw))
            }
        }
    }
}

fun LoadResponse?.isEpisodeBased(): Boolean {
    return this is EpisodeResponse || this?.type.isEpisodeBased()
}

fun LoadResponse?.isAnimeBased(): Boolean {
    return this is AnimeLoadResponse || this?.type?.isAnimeOp() == true
}

interface EpisodeResponse {
    var seasonNames: List<SeasonData>?
    var nextAiring: NextAiring?
    fun getLatestEpisodes(): Map<DubStatus, Int?>
    fun getTotalEpisodeIndex(episode: Int, season: Int): Int
}

fun EpisodeResponse.addSeasonNames(names: List<String>) {
    this.seasonNames = names.mapIndexed { idx, name -> SeasonData(idx + 1, name) }
}

@JvmName("addSeasonDataNames")
fun EpisodeResponse.addSeasonNames(names: List<SeasonData>) {
    this.seasonNames = names
}

data class Episode(
    var data: String,
    var name: String? = null,
    var season: Int? = null,
    var episode: Int? = null,
    var posterUrl: String? = null,
    var score: Score? = null,
    var description: String? = null,
    var date: Long? = null,
    var runTime: Int? = null,
) {
    var rating: Int?
        set(value) {
            this.score = Score.from(value, 100)
        }
        get() = score?.toInt(100)
}

fun Episode.addDate(date: String?, format: String = "yyyy-MM-dd") {
    if (date.isNullOrBlank()) return
    this.date = runCatching {
        SimpleDateFormat(format, Locale.US).parse(date.trim())?.time
    }.getOrNull()
}

fun Episode.addDate(date: Date?) {
    this.date = date?.time
}

data class MovieLoadResponse(
    override var name: String,
    override var url: String,
    override var apiName: String,
    override var type: TvType = TvType.Movie,
    var dataUrl: String,
    override var posterUrl: String? = null,
    override var year: Int? = null,
    override var plot: String? = null,
    override var score: Score? = null,
    override var tags: List<String>? = null,
    override var duration: Int? = null,
    override var trailers: MutableList<TrailerData> = mutableListOf(),
    override var recommendations: List<SearchResponse>? = null,
    override var actors: List<ActorData>? = null,
    override var comingSoon: Boolean = false,
    override var syncData: MutableMap<String, String> = mutableMapOf(),
    override var posterHeaders: Map<String, String>? = null,
    override var backgroundPosterUrl: String? = null,
    override var logoUrl: String? = null,
    override var contentRating: String? = null,
    override var uniqueUrl: String = url,
) : LoadResponse

data class TvSeriesLoadResponse(
    override var name: String,
    override var url: String,
    override var apiName: String,
    override var type: TvType,
    var episodes: List<Episode>,
    override var posterUrl: String? = null,
    override var year: Int? = null,
    override var plot: String? = null,
    var showStatus: ShowStatus? = null,
    override var score: Score? = null,
    override var tags: List<String>? = null,
    override var duration: Int? = null,
    override var trailers: MutableList<TrailerData> = mutableListOf(),
    override var recommendations: List<SearchResponse>? = null,
    override var actors: List<ActorData>? = null,
    override var comingSoon: Boolean = false,
    override var syncData: MutableMap<String, String> = mutableMapOf(),
    override var posterHeaders: Map<String, String>? = null,
    override var nextAiring: NextAiring? = null,
    override var seasonNames: List<SeasonData>? = null,
    override var backgroundPosterUrl: String? = null,
    override var logoUrl: String? = null,
    override var contentRating: String? = null,
    override var uniqueUrl: String = url,
) : LoadResponse, EpisodeResponse {
    override fun getLatestEpisodes(): Map<DubStatus, Int?> {
        val maxSeason = episodes.maxOfOrNull { it.season ?: Int.MIN_VALUE }.takeUnless { it == Int.MIN_VALUE }
        val max = episodes.filter { it.season == maxSeason }.maxOfOrNull { it.episode ?: Int.MIN_VALUE }
            .takeUnless { it == Int.MIN_VALUE }
        return mapOf(DubStatus.None to max)
    }

    override fun getTotalEpisodeIndex(episode: Int, season: Int): Int {
        val displayMap = this.seasonNames?.associate { it.season to it.displaySeason } ?: emptyMap()
        return episodes.count { episodeData ->
            val episodeSeason = displayMap[episodeData.season] ?: episodeData.season ?: Int.MIN_VALUE
            episodeSeason in 1 until season
        } + episode
    }
}

data class AnimeLoadResponse(
    var engName: String? = null,
    var japName: String? = null,
    override var name: String,
    override var url: String,
    override var apiName: String,
    override var type: TvType,
    override var posterUrl: String? = null,
    override var year: Int? = null,
    var episodes: MutableMap<DubStatus, List<Episode>> = mutableMapOf(),
    var showStatus: ShowStatus? = null,
    override var plot: String? = null,
    override var tags: List<String>? = null,
    var synonyms: List<String>? = null,
    override var score: Score? = null,
    override var duration: Int? = null,
    override var trailers: MutableList<TrailerData> = mutableListOf(),
    override var recommendations: List<SearchResponse>? = null,
    override var actors: List<ActorData>? = null,
    override var comingSoon: Boolean = false,
    override var syncData: MutableMap<String, String> = mutableMapOf(),
    override var posterHeaders: Map<String, String>? = null,
    override var nextAiring: NextAiring? = null,
    override var seasonNames: List<SeasonData>? = null,
    override var backgroundPosterUrl: String? = null,
    override var logoUrl: String? = null,
    override var contentRating: String? = null,
    override var uniqueUrl: String = url,
) : LoadResponse, EpisodeResponse {
    override fun getLatestEpisodes(): Map<DubStatus, Int?> {
        return episodes.mapValues { (_, list) ->
            val maxSeason = list.maxOfOrNull { it.season ?: Int.MIN_VALUE }.takeUnless { it == Int.MIN_VALUE }
            list.filter { it.season == maxSeason }.maxOfOrNull { it.episode ?: Int.MIN_VALUE }
                .takeUnless { it == Int.MIN_VALUE }
        }
    }

    override fun getTotalEpisodeIndex(episode: Int, season: Int): Int {
        val displayMap = this.seasonNames?.associate { it.season to it.displaySeason } ?: emptyMap()
        return (this.episodes.maxOfOrNull { (_, list) ->
            list.count { episodeData ->
                val episodeSeason = displayMap[episodeData.season] ?: episodeData.season ?: Int.MIN_VALUE
                episodeSeason in 1 until season
            }
        } ?: 0) + episode
    }
}

fun AnimeLoadResponse.addEpisodes(status: DubStatus, episodes: List<Episode>?) {
    if (episodes.isNullOrEmpty()) return
    this.episodes[status] = (this.episodes[status] ?: emptyList()) + episodes
}

data class LiveStreamLoadResponse(
    override var name: String,
    override var url: String,
    override var apiName: String,
    var dataUrl: String,
    override var posterUrl: String? = null,
    override var year: Int? = null,
    override var plot: String? = null,
    override var type: TvType = TvType.Live,
    override var score: Score? = null,
    override var tags: List<String>? = null,
    override var duration: Int? = null,
    override var trailers: MutableList<TrailerData> = mutableListOf(),
    override var recommendations: List<SearchResponse>? = null,
    override var actors: List<ActorData>? = null,
    override var comingSoon: Boolean = false,
    override var syncData: MutableMap<String, String> = mutableMapOf(),
    override var posterHeaders: Map<String, String>? = null,
    override var backgroundPosterUrl: String? = null,
    override var logoUrl: String? = null,
    override var contentRating: String? = null,
    override var uniqueUrl: String = url,
) : LoadResponse

data class TorrentLoadResponse(
    override var name: String,
    override var url: String,
    override var apiName: String,
    var magnet: String? = null,
    var torrent: String? = null,
    override var plot: String? = null,
    override var type: TvType = TvType.Torrent,
    override var posterUrl: String? = null,
    override var year: Int? = null,
    override var score: Score? = null,
    override var tags: List<String>? = null,
    override var duration: Int? = null,
    override var trailers: MutableList<TrailerData> = mutableListOf(),
    override var recommendations: List<SearchResponse>? = null,
    override var actors: List<ActorData>? = null,
    override var comingSoon: Boolean = false,
    override var syncData: MutableMap<String, String> = mutableMapOf(),
    override var posterHeaders: Map<String, String>? = null,
    override var backgroundPosterUrl: String? = null,
    override var logoUrl: String? = null,
    override var contentRating: String? = null,
    override var uniqueUrl: String = url,
) : LoadResponse

abstract class MainAPI {
    companion object {
        var overrideData: HashMap<String, ProvidersInfoJson>? = null
        var settingsForProvider: SettingsJson = SettingsJson()
    }

    fun init() {
        overrideData?.get(this::class.simpleName)?.let { data ->
            overrideWithNewData(data)
        }
    }

    fun overrideWithNewData(data: ProvidersInfoJson) {
        if (!canBeOverridden) return
        this.name = data.name
        if (data.url.isNotBlank() && data.url != "NONE") this.mainUrl = data.url
        this.storedCredentials = data.credentials
    }

    open var name = "NONE"
    open var mainUrl = "NONE"
    open var storedCredentials: String? = null
    open var canBeOverridden: Boolean = true
    open var sequentialMainPage: Boolean = false
    open var sequentialMainPageDelay: Long = 0L
    open var sequentialMainPageScrollDelay: Long = 0L
    var lastHomepageRequest: Long = 0L
    open var lang = "en"
    open val instantLinkLoading = false
    open val hasChromecastSupport = true
    open val hasDownloadSupport = true
    open val usesWebView = false
    var sourcePlugin: String? = null
    open val hasMainPage = false
    open val hasQuickSearch = false
    open val loadLinksTimeoutMs: Long? = null
    open val getMainPageTimeoutMs: Long? = null
    open val searchTimeoutMs: Long? = null
    open val quickSearchTimeoutMs: Long? = null
    open val loadTimeoutMs: Long? = null
    open val supportedSyncNames = setOf<SyncIdName>()
    open val supportedTypes = setOf(
        TvType.Movie,
        TvType.TvSeries,
        TvType.Cartoon,
        TvType.Anime,
        TvType.OVA,
    )
    open val vpnStatus = VPNStatus.None
    open val providerType = ProviderType.DirectProvider
    open val mainPage = listOf(MainPageData("", "", false))

    open suspend fun getMainPage(page: Int, request: MainPageRequest): HomePageResponse? {
        throw NotImplementedError()
    }

    open suspend fun search(query: String, page: Int): SearchResponseList? {
        val searchResults = search(query) ?: return null
        return newSearchResponseList(searchResults, false)
    }

    open suspend fun search(query: String): List<SearchResponse>? {
        throw NotImplementedError()
    }

    open suspend fun quickSearch(query: String): List<SearchResponse>? {
        throw NotImplementedError()
    }

    open suspend fun load(url: String): LoadResponse? {
        throw NotImplementedError()
    }

    open suspend fun extractorVerifierJob(extractorData: String?) {
        throw NotImplementedError()
    }

    open suspend fun loadLinks(
        data: String,
        isCasting: Boolean,
        subtitleCallback: (SubtitleFile) -> Unit,
        callback: (ExtractorLink) -> Unit,
    ): Boolean {
        throw NotImplementedError()
    }

    open suspend fun getLoadUrl(id: SyncIdName, idValue: String): String? = null
}

fun MainAPI.newTorrentSearchResponse(
    name: String,
    url: String,
    type: TvType = TvType.Torrent,
    fix: Boolean = true,
    initializer: TorrentSearchResponse.() -> Unit = {},
): TorrentSearchResponse {
    val builder = TorrentSearchResponse(
        name = name,
        url = if (fix) fixUrl(url) else url,
        apiName = this.name,
        type = type,
        posterUrl = null,
    )
    builder.initializer()
    return builder
}

fun MainAPI.newMovieSearchResponse(
    name: String,
    url: String,
    type: TvType = TvType.Movie,
    fix: Boolean = true,
    initializer: MovieSearchResponse.() -> Unit = {},
): MovieSearchResponse {
    val builder = MovieSearchResponse(name, if (fix) fixUrl(url) else url, this.name, type)
    builder.initializer()
    return builder
}

fun MainAPI.newLiveSearchResponse(
    name: String,
    url: String,
    type: TvType = TvType.Live,
    fix: Boolean = true,
    initializer: LiveSearchResponse.() -> Unit = {},
): LiveSearchResponse {
    val builder = LiveSearchResponse(name, if (fix) fixUrl(url) else url, this.name, type)
    builder.initializer()
    return builder
}

fun MainAPI.newTvSeriesSearchResponse(
    name: String,
    url: String,
    type: TvType = TvType.TvSeries,
    fix: Boolean = true,
    initializer: TvSeriesSearchResponse.() -> Unit = {},
): TvSeriesSearchResponse {
    val builder = TvSeriesSearchResponse(name, if (fix) fixUrl(url) else url, this.name, type)
    builder.initializer()
    return builder
}

fun MainAPI.newAnimeSearchResponse(
    name: String,
    url: String,
    type: TvType = TvType.Anime,
    fix: Boolean = true,
    initializer: AnimeSearchResponse.() -> Unit = {},
): AnimeSearchResponse {
    val builder = AnimeSearchResponse(name, if (fix) fixUrl(url) else url, this.name, type)
    builder.initializer()
    return builder
}

suspend fun MainAPI.newMovieLoadResponse(
    name: String,
    url: String,
    type: TvType,
    dataUrl: String,
    initializer: suspend MovieLoadResponse.() -> Unit = {},
): MovieLoadResponse {
    val builder = MovieLoadResponse(
        name = name,
        url = url,
        apiName = this.name,
        type = type,
        dataUrl = dataUrl,
        comingSoon = dataUrl.isBlank(),
    )
    builder.initializer()
    return builder
}

suspend fun <T> MainAPI.newMovieLoadResponse(
    name: String,
    url: String,
    type: TvType,
    data: T?,
    initializer: suspend MovieLoadResponse.() -> Unit = {},
): MovieLoadResponse {
    if (data is String) {
        return newMovieLoadResponse(name, url, type, dataUrl = data, initializer = initializer)
    }
    val dataUrl = data?.toJson() ?: ""
    val builder = MovieLoadResponse(
        name = name,
        url = url,
        apiName = this.name,
        type = type,
        dataUrl = dataUrl,
        comingSoon = dataUrl.isBlank(),
    )
    builder.initializer()
    return builder
}

suspend fun MainAPI.newTvSeriesLoadResponse(
    name: String,
    url: String,
    type: TvType,
    episodes: List<Episode>,
    initializer: suspend TvSeriesLoadResponse.() -> Unit = {},
): TvSeriesLoadResponse {
    val builder = TvSeriesLoadResponse(
        name = name,
        url = url,
        apiName = this.name,
        type = type,
        episodes = episodes,
        comingSoon = episodes.isEmpty(),
    )
    builder.initializer()
    return builder
}

suspend fun MainAPI.newAnimeLoadResponse(
    name: String,
    url: String,
    type: TvType,
    comingSoonIfNone: Boolean = true,
    initializer: suspend AnimeLoadResponse.() -> Unit = {},
): AnimeLoadResponse {
    val builder = AnimeLoadResponse(name = name, url = url, apiName = this.name, type = type)
    builder.initializer()
    if (comingSoonIfNone) {
        builder.comingSoon = builder.episodes.values.all { it.isEmpty() }
    }
    return builder
}

suspend fun MainAPI.newLiveStreamLoadResponse(
    name: String,
    url: String,
    dataUrl: String,
    initializer: suspend LiveStreamLoadResponse.() -> Unit = {},
): LiveStreamLoadResponse {
    val builder = LiveStreamLoadResponse(
        name = name,
        url = url,
        apiName = this.name,
        dataUrl = dataUrl,
        comingSoon = dataUrl.isBlank(),
    )
    builder.initializer()
    return builder
}

suspend fun MainAPI.newTorrentLoadResponse(
    name: String,
    url: String,
    magnet: String? = null,
    torrent: String? = null,
    initializer: suspend TorrentLoadResponse.() -> Unit = {},
): TorrentLoadResponse {
    val builder = TorrentLoadResponse(
        name = name,
        url = url,
        apiName = this.name,
        magnet = magnet,
        torrent = torrent,
        comingSoon = magnet.isNullOrBlank() && torrent.isNullOrBlank(),
    )
    builder.initializer()
    return builder
}

fun MainAPI.newEpisode(
    url: String,
    initializer: Episode.() -> Unit = {},
    fix: Boolean = true,
): Episode {
    val builder = Episode(data = if (fix) fixUrl(url) else url)
    builder.initializer()
    return builder
}

fun <T> MainAPI.newEpisode(
    data: T,
    initializer: Episode.() -> Unit = {},
): Episode {
    if (data is String) return newEpisode(url = data, initializer = initializer)
    val builder = Episode(
        data = data?.toJson() ?: throw ErrorLoadingException("invalid newEpisode"),
    )
    builder.initializer()
    return builder
}

fun MainAPI.fixUrlNull(url: String?): String? {
    if (url.isNullOrEmpty()) return null
    return fixUrl(url)
}

fun MainAPI.fixUrl(url: String): String {
    if (url.startsWith("http") || url.startsWith("{\"")) return url
    if (url.isEmpty()) return ""
    if (url.startsWith("//")) return "https:$url"
    if (url.startsWith("/")) return mainUrl.trimEnd('/') + url
    return mainUrl.trimEnd('/') + "/" + url
}

fun MainAPI.updateUrl(url: String): String {
    return runCatching {
        val u = URI(url)
        val m = URI(mainUrl)
        URI(m.scheme, u.userInfo, m.host, m.port, u.path, u.query, u.fragment).toString()
    }.getOrDefault(url)
}

fun base64Decode(string: String): String {
    return String(base64DecodeArray(string), Charsets.UTF_8)
}

fun base64DecodeArray(string: String): ByteArray {
    return Base64.decode(string.trim(), Base64.DEFAULT or Base64.URL_SAFE)
}

fun base64Encode(array: ByteArray): String {
    return Base64.encodeToString(array, Base64.NO_WRAP)
}

fun sortUrls(urls: Set<ExtractorLink>): List<ExtractorLink> {
    return urls.sortedByDescending { it.quality }
}

fun splitUrlParameters(url: String): Map<String, String> {
    val query = runCatching { URI(url).rawQuery }.getOrNull() ?: url.substringAfter("?", "")
    if (query.isBlank()) return emptyMap()
    return query.split("&").mapNotNull { pair ->
        val idx = pair.indexOf('=')
        if (idx <= 0) null
        else {
            val k = runCatching { URLDecoder.decode(pair.substring(0, idx), "UTF-8") }.getOrDefault(pair.substring(0, idx))
            val v = runCatching { URLDecoder.decode(pair.substring(idx + 1), "UTF-8") }.getOrDefault(pair.substring(idx + 1))
            k to v
        }
    }.toMap()
}

fun capitalizeString(str: String): String =
    str.split(" ").joinToString(" ") { w -> w.replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.US) else it.toString() } }

fun capitalizeStringNullable(str: String?): String? = str?.let { capitalizeString(it) }

fun fixTitle(str: String): String =
    str.split(" ").joinToString(" ") { word ->
        word.replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.US) else it.toString() }
    }

fun imdbUrlToId(url: String): String? = Regex("/title/(tt\\d+)").find(url)?.groupValues?.getOrNull(1)

fun imdbUrlToIdNullable(url: String?): String? = url?.let { imdbUrlToId(it) }

fun getDurationFromString(input: String?): Int? {
    val s = input?.trim()?.lowercase() ?: return null
    val h = Regex("(\\d+)\\s*h").find(s)?.groupValues?.getOrNull(1)?.toIntOrNull() ?: 0
    val m = Regex("(\\d+)\\s*m").find(s)?.groupValues?.getOrNull(1)?.toIntOrNull() ?: 0
    if (h > 0 || m > 0) return h * 60 + m
    return Regex("(\\d+)").find(s)?.groupValues?.getOrNull(1)?.toIntOrNull()
}

fun fetchUrls(text: String?): List<String> {
    if (text.isNullOrEmpty()) return emptyList()
    val linkRegex = Regex("""https?://(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&/=]*)""")
    return linkRegex.findAll(text).map { it.value }.toList()
}

fun String?.toRatingInt(): Int? {
    val d = this?.trim()?.toDoubleOrNull() ?: return null
    return (d * 1000).roundToInt()
}
