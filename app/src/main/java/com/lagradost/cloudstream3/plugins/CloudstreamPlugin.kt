package com.lagradost.cloudstream3.plugins

import android.content.Context
import android.content.res.Resources
import com.fasterxml.jackson.annotation.JsonProperty
import com.lagradost.api.Log
import com.lagradost.cloudstream3.APIHolder
import com.lagradost.cloudstream3.MainAPI
import com.lagradost.cloudstream3.utils.ExtractorApi
import com.lagradost.cloudstream3.utils.extractorApis

const val PLUGIN_TAG = "PluginInstance"

@Target(AnnotationTarget.CLASS)
annotation class CloudstreamPlugin

open class VideoClickAction {
    open var name: String = ""
    var sourcePlugin: String? = null
}

abstract class BasePlugin {
    fun registerMainAPI(element: MainAPI) {
        Log.i(PLUGIN_TAG, "Adding ${element.name} (${element.mainUrl}) MainAPI")
        element.sourcePlugin = this.filename
        APIHolder.allProviders.add(element)
        APIHolder.addPluginMapping(element)
    }

    fun registerExtractorAPI(element: ExtractorApi) {
        Log.i(PLUGIN_TAG, "Adding ${element.name} (${element.mainUrl}) ExtractorApi")
        element.sourcePlugin = this.filename
        extractorApis.add(element)
    }

    @Throws(Throwable::class)
    open fun beforeUnload() {}

    @Throws(Throwable::class)
    open fun load() {}

    var filename: String? = null

    class Manifest {
        @JsonProperty("name")
        var name: String? = null

        @JsonProperty("pluginClassName")
        var pluginClassName: String? = null

        @JsonProperty("requiresResources")
        var requiresResources: Boolean = false

        @JsonProperty("version")
        var version: Int? = null
    }
}

abstract class Plugin : BasePlugin() {
    open fun load(context: Context) {
        load()
    }

    override fun load() {}

    fun registerVideoClickAction(element: VideoClickAction) {
        Log.i(PLUGIN_TAG, "Adding ${element.name} VideoClickAction")
        element.sourcePlugin = this.filename
    }

    var resources: Resources? = null
    var openSettings: ((context: Context) -> Unit)? = null
}
