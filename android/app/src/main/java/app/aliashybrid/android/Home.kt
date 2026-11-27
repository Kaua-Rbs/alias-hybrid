package app.aliashybrid.android

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
internal fun AliasHeader(onBack: (() -> Unit)? = null) {
    val colors = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) {
            IconButton(onClick = onBack) {
                Icon(painterResource(R.drawable.arrow_left), contentDescription = "Home")
            }
        } else {
            Box(Modifier.size(40.dp).background(colorResource(R.color.alias_icon_background))) {
                Image(painterResource(R.drawable.alias_mark), null, Modifier.size(40.dp))
            }
        }
        Text(
            "Alias",
            color = colors.onBackground,
            style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
        )
    }
    HorizontalDivider(color = colors.outlineVariant)
}

@Composable
internal fun HomeScreen(
    hasDraft: Boolean,
    onStart: () -> Unit,
    onSample: () -> Unit,
    modelControls: @Composable () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    AliasHeader()
    Column(
        modifier = Modifier.padding(top = 15.dp, bottom = 12.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        Text(
            "Prepare a case for review.",
            Modifier.semantics { heading() },
            color = colors.onBackground,
            style = MaterialTheme.typography.displaySmall.copy(
                fontSize = 43.sp, lineHeight = 46.sp, letterSpacing = (-1.25).sp,
                fontWeight = FontWeight.Bold, lineBreak = LineBreak.Heading,
            ),
        )
        Text(
            "Find private details on your device and review the release copy before asking the cloud for help.",
            color = colors.onSurfaceVariant,
            style = MaterialTheme.typography.bodyLarge.copy(lineHeight = 25.sp),
        )
        Button(
            onClick = onStart,
            modifier = Modifier.fillMaxWidth().heightIn(min = 54.dp),
            shape = RectangleShape,
        ) {
            Text(if (hasDraft) "Continue case" else "Start a case")
        }
    }
    if (!hasDraft) {
        Column(
            modifier = Modifier.fillMaxWidth().background(colors.surface).border(1.dp, colors.outlineVariant)
                .clickable(role = Role.Button, onClickLabel = "Try the sample case", onClick = onSample)
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Try the sample case", color = colors.onSurface, style = MaterialTheme.typography.titleMedium)
                    Text("Fictional invoice report", color = colors.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                }
                Icon(painterResource(R.drawable.arrow_right), null, Modifier.size(22.dp), tint = colors.onSurface)
            }
            HorizontalDivider(color = colors.outlineVariant)
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = colors.onPrimary, background = colors.primary)) { append(" ALIAS 1 ") }
                    append(" reported two invoices with the same purchase order.")
                },
                color = colors.onSurfaceVariant,
                style = MaterialTheme.typography.bodyMedium.copy(fontFamily = caseFont, lineHeight = 22.sp),
            )
        }
    }
    modelControls()
}

@Composable
internal fun ModelControls(
    title: String,
    description: String,
    availability: ModelAvailability?,
    choices: List<Pair<DeviceModel, String>>,
    enabled: Boolean,
    isDownloading: Boolean,
    progress: Float?,
    actionLabel: String?,
    onSelect: (DeviceModel) -> Unit,
    onAction: () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    var open by remember { mutableStateOf(false) }
    Column(
        Modifier.fillMaxWidth().padding(top = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        HorizontalDivider(color = colors.outlineVariant)
        Text("On-device model", Modifier.padding(top = 4.dp), color = colors.onBackground,
            style = MaterialTheme.typography.titleMedium)
        Box {
            OutlinedButton(
                onClick = { open = true },
                enabled = enabled,
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                shape = RectangleShape,
            ) {
                Text(title, Modifier.weight(1f))
                Icon(painterResource(R.drawable.chevron_down), null, Modifier.size(18.dp))
            }
            DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                for ((model, label) in choices) {
                    DropdownMenuItem(
                        text = { Text(label) },
                        onClick = { open = false; onSelect(model) },
                    )
                }
            }
        }
        Text(
            description,
            Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            style = MaterialTheme.typography.bodySmall,
            color = if (availability == ModelAvailability.Ready) colors.tertiary else colors.onSurfaceVariant,
        )
        if (isDownloading) {
            if (progress == null) LinearProgressIndicator(Modifier.fillMaxWidth())
            else LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth())
        }
        if (actionLabel != null) {
            OutlinedButton(
                onClick = onAction, enabled = enabled,
                modifier = Modifier.heightIn(min = 48.dp),
                shape = RectangleShape,
            ) { Text(actionLabel) }
        }
    }
}
