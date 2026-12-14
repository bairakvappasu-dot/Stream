package com.example.provider
import com.lagradost.cloudstream3.CommonActivity
import android.content.Context
import android.content.res.AssetManager
import android.content.res.Resources
import com.lagradost.cloudstream3.APIHolder
import com.lagradost.cloudstream3.AnimeLoadResponse
import com.lagradost.cloudstream3.DubStatus
import com.lagradost.cloudstream3.Episode
import com.lagradost.cloudstream3.LiveStreamLoadResponse
import com.lagradost.cloudstream3.LoadResponse
import com.lagradost.cloudstream3.MainAPI
import com.lagradost.cloudstream3.MainPageRequest
import com.lagradost.cloudstream3.MovieLoadResponse
import com.lagradost.cloudstream3.SearchResponse
import com.lagradost.cloudstream3.TorrentLoadResponse
import com.lagradost.cloudstream3.SubtitleFile
import com.lagradost.cloudstream3.TvSeriesLoadResponse
import com.lagradost.cloudstream3.plugins.BasePlugin
import com.lagradost.cloudstream3.plugins.Plugin
import com.lagradost.cloudstream3.utils.DrmExtractorLink
import com.lagradost.cloudstream3.utils.ExtractorLink
import com.lagradost.cloudstream3.utils.ExtractorLinkType
import com.lagradost.cloudstream3.utils.Qualities
import com.lagradost.cloudstream3.utils.loadExtractor
import dalvik.system.DexClassLoader
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.util.Collections
import java.util.zip.ZipFile

class Cs3PluginEngine(context: Context) {
    private val appContext = context.applicationContext
    private val loadMutex = Mutex()
    private val pluginDir = File(appContext.filesDir, "cs3_plugins").apply { mkdirs() }
    private val optBaseDir = File(appContext.codeCacheDir, "cs3_opt").apply { mkdirs() }

    private data class LoadedHandle(
        val pluginInstance: BasePlugin?,
        val apis: List<MainAPI>,
    )

    private val loadedHandles = mutableMapOf<String, LoadedHandle>()

    fun localFileFor(internalName: String): File {
        val safeName = internalName.replace(Regex("[^A-Za-z0-9._-]"), "_")
        return File(pluginDir, "$safeName.cs3")
    }

    suspend fun downloadAndVerifyPlugin(entry: RepoPluginEntry): File = withContext(Dispatchers.IO) {
        if (!SecurityGuard.isSafeUrl(entry.url, requireHttps = true)) {
            throw IllegalArgumentException("Security Shield blocked unsafe plugin URL.")
        }
        val dest = localFileFor(entry.internalName)
        val tmp = File(pluginDir, "${dest.name}.tmp")
        val bytes = HttpHelper.downloadBytes(entry.url)
        if (tmp.exists()) {
            tmp.setWritable(true)
            tmp.delete()
        }
        tmp.writeBytes(bytes)

        val (valid, msg) = SecurityGuard.inspectCs3Archive(tmp)
        if (!valid) {
            tmp.delete()
            throw IllegalStateException("Security Shield blocked ${entry.name}: $msg")
        }

        if (dest.exists()) {
            dest.setWritable(true)
            dest.delete()
        }
        if (!tmp.renameTo(dest)) {
            tmp.copyTo(dest, overwrite = true)
            tmp.delete()
        }
        // Android 14+ (targetSdk 36) enforces read-only DEX/APK containers for DexClassLoader
        dest.setReadOnly()
        dest
    }

    suspend fun loadInstalledPlugin(state: InstalledPluginState): List<Provider> = loadMutex.withLock {
        val entry = state.plugin
        if (entry.isStremioAddon) {
            return@withLock listOf(loadStremioProvider(entry.internalName, entry.url))
        }

        unloadPluginLocked(entry.internalName)

        val file = state.localPath?.let { File(it) }?.takeIf { it.exists() }
            ?: localFileFor(entry.internalName).takeIf { it.exists() }
            ?: downloadAndVerifyPlugin(entry)

        val (valid, msg) = SecurityGuard.inspectCs3Archive(file)
        if (!valid) {
            throw IllegalStateException(msg)
        }
        // Always ensure read-only before DexClassLoader on Android 14+
        if (file.canWrite()) {
            file.setReadOnly()
        }

        val manifestJson = withContext(Dispatchers.IO) {
            ZipFile(file).use { zip ->
                val manifestEntry = zip.getEntry("manifest.json")
                    ?: throw IllegalStateException("Missing manifest.json in ${entry.name}")
                JSONObject(zip.getInputStream(manifestEntry).bufferedReader().readText())
            }
        }
        val pluginClassName = manifestJson.optString("pluginClassName").trim()
        if (pluginClassName.isBlank()) {
            throw IllegalStateException("Invalid manifest.json in ${entry.name}: missing pluginClassName")
        }
        val requiresResources = manifestJson.optBoolean("requiresResources", false)

        val optDir = File(optBaseDir, entry.internalName.replace(Regex("[^A-Za-z0-9._-]"), "_")).apply {
            mkdirs()
        }
        val classLoader = DexClassLoader(file.absolutePath, optDir.absolutePath, null, appContext.classLoader)
        val clazz = classLoader.loadClass(pluginClassName)
        val instance = clazz.getDeclaredConstructor().newInstance() as? BasePlugin
            ?: throw IllegalStateException("$pluginClassName does not extend CloudStream BasePlugin")

        instance.filename = file.absolutePath
        if (requiresResources && instance is Plugin) {
            val loadedRes = runCatching {
                val assets = AssetManager::class.java.getDeclaredConstructor().newInstance()
                val addAssetPath = AssetManager::class.java.getMethod("addAssetPath", String::class.java)
                addAssetPath.invoke(assets, file.absolutePath)
                @Suppress("DEPRECATION")
                Resources(
                    assets,
                    appContext.resources.displayMetrics,
                    appContext.resources.configuration,
                )
            }.getOrNull()
            instance.resources = loadedRes ?: appContext.resources
        }

        val beforeSnapshot = APIHolder.allProviders.withLock { it.toSet() }
        if (instance is Plugin) {
             instance.load(CommonActivity.activity ?: appContext)
        } else {
            instance.load()
        }
        val afterSnapshot = APIHolder.allProviders.withLock { it.toList() }
        val newApis = afterSnapshot.filter { it !in beforeSnapshot }

        loadedHandles[entry.internalName] = LoadedHandle(instance, newApis)

        if (newApis.isEmpty()) {
            throw IllegalStateException("${entry.name} loaded cleanly but registered 0 providers.")
        }

        return@withLock newApis.mapIndexed { idx, api ->
            val uniqueId = if (newApis.size == 1) entry.internalName else "${entry.internalName}:$idx"
            CloudStreamProviderAdapter(
                id = uniqueId,
                pluginEntry = entry,
                api = api,
            )
        }
    }

    suspend fun unloadPlugin(internalName: String) = loadMutex.withLock {
        unloadPluginLocked(internalName)
    }

    suspend fun deletePluginFiles(internalName: String) {
        unloadPlugin(internalName)
        withContext(Dispatchers.IO) {
            val f = localFileFor(internalName)
            if (f.exists()) {
                f.setWritable(true)
                f.delete()
            }
            val optDir = File(optBaseDir, internalName.replace(Regex("[^A-Za-z0-9._-]"), "_"))
            if (optDir.exists()) optDir.deleteRecursively()
        }
    }

    private fun unloadPluginLocked(internalName: String) {
        val handle = loadedHandles.remove(internalName) ?: return
        runCatching { handle.pluginInstance?.beforeUnload() }
        APIHolder.allProviders.withLock { list ->
            handle.apis.forEach { api ->
                list.remove(api)
                APIHolder.removePluginMapping(api)
            }
        }
    }

    private suspend fun loadStremioProvider(id: String, manifestUrl: String): Provider {
        val raw = HttpHelper.getString(manifestUrl)
        val obj = JSONObject(raw)
        val base = manifestUrl.removeSuffix("/manifest.json").trimEnd('/')
        val firstCat = obj.optJSONArray("catalogs")?.optJSONObject(0)
        return StremioAddonProvider(
            id = id,
            name = obj.optString("name", "Stremio Addon"),
            lang = "multi",
            baseUrl = base,
            catalogType = firstCat?.optString("type", "movie") ?: "movie",
            catalogId = firstCat?.optString("id", "top") ?: "top",
        )
    }
}

class CloudStreamProviderAdapter(
    override val id: String,
    private val pluginEntry: RepoPluginEntry,
    private val api: MainAPI,
) : Provider {
    override val name: String
        get() = api.name.takeIf { it.isNotBlank() && it != "NONE" } ?: pluginEntry.name

    override val lang: String
        get() = api.lang.ifBlank { pluginEntry.language }

    override val baseUrl: String
        get() = api.mainUrl.takeIf { it.isNotBlank() && it != "NONE" } ?: pluginEntry.url

    override suspend fun homeSections(page: Int): List<HomeSection> = withContext(Dispatchers.IO) {
        val pages = api.mainPage.filter { it.data.isNotBlank() || api.hasMainPage }
            .ifEmpty { api.mainPage }
            .take(5)

        if (pages.isEmpty()) return@withContext emptyList()

        var firstFailure: Throwable? = null
        val responses = if (api.sequentialMainPage) {
            val out = mutableListOf<Pair<String, List<MediaItem>>>()
            for (mp in pages) {
                if (api.sequentialMainPageDelay > 0L) delay(api.sequentialMainPageDelay)
                val res = runCatching {
                    val req = MainPageRequest(mp.name, mp.data, mp.horizontalImages)
                    api.getMainPage(page.coerceAtLeast(1), req)
                }.onFailure { if (firstFailure == null) firstFailure = it }.getOrNull()
                res?.items?.forEach { list ->
                    val mapped = list.list.map { toMediaItem(it) }
                    if (mapped.isNotEmpty()) {
                        out.add((list.name.ifBlank { mp.name }.ifBlank { name }) to mapped)
                    }
                }
            }
            out
        } else {
            coroutineScope {
                pages.map { mp ->
                    async {
                        runCatching {
                            val req = MainPageRequest(mp.name, mp.data, mp.horizontalImages)
                            val res = api.getMainPage(page.coerceAtLeast(1), req)
                            res?.items.orEmpty().mapNotNull { list ->
                                val mapped = list.list.map { toMediaItem(it) }
                                if (mapped.isEmpty()) null
                                else (list.name.ifBlank { mp.name }.ifBlank { name }) to mapped
                            }
                        }.onFailure { if (firstFailure == null) firstFailure = it }.getOrDefault(emptyList())
                    }
                }.awaitAll().flatten()
            }
        }

        if (responses.isEmpty() && firstFailure != null) {
            throw firstFailure!!
        }

        responses.map { (sectionTitle, items) ->
            HomeSection(title = sectionTitle, items = items.distinctBy { it.url })
        }
    }

    override suspend fun home(page: Int): List<MediaItem> {
        return homeSections(page).flatMap { it.items }.distinctBy { it.url }
    }

    override suspend fun search(q: String, page: Int): List<MediaItem> = withContext(Dispatchers.IO) {
        val clean = q.trim()
        if (clean.isEmpty()) return@withContext emptyList()
        val raw = runCatching {
            api.search(clean, page.coerceAtLeast(1))?.items
        }.getOrNull() ?: runCatching {
            api.search(clean)
        }.getOrNull().orEmpty()

        val mapped = raw.map { toMediaItem(it) }
        val qNorm = clean.lowercase().replace(Regex("[^a-z0-9]"), "")
        mapped.sortedBy { item ->
            val tNorm = item.title.lowercase().replace(Regex("[^a-z0-9]"), "")
            when {
                tNorm == qNorm -> 0
                tNorm.startsWith(qNorm) -> 1
                tNorm.contains(qNorm) -> 2
                else -> 3
            }
        }
    }

    override suspend fun details(url: String): MediaDetails = withContext(Dispatchers.IO) {
        val loaded: LoadResponse = api.load(url)
            ?: throw IllegalStateException("$name returned empty details for this title.")

        val episodes = mutableListOf<EpisodeItem>()
        var dataUrl: String? = null

        when (loaded) {
            is MovieLoadResponse -> {
                dataUrl = loaded.dataUrl.ifBlank { loaded.url }.takeIf { it.isNotBlank() }
                if (dataUrl != null) {
                    episodes.add(
                        EpisodeItem(
                            id = "${loaded.url}#movie",
                            season = 1,
                            episode = 1,
                            title = "Play Movie · ${loaded.name}",
                            url = dataUrl,
                            posterUrl = loaded.posterUrl,
                        )
                    )
                }
            }
            is LiveStreamLoadResponse -> {
                dataUrl = loaded.dataUrl.ifBlank { loaded.url }.takeIf { it.isNotBlank() }
                if (dataUrl != null) {
                    episodes.add(
                        EpisodeItem(
                            id = "${loaded.url}#live",
                            season = 1,
                            episode = 1,
                            title = "Watch Live · ${loaded.name}",
                            url = dataUrl,
                            posterUrl = loaded.posterUrl,
                        )
                    )
                }
            }
            is TorrentLoadResponse -> {
                dataUrl = loaded.torrent ?: loaded.magnet
            }
            is TvSeriesLoadResponse -> {
                loaded.episodes.forEachIndexed { idx, ep ->
                    episodes.add(toEpisodeItem(ep, idx))
                }
            }
            is AnimeLoadResponse -> {
                val orderedStatuses = listOf(DubStatus.Subbed, DubStatus.Dubbed, DubStatus.None)
                for (status in orderedStatuses) {
                    val list = loaded.episodes[status].orEmpty()
                    val prefix = when (status) {
                        DubStatus.Subbed -> "[Sub] "
                        DubStatus.Dubbed -> "[Dub] "
                        DubStatus.None -> ""
                    }
                    list.forEachIndexed { idx, ep ->
                        val item = toEpisodeItem(ep, idx)
                        episodes.add(
                            item.copy(
                                id = "${status.name}:${item.id}",
                                title = "$prefix${item.title}",
                            )
                        )
                    }
                }
            }
        }

        MediaDetails(
            title = loaded.name.ifBlank { "Untitled" },
            url = loaded.url,
            synopsis = loaded.plot.orEmpty(),
            posterUrl = loaded.posterUrl,
            backdropUrl = loaded.backgroundPosterUrl ?: loaded.posterUrl,
            year = loaded.year,
            rating = loaded.score?.toDouble(10),
            kind = loaded.type.name.lowercase(),
            genres = loaded.tags.orEmpty(),
            cast = loaded.actors.orEmpty().map { it.actor.name }.take(10),
            episodes = episodes,
            dataUrl = dataUrl,
            providerId = id,
            providerName = name,
        )
    }

    override suspend fun links(url: String): List<StreamLink> = withContext(Dispatchers.IO) {
        if (url.isBlank()) return@withContext emptyList()
        val collected = Collections.synchronizedList(mutableListOf<ExtractorLink>())
        val subtitles = Collections.synchronizedList(mutableListOf<SubtitleFile>())

        val loadError = runCatching {
            api.loadLinks(
                data = url,
                isCasting = false,
                subtitleCallback = { sub -> subtitles.add(sub) },
                callback = { link -> collected.add(link) },
            )
        }.exceptionOrNull()

        if (collected.isEmpty() && (url.startsWith("http://", true) || url.startsWith("https://", true))) {
            runCatching {
                loadExtractor(
                    url = url,
                    referer = baseUrl,
                    subtitleCallback = { sub -> subtitles.add(sub) },
                    callback = { link -> collected.add(link) },
                )
            }
        }

        if (collected.isEmpty() && loadError != null) {
            throw loadError
        }

        val mappedSubs = subtitles
            .filter { it.url.startsWith("http", true) }
            .distinctBy { it.url }
            .map { sub ->
                SubtitleItem(
                    lang = sub.lang.ifBlank { "Subtitle" },
                    url = sub.url,
                    headers = sub.headers.orEmpty(),
                )
            }

        collected
            .sortedByDescending { it.quality }
            .distinctBy { it.url }
            .map { link ->
                val qualStr = Qualities.getStringByInt(link.quality).ifBlank { "Auto" }
                val streamType = when {
                    link.type == ExtractorLinkType.M3U8 || link.url.contains(".m3u8", true) -> "hls"
                    link.type == ExtractorLinkType.DASH || link.url.contains(".mpd", true) -> "dash"
                    else -> "mp4"
                }
                val drm = link as? DrmExtractorLink
                StreamLink(
                    name = link.name.ifBlank { link.source }.ifBlank { name },
                    url = link.url,
                    quality = qualStr,
                    type = streamType,
                    headers = link.getAllHeaders(),
                    source = link.source.ifBlank { name },
                    subtitles = mappedSubs,
                    drmKid = drm?.kid,
                    drmKey = drm?.key,
                    drmLicenseUrl = drm?.licenseUrl,
                )
            }
    }

    private fun toMediaItem(sr: SearchResponse): MediaItem {
        val badge = sr.quality?.name ?: sr.type?.name
        return MediaItem(
            id = "$id:${sr.url}",
            title = sr.name,
            url = sr.url,
            posterUrl = sr.posterUrl,
            backdropUrl = sr.posterUrl,
            year = when (sr) {
                is com.lagradost.cloudstream3.MovieSearchResponse -> sr.year
                is com.lagradost.cloudstream3.TvSeriesSearchResponse -> sr.year
                is com.lagradost.cloudstream3.AnimeSearchResponse -> sr.year
                else -> null
            },
            kind = sr.type?.name?.lowercase() ?: "movie",
            rating = sr.score?.toDouble(10),
            badge = badge,
            providerId = id,
            providerName = name,
        )
    }

    private fun toEpisodeItem(ep: Episode, index: Int): EpisodeItem {
        val season = ep.season ?: 1
        val epNum = ep.episode ?: (index + 1)
        val epTitle = ep.name?.takeIf { it.isNotBlank() } ?: "Episode $epNum"
        return EpisodeItem(
            id = "${ep.data}#$season:$epNum:$index",
            season = season,
            episode = epNum,
            title = epTitle,
            url = ep.data,
            synopsis = ep.description.orEmpty(),
            posterUrl = ep.posterUrl,
        )
    }
}
