package com.lagradost.cloudstream3.utils

import android.os.Handler
import android.os.Looper
import androidx.annotation.AnyThread
import androidx.annotation.MainThread
import com.lagradost.cloudstream3.mvvm.launchSafe
import com.lagradost.cloudstream3.mvvm.logError
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.withContext

@Target(AnnotationTarget.FUNCTION, AnnotationTarget.PROPERTY, AnnotationTarget.TYPE, AnnotationTarget.VALUE_PARAMETER)
annotation class WorkerThread

val workerDispatcher: CoroutineDispatcher = Dispatchers.IO

@AnyThread
fun runOnMainThreadNative(@MainThread work: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) {
        work()
    } else {
        Handler(Looper.getMainLooper()).post(work)
    }
}

class AtomicMutableList<T>(
    @PublishedApi internal val backing: MutableList<T> = mutableListOf()
) : MutableList<T> by backing {
    inline fun <R> withLock(block: (MutableList<T>) -> R): R = synchronized(this) {
        block(backing)
    }

    override fun add(element: T): Boolean = synchronized(this) { backing.add(element) }
    override fun remove(element: T): Boolean = synchronized(this) { backing.remove(element) }
    override fun iterator(): MutableIterator<T> = synchronized(this) { backing.toMutableList().iterator() }
    override val size: Int get() = synchronized(this) { backing.size }
    override fun get(index: Int): T = synchronized(this) { backing[index] }
}

fun <T> atomicListOf(vararg elements: T): AtomicMutableList<T> =
    AtomicMutableList(elements.toMutableList())

object Coroutines {
    fun <T> atomicListOf(vararg elements: T): AtomicMutableList<T> =
        com.lagradost.cloudstream3.utils.atomicListOf(*elements)

    @AnyThread
    fun <T> T.main(@MainThread work: suspend (T) -> Unit): Job {
        val value = this
        return CoroutineScope(Dispatchers.Main).launchSafe {
            work(value)
        }
    }

    @AnyThread
    fun <T> T.ioSafe(@WorkerThread work: suspend CoroutineScope.(T) -> Unit): Job {
        val value = this
        return CoroutineScope(workerDispatcher).launchSafe {
            work(value)
        }
    }

    @AnyThread
    suspend fun <T, V> V.ioWorkSafe(@WorkerThread work: suspend CoroutineScope.(V) -> T): T? {
        val value = this
        return withContext(workerDispatcher) {
            try {
                work(value)
            } catch (e: Exception) {
                logError(e)
                null
            }
        }
    }

    @AnyThread
    suspend fun <T, V> V.ioWork(@WorkerThread work: suspend CoroutineScope.(V) -> T): T {
        val value = this
        return withContext(workerDispatcher) {
            work(value)
        }
    }

    @AnyThread
    suspend fun <T, V> V.mainWork(@MainThread work: suspend CoroutineScope.(V) -> T): T {
        val value = this
        return withContext(Dispatchers.Main) {
            work(value)
        }
    }
}
