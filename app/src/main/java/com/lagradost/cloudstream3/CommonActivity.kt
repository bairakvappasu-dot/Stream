package com.lagradost.cloudstream3

import android.app.Activity
import android.widget.Toast
import com.lagradost.cloudstream3.utils.runOnMainThreadNative
import java.lang.ref.WeakReference

object CommonActivity {
    private var _activity: WeakReference<Activity>? = null

    var activity: Activity?
        get() = _activity?.get()
        set(value) {
            _activity = if (value == null) null else WeakReference(value)
        }

    fun showToast(message: String?, duration: Int = Toast.LENGTH_SHORT) {
        val msg = message ?: return
        val act = activity ?: return
        runOnMainThreadNative {
            Toast.makeText(act, msg, duration).show()
        }
    }

    fun showToast(act: Activity?, message: String?, duration: Int = Toast.LENGTH_SHORT) {
        val msg = message ?: return
        val target = act ?: activity ?: return
        runOnMainThreadNative {
            Toast.makeText(target, msg, duration).show()
        }
    }
}
