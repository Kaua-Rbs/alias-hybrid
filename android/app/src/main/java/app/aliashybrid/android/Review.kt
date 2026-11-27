package app.aliashybrid.android

import org.json.JSONObject

internal const val CASE_LIMIT = 2400
internal const val SAMPLE = "Marta Vidal reported that two invoices shared the same purchase order. " +
    "She asked Lucas Bernard to check the ledger. Lucas said that he had not approved either invoice. " +
    "Marta can be reached at marta.vidal@example.org. The original approvals have not been located."

internal val aliasMarker = Regex("""\[\[ALIAS_\d+]]""")
private val fixedIdentifiers = listOf(
    Regex("""[\w.+-]+@[\w-]+(?:\.[\w-]+)+"""),
    Regex("""(?:https?://|www\.)[^\s<>"')\]]+""", RegexOption.IGNORE_CASE),
    Regex("""\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b"""),
    Regex("""\b\d{3}-\d{2}-\d{4}\b"""),
    Regex("""\b(?:\d{1,3}\.){3}\d{1,3}\b"""),
    Regex("""(?<![\w.])\+?\(?\d[\d ().-]{7,}\d\b"""),
)
private val capitalized = Regex("""\p{Lu}[\p{Ll}'’-]+(?:[ \t]+\p{Lu}[\p{Ll}'’-]+)+""")
private val leading = setOf("The", "A", "An", "In", "On", "At", "After", "Before", "When", "From", "To", "Dear", "Hi")
private val boundary = """[\p{L}\p{N}_]"""

internal class Review(
    private val source: String,
    val identifiers: List<String>,
    val localOnly: Boolean,
) {
    private val originals = identifiers
        .filter(String::isNotBlank)
        .sortedByDescending(String::length)
        .associateBy { it.lowercase() }
    private val aliases = originals.keys.withIndex().associate { (index, value) ->
        value to "[[ALIAS_${index + 1}]]"
    }
    private val originalByAlias = aliases.entries.associate { (value, alias) -> alias to originals.getValue(value) }
    val copy = if (originals.isEmpty()) source else {
        wholeTerms(originals.values).replace(source) { match -> aliases.getValue(match.value.lowercase()) }
    }

    val readable = buildList {
        val visible = aliasMarker.replace(copy, " ")
        val nameParts = originals.values.filter { capitalized.matches(it) }
            .flatMap { it.split(Regex("[ \t]+")) }.filter { it.length > 2 }
        if (nameParts.isNotEmpty()) {
            addAll(wholeTerms(nameParts).findAll(visible).map { it.value })
        }
        for (match in capitalized.findAll(visible)) {
            val words = Regex("""[^ \t]+""").findAll(match.value).dropWhile { it.value in leading }.toList()
            if (words.size >= 2) add(match.value.substring(words.first().range.first))
        }
    }.distinct()

    fun canHide(literal: String): Boolean = literal.isNotBlank() &&
        wholeTerms(listOf(literal)).containsMatchIn(aliasMarker.replace(copy, " "))

    fun hide(literal: String): Review {
        require(canHide(literal)) { "Enter exact text from the case." }
        return Review(source, identifiers + literal, localOnly)
    }

    fun approvedCopy(): String {
        check(!localOnly) { "This case stays on the device." }
        val visible = aliasMarker.replace(copy, " ")
        check(readable.isEmpty() && findFixed(visible).isEmpty() &&
            (originals.isEmpty() || !wholeTerms(originals.values).containsMatchIn(visible))) {
            "Hide the remaining identifiers before sending."
        }
        return copy
    }

    fun restore(brief: String): String = aliasMarker.replace(brief) { originalByAlias[it.value] ?: it.value }
}

internal fun readScan(source: String, output: String): Review {
    require(!aliasMarker.containsMatchIn(source)) { "Remove reserved Alias markers from the case and rescan." }
    val json = output.trim().removePrefix("```json").removePrefix("```").removeSuffix("```").trim()
    val scan = JSONObject(json)
    val entities = scan.getJSONArray("identifiers")
    val values = List(entities.length()) { entities.getString(it).trim() }
    require(values.none { it.isEmpty() || it !in source })
    val localOnly = scan.get("localOnly")
    require(localOnly is Boolean)
    return Review(source, (values + findFixed(source)).distinct(), localOnly)
}

private fun wholeTerms(terms: Collection<String>) = Regex(
    "(?<!$boundary)(?:${terms.joinToString("|", transform = Regex::escape)})(?!$boundary)",
    RegexOption.IGNORE_CASE,
)

private fun findFixed(text: String) = fixedIdentifiers.flatMap { pattern ->
    pattern.findAll(text).map { it.value.trimEnd('.', ',', ';', ':') }.toList()
}
