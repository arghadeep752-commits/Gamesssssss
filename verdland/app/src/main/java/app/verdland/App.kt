package app.verdland

import android.app.Activity
import android.app.Application
import android.os.Bundle
import app.verdland.vm.Pc
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Pc.init(this)
        registerActivityLifecycleCallbacks(Visits)
    }
}

/** Notices when the user comes to Verdland from outside, which is different from moving between its screens. */
object Visits : Application.ActivityLifecycleCallbacks {
    private var started = 0
    private var coming = false
    private val visible = MutableStateFlow(false)
    /** Whether any of Verdland's screens can be seen. */
    val onScreen = visible.asStateFlow()
    /** The user has just come in, and nothing has been opened for that yet. */
    var arrived = false

    /** Verdland itself sends the user away for a moment, for example to allow something. */
    fun backSoon() { coming = true }

    override fun onActivityStarted(a: Activity) {
        if (started++ > 0) return
        arrived = !coming
        coming = false
        visible.value = true
    }

    override fun onActivityStopped(a: Activity) {
        if (--started > 0) return
        if (a.isChangingConfigurations) coming = true else visible.value = false
    }

    override fun onActivityCreated(a: Activity, b: Bundle?) = Unit
    override fun onActivityResumed(a: Activity) = Unit
    override fun onActivityPaused(a: Activity) = Unit
    override fun onActivitySaveInstanceState(a: Activity, b: Bundle) = Unit
    override fun onActivityDestroyed(a: Activity) = Unit
}
