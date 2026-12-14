package com.lagradost.cloudstream3.utils

import com.fasterxml.jackson.module.kotlin.readValue
import com.lagradost.cloudstream3.InternalAPI
import com.lagradost.cloudstream3.json
import com.lagradost.cloudstream3.mapper
import com.lagradost.cloudstream3.mvvm.logError
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.InternalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.serializerOrNull
import kotlin.reflect.KClass

@OptIn(ExperimentalSerializationApi::class, InternalSerializationApi::class)
object AppUtils {
    fun Any.toJson(): String {
        if (this is String) return this
        return toJsonLiteral()
    }

    @InternalAPI
    fun Any.toJsonLiteral(): String {
        val serializer = runCatching {
            this::class.serializerOrNull() ?: json.serializersModule.getContextual(this::class)
        }.getOrNull()
        return if (serializer != null) {
            try {
                @Suppress("UNCHECKED_CAST")
                json.encodeToString(serializer as KSerializer<Any>, this)
            } catch (e: Throwable) {
                logError(e)
                mapper.writeValueAsString(this)
            }
        } else {
            mapper.writeValueAsString(this)
        }
    }

    fun <T : Any> parseJson(value: String, kClass: KClass<T>): T {
        val serializer = runCatching {
            kClass.serializerOrNull() ?: json.serializersModule.getContextual(kClass)
        }.getOrNull()
        if (serializer != null) {
            try {
                return json.decodeFromString(serializer, value)
            } catch (e: Throwable) {
                logError(e)
            }
        }
        return mapper.readValue(value, kClass.java)
    }

    inline fun <reified T : Any> parseJson(value: String): T = parseJson(value, T::class)

    fun <T> parseJson(reader: java.io.Reader, valueType: Class<T>): T {
        return mapper.readValue(reader, valueType)
    }

    inline fun <reified T : Any> tryParseJson(value: String?): T? {
        return try {
            parseJson(value ?: return null)
        } catch (_: Throwable) {
            null
        }
    }
}
