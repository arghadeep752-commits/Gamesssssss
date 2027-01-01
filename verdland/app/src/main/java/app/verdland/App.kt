package app.verdland

import android.app.Application
import app.verdland.vm.Pc

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Pc.init(this)
    }
}
