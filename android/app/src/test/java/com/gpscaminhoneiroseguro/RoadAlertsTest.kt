package com.gpscaminhoneiroseguro

import org.junit.After
import org.junit.Assert.*
import org.junit.Test

class RoadAlertsTest {
    @After fun reset()=RoadAlerts.clear()

    @Test fun onlyVoiceByDefaultAndNoImplicitAndroidOptIn() {
        assertEquals(RoadDelivery.VOICE, NativeAlertSettings().delivery)
        assertFalse(NativeAlertSettings().sound)
        assertEquals(RoadDelivery.VOICE, RoadDelivery.fromStored(null,true))
        assertEquals(RoadDelivery.BELL, RoadDelivery.fromStored(null,false))
        assertEquals(RoadDelivery.VOICE, RoadDelivery.fromStored("unknown",true))
        for(mode in RoadDelivery.entries) {
            assertEquals(mode,RoadDelivery.fromStored(mode.name,false))
            assertEquals(mode==RoadDelivery.BEEPS,NativeAlertSettings(delivery=mode).sound)
        }
    }

    @Test fun bellKeepsTwentyMostRecentAndReplacesSamePoint() {
        for(i in 1..25)RoadAlerts.record("r$i","Radar $i","500 m")
        RoadAlerts.record("r20","Radar 20","200 m")
        val list=RoadAlerts.entries()
        assertEquals(20,list.size)
        assertEquals("Radar 20",list.first().title)
        assertEquals("200 m",list.first().text)
        assertEquals("Radar 6",list.last().title)
        assertEquals(1,list.count { it.title=="Radar 20" })
        RoadAlerts.clear()
        assertTrue(RoadAlerts.entries().isEmpty())
    }
}
