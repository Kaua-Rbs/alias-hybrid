package app.aliashybrid.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class ReviewTest {
    @Test fun catchesNamesMissedByScanAndRestoresApprovedAliases() {
        val source = "Marta Vidal contacted marta@example.org. Marta spoke to Lucas Bernard."
        val review = readScan(source, """{"identifiers":["Marta Vidal"],"localOnly":false}""")
        assertEquals(listOf("Marta", "Lucas Bernard"), review.readable)
        assertFalse(review.copy.contains("marta@example.org"))
        assertThrows(IllegalStateException::class.java) { review.approvedCopy() }

        val corrected = review.hide("Marta").hide("Lucas Bernard")
        val released = corrected.approvedCopy()
        assertFalse(released.contains("Marta"))
        assertFalse(released.contains("Lucas"))
        assertEquals(source, corrected.restore(released))
    }

    @Test fun healthOrContextHoldsTheCaseAndMalformedScansFailClosed() {
        val source = "Marta Vidal reported a medical condition."
        val review = readScan(source, """{"identifiers":["Marta Vidal"],"localOnly":true}""")
        assertThrows(IllegalStateException::class.java) { review.approvedCopy() }
        assertThrows(IllegalArgumentException::class.java) {
            readScan(source, """{"identifiers":["A name absent from the case"],"localOnly":false}""")
        }
        assertThrows(IllegalArgumentException::class.java) {
            readScan("[[ALIAS_1]]", """{"identifiers":[],"localOnly":false}""")
        }
        assertTrue(review.copy.contains("[[ALIAS_1]]"))
    }
}
