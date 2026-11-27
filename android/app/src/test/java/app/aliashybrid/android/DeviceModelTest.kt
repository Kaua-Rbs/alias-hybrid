package app.aliashybrid.android

import org.junit.Assert.assertEquals
import org.junit.Test

class DeviceModelTest {
    @Test fun prefersReadyNano4OverInstalledGemmaOrAPendingDownload() {
        val nano = mapOf(
            DeviceModel.Preview to ModelStatus(ModelAvailability.Downloadable),
            DeviceModel.PreviewFast to ModelStatus(ModelAvailability.Ready, "nano-v4-fast"),
        )
        assertEquals(DeviceModel.PreviewFast, recommendedModel(nano, gemmaReady = true))
    }

    @Test fun recognizesProductionNano4AndOffersAicoreSetupBeforeGemma() {
        val stable = DeviceModel.Stable to ModelStatus(ModelAvailability.Ready, "gemini-nano-v4-fast")
        val preview = DeviceModel.Preview to ModelStatus(ModelAvailability.Downloadable)
        assertEquals(DeviceModel.Stable, recommendedModel(mapOf(stable, preview), gemmaReady = true))
        assertEquals(DeviceModel.Preview, recommendedModel(mapOf(preview), gemmaReady = true))
    }

    @Test fun fallsBackToGemmaWhenThePhoneHasNoNano4() {
        val unavailable = DeviceModel.Preview to ModelStatus(ModelAvailability.Unavailable)
        val olderNano = DeviceModel.Stable to ModelStatus(ModelAvailability.Ready, "nano-v3")
        assertEquals(DeviceModel.Gemma, recommendedModel(mapOf(unavailable, olderNano), gemmaReady = true))
        assertEquals(DeviceModel.Stable, recommendedModel(mapOf(olderNano), gemmaReady = false))
        assertEquals(DeviceModel.Gemma, recommendedModel(emptyMap(), gemmaReady = false))
    }
}
