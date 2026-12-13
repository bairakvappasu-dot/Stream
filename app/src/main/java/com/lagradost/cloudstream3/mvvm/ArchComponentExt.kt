package com.lagradost.cloudstream3.mvvm

import com.lagradost.api.Log
import com.lagradost.cloudstream3.ErrorLoadingException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlin.coroutines.CoroutineContext
import kotlin.coroutines.EmptyCoroutineContext

object AppDebug {
    var isDebug: Boolean = false
}

const val DEBUG_EXCEPTION = "THIS IS A DEBUG EXCEPTION!"
const val DEBUG_PRINT = "DEBUG PRINT"

class DebugException(message: String) : Exception("$DEBUG_EXCEPTION\n$message")

inline fun debugException(message: () -> String) {
    if (AppDebug.isDebug) throw DebugException(message())
}

inline fun debugPrint(tag: String = DEBUG_PRINT, message: () -> String) {
    if (AppDebug.isDebug) Log.d(tag, message())
}

inline fun debugWarning(message: () -> String) {
    if (AppDebug.isDebug) logError(DebugException(message()))
}

inline fun debugAssert(assert: () -> Boolean, message: () -> String) {
    if (AppDebug.isDebug && assert()) throw DebugException(message())
}

inline fun debugWarning(assert: () -> Boolean, message: () -> String) {
    if (AppDebug.isDebug && assert()) logError(DebugException(message()))
}

sealed class Resource<out T> {
    data class Success<out T>(val value: T) : Resource<T>()
    data class Failure(
        val isNetworkError: Boolean,
        val errorString: String,
    ) : Resource<Nothing>()
    data class Loading(val url: String? = null) : Resource<Nothing>()
}

fun logError(throwable: Throwable) {
    Log.e("CS3Runtime", throwable.stackTraceToString())
}

inline fun <T> safe(apiCall: () -> T): T? {
    return try {
        apiCall.invoke()
    } catch (e: Throwable) {
        logError(e)
        null
    }
}

suspend fun <T> safeApiCall(apiCall: suspend () -> T): Resource<T> {
    return try {
                Resource.Success(withContext(Dispatchers.IO) { apiCall.invoke() })
    } catch (e: CancellationException) {
        throw e
    } catch (e: ErrorLoadingException) {
        Resource.Failure(false, e.message ?: "Error loading")
    } catch (e: Throwable) {
        logError(e)
        Resource.Failure(true, e.message ?: e.javaClass.simpleName)
    }
}

suspend fun <T> safeAsync(apiCall: suspend () -> T): T? {
    return try {
                withContext(Dispatchers.IO) { apiCall.invoke() }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Throwable) {
        logError(e)
        null
    }
}

fun CoroutineScope.launchSafe(
    context: CoroutineContext = EmptyCoroutineContext,
    block: suspend CoroutineScope.() -> Unit,
): Job {
    return launch(context) {
        try {
            block()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            logError(e)
        }
    }
}
