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

    @Test fun doubleBeepHasTwoNotesSeparatedBySilence() {
        val samples=RadarTone.samples
        assertTrue(samples.size in RadarTone.RATE*30/100..RadarTone.RATE*31/100)
        assertTrue(samples.take(2000).any { it>5000 })
        assertTrue(samples.slice(2600..4100).all { it==0.toShort() })
        assertTrue(samples.takeLast(2000).any { it>5000 })
        assertTrue(samples.all { it in -12000..12000 })
        assertEquals(0,samples.first().toInt())
        assertEquals(0,samples.last().toInt())
    }

    @Test fun radarAcceleratesAtThreeHundredAndOneHundredFiftyMeters() {
        for((distance,interval) in mapOf(500 to 2500L,301 to 2500L,300 to 1600L,151 to 1600L,150 to 1000L,15 to 1000L)) {
            assertFalse(RadarAlertPolicy.shouldPlayPersistentSound(distance,100+interval-1,100))
            assertTrue(RadarAlertPolicy.shouldPlayPersistentSound(distance,100+interval,100))
        }
        assertFalse(RadarAlertPolicy.shouldPlayPersistentSound(14,9999,0))
    }

    @Test
    fun firstBandRepeatsNoMoreOftenThanEveryTwoPointFiveSeconds() {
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
