package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class NativeUpdateTest {
    @Test fun personalAndMatchedRadarUseOnlyLowerThreshold() {
        assertNull(SpeedWarning.current(88,88,null))
        assertEquals(SpeedWarning(88,1),SpeedWarning.current(89,88,null))
        assertEquals(SpeedWarning(88,1),SpeedWarning.current(89,88,100))
        assertEquals(SpeedWarning(60,1),SpeedWarning.current(61,88,60))
        assertNull(SpeedWarning.current(60,88,60))
        assertEquals(SpeedWarning(60,29),SpeedWarning.current(89,88,60))
        assertNull(SpeedWarning.current(89,null,null))
        assertNull(SpeedWarning.current(null,88,60))
        assertEquals(SpeedWarning(60,1),SpeedWarning.current(61,null,60))
    }
    @Test fun warningGetsLouderAndFasterUntilCap() {
        for(i in 1..10) {
            val a=SpeedWarning(88,i)
            val b=SpeedWarning(88,i+1)
            assertTrue(b.level(85)>a.level(85))
            assertTrue(b.intervalMs<a.intervalMs)
        }
        val max=SpeedWarning(60,90)
        assertEquals(85,max.level(85))
        assertEquals(0,max.level(0))
        assertTrue(max.intervalMs>SpeedWarning.samples.size*1000L/RadarTone.RATE)
        assertTrue(SpeedWarning.samples.any { it>10000 })
    }
    @Test fun fullCacheAndListenerCanContainMoreThanOnePage() {
        for(confirmed in listOf(false,true)) {
            val pages=CatalogPages<Int>()
            pages.fullSnapshot((0..1200).toList(),confirmed)
            assertEquals(1201,pages.documents.size)
            assertEquals(confirmed,pages.complete)
        }
    }
    @Test fun mapSupportsWebCoordinatesAndTypeAliases() {
        for((type,layer) in mapOf("Radar fixo" to "ws-radars","speed-camera" to "ws-radars",
            "LOMBADA" to "ws-bumps","quebra_molas" to "ws-bumps")) {
            val point=RoadCatalog.remote("road","test",mapOf("hazard_type" to type,"coordinates" to
                mapOf("lat" to -18.0,"lng" to -51.0),"state_code" to "go"))!!
            assertEquals(layer,point.layer)
            assertEquals("GO",point.uf)
            assertEquals(RoadPoint(-18.0,-51.0),point.point)
        }
    }
    @Test fun everyPermanentPointCanBeReadAgainUsingItsOriginalId() {
        val pos=RoadPoint(-18.0,-51.0)
        for(type in AdminPoint.types.keys) {
            val draft=AdminPoint(type,pos,mapOf("name" to "Teste","state_code" to "GO","city" to "Teste",
                "end_lat" to "-18.1","end_lon" to "-51.1","max_height_m" to "4.2",
                "clearance_height_m" to "4.5","speed_limit_kmh" to "60","direction" to "Norte"))
            val data=draft.record("test",123L)
            val source=when(draft.collection) {
                "road_segments" -> "segment"
                "fuel_stations" -> "fuel"
                "road_clearances" -> "clearance"
                else -> "road"
            }
            val point=requireNotNull(RoadCatalog.remote(source,type,data))
            assertEquals(draft.collection+"/"+type,point.target?.key)
            assertEquals(pos,point.point)
            assertEquals("verified",data["verification_status"])
            if(type=="radar")assertEquals(60,NativeRadarCatalog.snapshot(listOf(point)).alerts.getJSONObject(0).getInt("speedLimitKmh"))
        }
    }
}
