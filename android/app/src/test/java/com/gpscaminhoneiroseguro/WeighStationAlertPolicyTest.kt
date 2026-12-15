package com.gpscaminhoneiroseguro

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WeighStationAlertPolicyTest {
    @Test fun warnsAtEachDistanceOnlyOnce() {
        assertNull(WeighStationAlertPolicy.nextStage(10001))
        assertEquals(0, WeighStationAlertPolicy.nextStage(10000))
        assertNull(WeighStationAlertPolicy.nextStage(8000, 0))
        assertEquals(1, WeighStationAlertPolicy.nextStage(5000, 0))
        assertEquals(2, WeighStationAlertPolicy.nextStage(2000, 1))
        assertEquals(3, WeighStationAlertPolicy.nextStage(500, 2))
        assertNull(WeighStationAlertPolicy.nextStage(100, 3))
        assertNull(WeighStationAlertPolicy.nextStage(49))
        assertEquals(2, WeighStationAlertPolicy.nextStage(1900))
    }
    @Test fun distanceIsSpokenInPortuguese() {
        assertEquals("aproximadamente 10 quilômetros", WeighStationAlertPolicy.distanceText(9950))
        assertEquals("aproximadamente 500 metros", WeighStationAlertPolicy.distanceText(500))
    }
}
