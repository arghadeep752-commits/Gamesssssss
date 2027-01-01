package app.verdland.ui

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import app.verdland.Visits
import app.verdland.vm.Pc

/** Whether Verdland may show the phone's files to Windows, and the way to ask for it. */
class FileAccess(val allowed: Boolean, val ask: () -> Unit)

@Composable
fun rememberFileAccess(): FileAccess {
    val context = LocalContext.current
    var allowed by remember { mutableStateOf(Pc.phone.canUseFiles) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { allowed = Pc.phone.canUseFiles }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { allowed = Pc.phone.canUseFiles }
    return FileAccess(allowed) {
        Visits.backSoon()
        if (Build.VERSION.SDK_INT >= 30) {
            runCatching {
                context.startActivity(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:${context.packageName}")))
            }.onFailure { context.startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)) }
        } else permission.launch(arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE))
    }
}
