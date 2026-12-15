package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class NativeTechnologyTest {
    @Test fun filterRejectsStaleAndSmoothsNoise() {
        val f=NativePositionFilter()
        assertNotNull(f.update(-20.0,-50.0,10.0,1000,null,null))
        val next=f.update(-20.0001,-50.0,10.0,2000,0.0,0.0)!!
        assertTrue(next.lat > -20.0001 && next.lat < -20.0)
        assertNull(f.update(-20.0,-50.0,10.0,1500,null,null))
    }
    @Test fun nmeaChecksumAndCoordinates() {
        val g=NativeExternalProtocols.parseGga("$"+"GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47")!!
        assertEquals(48.1173,g.lat,0.00001)
        assertEquals(8,g.satellites)
        assertNull(NativeExternalProtocols.parseGga("$"+"GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*00"))
    }
    @Test fun obdOnlyRecognizedReadings() {
        assertEquals(1726.0,NativeExternalProtocols.parseObd("41 0C 1A F8")!!.value,0.0)
        assertNull(NativeExternalProtocols.parseObd("44"))
        assertNull(NativeExternalProtocols.parseObd("41 FF 11"))
    }
    @Test fun routerRejectsUnknownAndLowClearance() {
        val t=NativeOfflineRouter.Truck(4.4,2.6,57.0)
        val edges=listOf(
            NativeOfflineRouter.Edge("a","b",10.0,4.0,3.0,80.0,true,true),
            NativeOfflineRouter.Edge("a","b",12.0,null,3.0,80.0,true,true),
            NativeOfflineRouter.Edge("a","c",30.0,5.0,3.0,80.0,true,true),
            NativeOfflineRouter.Edge("c","b",30.0,5.0,3.0,80.0,true,true))
        assertEquals(listOf("a","c","b"),NativeOfflineRouter.route("a","b",edges,t)?.nodes)
        assertNull(NativeOfflineRouter.route("b","a",edges,t))
    }
}
