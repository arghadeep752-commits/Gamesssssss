package app.verdland.ui

import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import app.verdland.core.GuestFiles
import app.verdland.vm.Pc
import app.verdland.vm.PcConfig
import app.verdland.vm.Phone

const val LICENSE_TERMS = "https://www.microsoft.com/useterms"

/** Everything a new PC needs, on one page. */
@Composable
fun CreateScreen(onBack: () -> Unit, onDownload: (PcConfig, language: String) -> Unit, onCreate: (PcConfig) -> Unit) {
    val context = LocalContext.current
    val phone = Pc.phone
    var fromMicrosoft by rememberSaveable { mutableStateOf(true) }
    var isoUri by rememberSaveable { mutableStateOf<String?>(null) }
    var isoName by rememberSaveable { mutableStateOf<String?>(null) }
    var language by rememberSaveable { mutableStateOf(WindowsLanguages.forPhone()) }
    var pickLanguage by rememberSaveable { mutableStateOf(false) }
    var pro by rememberSaveable { mutableStateOf(false) }
    var name by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var disk by rememberSaveable { mutableStateOf(64) }
    var fewerApps by rememberSaveable { mutableStateOf(true) }
    var accepted by rememberSaveable { mutableStateOf(false) }
    var tried by rememberSaveable { mutableStateOf(false) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            runCatching { context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            isoUri = uri.toString()
            isoName = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { if (it.moveToFirst()) it.getString(0) else null } ?: Uri.decode(uri.lastPathSegment ?: "ISO file")
            fromMicrosoft = false
        }
    }

    val needed = if (fromMicrosoft) Phone.NEEDED_BYTES else Phone.NEEDED_BYTES_WITH_ISO
    val nameProblem = GuestFiles.userNameProblem(name.trim())
    val sourceProblem = if (!fromMicrosoft && isoUri == null) "Choose your ISO file" else null
    val ready = nameProblem == null && sourceProblem == null && accepted && phone.freeBytes >= needed

    Page("Create my PC", onBack, footer = {
        if (phone.freeBytes < needed) Note("Not enough free storage: ${gigabytes(needed)} are needed, ${gigabytes(phone.freeBytes)} are free.", warning = true)
        else if (tried && !ready) Note(listOfNotNull(sourceProblem, nameProblem, "Accept Microsoft’s licence terms".takeIf { !accepted }).first(), warning = true)
        MainButton(if (fromMicrosoft) "Get Windows and create my PC" else "Create my PC", Icons.Spark) {
            tried = true
            if (!ready) return@MainButton
            val (w, h) = phone.screenFor(720)
            val c = PcConfig(
                isoUri = isoUri.takeIf { !fromMicrosoft }, edition = if (pro) "Professional" else "Core", user = name.trim(), password = password,
                diskGb = disk, fewerApps = fewerApps, ramMb = phone.recommendedRamMb, cores = phone.recommendedCores, width = w, height = h,
            )
            if (fromMicrosoft) onDownload(c, language) else onCreate(c)
        }
    }) {
        SectionTitle("Where Windows comes from")
        ChoiceCard(Icons.Download, "Download it from Microsoft", "The official Windows 11 for ARM, about 8.5 GB. Use Wi-Fi", fromMicrosoft) { fromMicrosoft = true }
        ChoiceCard(Icons.Disc, isoName ?: "Use an ISO file I have", if (isoName != null) "Tap to choose another file" else "A Windows 11 ARM64 installation image", !fromMicrosoft) {
            if (fromMicrosoft && isoUri != null) fromMicrosoft = false else picker.launch(arrayOf("*/*"))
        }
        if (fromMicrosoft) Panel { LinkRow(Icons.Globe, "Windows language", language) { pickLanguage = true } }

        SectionTitle("Edition")
        Segments(listOf(false, true), pro, { if (it) "Windows 11 Pro" else "Windows 11 Home" }) { pro = it }

        Panel {
            SwitchRow(Icons.Spark, "Faster first start", "Leaves out extra apps such as News, Solitaire, Xbox and Clipchamp. You can get them from the Microsoft Store any time", fewerApps) { fewerApps = it }
        }

        SectionTitle("You")
        OutlinedTextField(
            name, { name = it.take(20) }, Modifier.fillMaxWidth(), label = { Text("Your name in Windows") }, singleLine = true,
            isError = tried && nameProblem != null, supportingText = if (tried && nameProblem != null) ({ Text(nameProblem) }) else null,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next), shape = MaterialTheme.shapes.medium,
        )
        OutlinedTextField(
            password, { password = it.take(100) }, Modifier.fillMaxWidth(), label = { Text("Windows password (optional)") }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(), shape = MaterialTheme.shapes.medium,
            supportingText = { Text("Without one, your PC goes straight to the desktop") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
        )

        SectionTitle("Largest size of its disk")
        Segments(listOf(64, 128, 256), disk, { "$it GB" }) { disk = it }
        Text(
            "It only takes the space that is really used: about 20 GB at first. Memory, processor and screen are set to suit this phone, and you can change them later.",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        SectionTitle("Microsoft’s licence")
        Panel {
            Row(
                Modifier.toggleable(accepted, role = Role.Checkbox) { accepted = it }.padding(start = 8.dp, end = 18.dp, top = 12.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Checkbox(accepted, null, Modifier.padding(10.dp))
                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text("I accept the Microsoft Software License Terms for Windows 11", style = MaterialTheme.typography.titleSmall)
                    Text(
                        "Windows belongs to Microsoft and needs its own licence. Without one it runs, but asks you to activate it. You can add your key in Windows’ settings.",
                        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            val links = LocalUriHandler.current
            TextButton({ runCatching { links.openUri(LICENSE_TERMS) } }, Modifier.padding(start = 46.dp, bottom = 4.dp)) { Text("Read the terms") }
        }
    }

    if (pickLanguage) AlertDialog(
        onDismissRequest = { pickLanguage = false }, confirmButton = { TextButton({ pickLanguage = false }) { Text("Close") } },
        title = { Text("Windows language", style = MaterialTheme.typography.headlineSmall) },
        text = {
            LazyColumn {
                items(WindowsLanguages.all) {
                    Text(
                        it, Modifier.fillMaxWidth().clickable { language = it; pickLanguage = false }.padding(vertical = 13.dp, horizontal = 4.dp),
                        style = MaterialTheme.typography.bodyLarge, color = if (it == language) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        },
        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
    )
}
