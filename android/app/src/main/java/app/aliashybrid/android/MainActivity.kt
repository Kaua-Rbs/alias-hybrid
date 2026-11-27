package app.aliashybrid.android

import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val models = Models(applicationContext)
        setContent {
            val colors = if (isSystemInDarkTheme()) {
                darkColorScheme(
                    primary = Color(0xffe4e6e2), onPrimary = Color(0xff1c1d1c),
                    background = Color(0xff191a1a), surface = Color(0xff252725),
                    onBackground = Color(0xfff1f0eb), onSurface = Color(0xfff1f0eb),
                    onSurfaceVariant = Color(0xffc6c9c4), outline = Color(0xff858984),
                    outlineVariant = Color(0xff50534d), tertiary = Color(0xffa7dabb),
                    error = Color(0xffff8a80),
                )
            } else {
                lightColorScheme(
                    primary = Color(0xff222422), onPrimary = Color.White,
                    background = Color(0xffeeefeb), surface = Color(0xfffdfcf7),
                    onBackground = Color(0xff1c1d1b), onSurface = Color(0xff1c1d1b),
                    onSurfaceVariant = Color(0xff50534f), outline = Color(0xff737870),
                    outlineVariant = Color(0xffbec2ba), tertiary = Color(0xff216144),
                    error = Color(0xffb3261e),
                )
            }
            val type = Typography()
            MaterialTheme(
                colorScheme = colors,
                typography = type.copy(
                    displaySmall = type.displaySmall.copy(fontFamily = brandFont),
                    headlineSmall = type.headlineSmall.copy(fontFamily = brandFont),
                    titleMedium = type.titleMedium.copy(fontFamily = brandFont, fontWeight = FontWeight.Bold),
                ),
            ) { Workspace(models) }
        }
    }
}

internal val caseFont = FontFamily(Font(R.font.courier_prime))
@OptIn(ExperimentalTextApi::class)
private val brandFont = FontFamily(
    Font(R.font.archivo, weight = FontWeight.Bold, variationSettings = FontVariation.Settings(FontVariation.weight(700))),
)

@Composable
private fun Workspace(models: Models) {
    val colors = MaterialTheme.colorScheme
    val focus = LocalFocusManager.current
    val scope = rememberCoroutineScope()
    var home by remember { mutableStateOf(true) }
    var source by remember { mutableStateOf("") }
    var manualModel by remember { mutableStateOf<DeviceModel?>(null) }
    var gemmaReady by remember { mutableStateOf(models.gemmaFile.isFile) }
    var nanoStatuses by remember { mutableStateOf<Map<DeviceModel, ModelStatus>?>(null) }
    var refreshModels by remember { mutableStateOf(0) }
    var downloading by remember { mutableStateOf(false) }
    var downloadProgress by remember { mutableStateOf<Float?>(null) }
    val device = manualModel ?: recommendedModel(nanoStatuses.orEmpty(), gemmaReady)
    val deviceStatus = if (device == DeviceModel.Gemma) {
        ModelStatus(if (gemmaReady) ModelAvailability.Ready else ModelAvailability.Unavailable)
    } else nanoStatuses?.get(device)
    val checkingModels = nanoStatuses == null

    LaunchedEffect(refreshModels, models) {
        nanoStatuses = DeviceModel.entries.filter { it != DeviceModel.Gemma }.associateWith { models.nanoStatus(it) }
    }
    BackHandler(enabled = !home) {
        focus.clearFocus()
        home = true
    }
    var review by remember { mutableStateOf<Review?>(null) }
    var manual by remember { mutableStateOf("") }
    var checked by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf("") }
    var resultRoute by remember { mutableStateOf("") }

    fun resetReview() {
        review = null
        manual = ""
        checked = false
        status = ""
        result = ""
    }

    fun run(message: String, failure: String, action: suspend () -> Unit) {
        if (busy) return
        focus.clearFocus()
        status = message
        busy = true
        scope.launch {
            try {
                action()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("AliasAndroid", "$failure (${e.javaClass.simpleName})")
                status = if (e is IllegalStateException && e.message?.startsWith(device.label) == true) {
                    e.message.orEmpty()
                } else {
                    failure
                }
            } finally {
                busy = false
            }
        }
    }

    val importModel = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) run("Importing Gemma 4…", "Could not import. Check the model file and available storage.") {
            models.importGemma(uri)
            gemmaReady = true
            status = "Gemma 4 is ready."
        }
    }

    val modelControls: @Composable () -> Unit = {
        val availability = deviceStatus?.availability
        val description = when {
            downloading -> "Downloading the model to this device…"
            checkingModels -> "Checking on-device models…"
            availability == ModelAvailability.Ready -> "Ready to scan on this device"
            device == DeviceModel.Gemma -> "Import the 2.6 GB Gemma 4 E2B model file."
            !models.firebaseConfigured -> "Firebase setup is required to use Gemini Nano."
            availability == ModelAvailability.Downloadable -> "Available to download from Android AICore."
            availability == ModelAvailability.Downloading -> "Android AICore is downloading this model."
            availability == ModelAvailability.CheckFailed -> "Could not check this model."
            else -> "This model is unavailable on this device."
        }
        val actionLabel = when {
            checkingModels || downloading -> null
            device == DeviceModel.Gemma && !gemmaReady -> "Import model file"
            availability == ModelAvailability.Downloadable -> "Download model"
            device != DeviceModel.Gemma && models.firebaseConfigured && availability != ModelAvailability.Ready ->
                "Check models again"
            else -> null
        }
        ModelControls(
            title = modelTitle(device, deviceStatus),
            description = description,
            availability = availability,
            choices = DeviceModel.entries.map { it to modelTitle(it, nanoStatuses?.get(it)) },
            enabled = !busy && !checkingModels,
            isDownloading = downloading,
            progress = downloadProgress,
            actionLabel = actionLabel,
            onSelect = {
                manualModel = it
                if (it != device) resetReview()
            },
            onAction = {
                when {
                    device == DeviceModel.Gemma -> importModel.launch(arrayOf("*/*"))
                    availability == ModelAvailability.Downloadable -> {
                        run("Downloading ${device.label}…", "The model download failed. Check your connection and try again.") {
                            downloading = true
                            downloadProgress = null
                            try {
                                val updated = models.downloadNano(device) { downloadProgress = it }
                                nanoStatuses = nanoStatuses.orEmpty() + (device to updated)
                                check(updated.availability == ModelAvailability.Ready) { "Model download did not finish." }
                                status = "${modelTitle(device, updated)} is ready."
                            } finally {
                                downloading = false
                            }
                        }
                    }
                    else -> {
                        nanoStatuses = null
                        refreshModels++
                    }
                }
            },
        )
    }

    val homeScroll = rememberScrollState()
    val caseScroll = rememberScrollState()
    Box(Modifier.fillMaxSize().background(colors.background).safeDrawingPadding().imePadding(),
        contentAlignment = Alignment.TopCenter) {
        Column(
            modifier = Modifier.widthIn(max = 600.dp).fillMaxWidth().verticalScroll(if (home) homeScroll else caseScroll)
                .padding(horizontal = 22.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (home) {
                HomeScreen(
                    hasDraft = source.isNotBlank(),
                    onStart = { home = false },
                    onSample = { source = SAMPLE; resetReview(); home = false },
                    modelControls = modelControls,
                )
                if (status.isNotEmpty()) Status(status)
                return@Column
            }
            AliasHeader(onBack = { focus.clearFocus(); home = true })
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Section("Case document", Modifier.padding(top = 13.dp))
                TextButton(enabled = !busy, onClick = { source = SAMPLE; resetReview() }) { Text("Load sample") }
            }
            OutlinedTextField(
                value = source,
                onValueChange = { source = it; resetReview() },
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
                label = { Text("Paste or type a case") },
                textStyle = MaterialTheme.typography.bodyMedium.copy(fontFamily = caseFont),
                supportingText = {
                    Text("${source.length} / $CASE_LIMIT", Modifier.fillMaxWidth(), textAlign = TextAlign.End)
                },
                minLines = 4,
                maxLines = 8,
                isError = source.length > CASE_LIMIT,
                shape = RectangleShape,
            )
            modelControls()
            val modelReady = !checkingModels && deviceStatus?.availability == ModelAvailability.Ready
            Button(
                enabled = !busy && source.isNotBlank() && source.length <= CASE_LIMIT && modelReady,
                modifier = Modifier.fillMaxWidth(),
                shape = RectangleShape,
                onClick = {
                    manualModel = device
                    resetReview()
                    run("Scanning on this device…", "Scan failed. Check the model or retry with a shorter case.") {
                        review = models.scan(source, device)
                        status = "Scanned on this device · ${device.label}"
                    }
                },
            ) { Text("Scan for identifiers") }
            if (review == null && status.isNotEmpty()) Status(status)
            review?.let { current ->
                val localOnly = current.localOnly
                HorizontalDivider(color = colors.outline)
                Section("Release copy")
                if (localOnly) {
                    Text("Local only · The scan flagged health details or identifying context.", color = colors.error)
                }
                CaseText(current.copy, showAliases = true)
                if (current.readable.isNotEmpty()) {
                    Text("Possible identifiers still visible", color = colors.error, fontWeight = FontWeight.Bold)
                    for (name in current.readable) {
                        OutlinedButton(enabled = !busy, onClick = {
                            review = current.hide(name)
                            checked = false
                            result = ""
                        }, shape = RectangleShape) { Text("Hide $name") }
                    }
                }
                OutlinedTextField(
                    value = manual, onValueChange = { manual = it },
                    enabled = !busy, singleLine = true, shape = RectangleShape,
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Exact text to hide") },
                )
                OutlinedButton(
                    enabled = !busy && current.canHide(manual),
                    onClick = {
                        review = current.hide(manual)
                        checked = false
                        manual = ""
                        result = ""
                    },
                    shape = RectangleShape,
                ) { Text("Hide text") }
                OutlinedButton(
                    enabled = !busy, shape = RectangleShape, modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        result = ""
                        run("Drafting on this device…", "The device could not finish the brief. Try again.") {
                            result = models.localBrief(source, device)
                            resultRoute = "ON THIS DEVICE"
                            status = "Local brief ready · ${device.label}"
                        }
                    },
                ) { Text("Draft on this device") }
                if (!localOnly && models.firebaseConfigured) {
                    val sendable = kotlin.runCatching { current.approvedCopy() }.isSuccess
                    Row(
                        Modifier.fillMaxWidth().toggleable(checked, enabled = !busy && sendable, role = Role.Checkbox) {
                            checked = it
                        }.padding(vertical = 8.dp),
                        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Checkbox(checked, onCheckedChange = null, enabled = !busy && sendable)
                        Text("I reviewed the release copy for private details and identifying context.", color = colors.onSurface)
                    }
                    Button(
                        enabled = !busy && checked && sendable,
                        onClick = {
                            result = ""
                            checked = false
                            run("Drafting from the release copy…", "Cloud brief failed. Check App Check and try again.") {
                                result = models.cloudBrief(current)
                                resultRoute = "RELEASED TO CLOUD"
                                status = "Cloud brief ready · Aliases restored here"
                            }
                        },
                        shape = RectangleShape,
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = colors.error,
                            contentColor = if (isSystemInDarkTheme()) Color(0xff1c1d1c) else Color.White,
                        ),
                    ) { Text("Send release copy") }
                }
                if (status.isNotEmpty()) Status(status)
            }
            if (result.isNotEmpty()) {
                HorizontalDivider(color = colors.outline)
                Section("Investigation brief")
                Text(resultRoute, color = if (resultRoute == "RELEASED TO CLOUD") colors.error else colors.onSurfaceVariant,
                    fontSize = 11.sp, letterSpacing = 1.2.sp, fontWeight = FontWeight.Bold)
                CaseText(result)
            }
        }
    }
}

private fun modelTitle(device: DeviceModel, status: ModelStatus?): String =
    if (device == DeviceModel.Stable && status?.version.isNano4()) "Gemini Nano 4 Stable" else device.label

@Composable
private fun Section(name: String, modifier: Modifier = Modifier) {
    Text(name, modifier.semantics { heading() }, color = MaterialTheme.colorScheme.onBackground,
        style = MaterialTheme.typography.titleMedium)
}

@Composable
private fun Status(message: String) {
    Text(message, Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun CaseText(text: String, showAliases: Boolean = false) {
    val colors = MaterialTheme.colorScheme
    val formatted = buildAnnotatedString {
        var start = 0
        if (showAliases) for (match in aliasMarker.findAll(text)) {
            append(text.substring(start, match.range.first))
            withStyle(SpanStyle(color = colors.onPrimary, background = colors.primary)) { append(match.value) }
            start = match.range.last + 1
        }
        append(text.substring(start))
    }
    SelectionContainer {
        Text(
            formatted,
            Modifier.fillMaxWidth().background(colors.surface)
                .border(1.dp, colors.outline).padding(14.dp),
            fontFamily = caseFont,
            fontSize = 14.sp,
            lineHeight = 21.sp,
            color = colors.onSurface,
        )
    }
}
