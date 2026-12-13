package com.gpscaminhoneiroseguro

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RadarAlertPolicyTest {
    @Test
    fun firstVoiceWarningStartsAtFifteenHundredMetersAndOnlyOnce() {
        assertTrue(RadarAlertPolicy.shouldAnnounceFirstWarning(1500, -1))
        assertTrue(RadarAlertPolicy.shouldAnnounceFirstWarning(1499, -1))
        assertFalse(RadarAlertPolicy.shouldAnnounceFirstWarning(1501, -1))
        assertFalse(RadarAlertPolicy.shouldAnnounceFirstWarning(500, 0))
        assertFalse(RadarAlertPolicy.shouldAnnounceFirstWarning(14, -1))
    }

    @Test
    fun persistentSoundIsActiveFromFiveHundredMetersUntilPassingThePoint() {
        assertTrue(RadarAlertPolicy.isPersistentSoundActive(500))
        assertTrue(RadarAlertPolicy.isPersistentSoundActive(120))
        assertFalse(RadarAlertPolicy.isPersistentSoundActive(501))
        assertFalse(RadarAlertPolicy.isPersistentSoundActive(14))
    }

    @Test
    fun persistentSoundRepeatsNoMoreOftenThanEveryTwoPointFiveSeconds() {
        assertTrue(RadarAlertPolicy.shouldPlayPersistentSound(500, 10000, null))
        assertFalse(RadarAlertPolicy.shouldPlayPersistentSound(500, 12499, 10000))
        assertTrue(RadarAlertPolicy.shouldPlayPersistentSound(500, 12500, 10000))
        assertFalse(RadarAlertPolicy.shouldPlayPersistentSound(500, 9999, 10000))
    }

    @Test
    fun radarVoiceIncludesReferenceLimitAndWarnsWhenOverIt() {
        val message = RadarAlertPolicy.radarVoiceMessage(80, 90)
        assertTrue(message.contains("1.500 metros"))
        assertTrue(message.contains("80 quilômetros por hora"))
        assertTrue(message.contains("90 quilômetros por hora"))
        assertTrue(message.contains("Reduza a velocidade"))
    }

    @Test
    fun radarVoiceClearlySaysWhenLimitIsMissing() {
        assertEquals(
            "Radar a aproximadamente 1.500 metros. O limite informado para este radar não está disponível.",
            RadarAlertPolicy.radarVoiceMessage(null, 70)
        )
    }
}
