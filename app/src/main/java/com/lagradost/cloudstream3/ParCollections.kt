package com.lagradost.cloudstream3

import com.lagradost.cloudstream3.mvvm.logError
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.runBlocking

@Throws(CancellationException::class)
suspend fun <K, V, R> Map<out K, V>.amap(f: suspend (Map.Entry<K, V>) -> R): List<R> =
    coroutineScope {
        ensureActive()
        map { async { f(it) } }.awaitAll()
    }

@Throws(CancellationException::class)
fun <K, V, R> Map<out K, V>.apmap(f: suspend (Map.Entry<K, V>) -> R): List<R> = runBlocking {
    map { async { f(it) } }.awaitAll()
}

@Throws(CancellationException::class)
suspend fun <A, B> List<A>.amap(f: suspend (A) -> B): List<B> =
    coroutineScope {
        ensureActive()
        map { async { f(it) } }.awaitAll()
    }

@Throws(CancellationException::class)
fun <A, B> List<A>.apmap(f: suspend (A) -> B): List<B> = runBlocking {
    map { async { f(it) } }.awaitAll()
}

suspend fun <A> Collection<A>.amapIndexed(f: suspend (Int, A) -> Any?) = coroutineScope {
    ensureActive()
    mapIndexed { index, item -> async { f(index, item) } }.awaitAll()
}

suspend fun argamap(vararg functions: suspend () -> Unit) = coroutineScope {
    ensureActive()
    functions.map {
        async {
            try {
                it.invoke()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                logError(e)
            }
        }
    }.awaitAll()
}

suspend fun runAllAsync(vararg functions: suspend () -> Unit) {
    argamap(*functions)
}
