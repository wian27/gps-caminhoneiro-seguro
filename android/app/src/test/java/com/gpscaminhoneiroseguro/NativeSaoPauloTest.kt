package com.gpscaminhoneiroseguro

import org.junit.Test
import org.junit.Assert.*
import org.json.JSONObject
import java.io.File
import java.time.OffsetDateTime

class NativeSaoPauloTest {
    private fun time(value:String)=OffsetDateTime.parse("2026-$value:00-03:00").toInstant().toEpochMilli()
    @Test fun webCalendarIncludesHolidaysAndWeekendBoundaries() {
        for(value in listOf("12-15T05:00","12-15T20:59","12-19T10:00")) assertTrue(NativeSaoPaulo.active(time(value)))
        for(value in listOf("12-15T04:59","12-15T21:00","12-19T09:59","12-19T14:00","12-20T10:00",
            "12-25T10:00","04-03T10:00","06-04T10:00")) assertFalse(NativeSaoPaulo.active(time(value)))
    }
    @Test fun testActualZoneAndRoadAtTwoTimes() {
        val json=JSONObject(File("../../dados/restricoes-caminhoes-sp.json").readText())
        val sp=NativeSaoPaulo(json)
        assertTrue(sp.inside(RoadPoint(-23.5505,-46.6333)))
        assertFalse(sp.inside(RoadPoint(-23.7,-46.7)))
        val roads=json.getJSONArray("roads")
        val name="Av. Rubem Berta"
        val lines=List(roads.length()){roads.getJSONObject(it)}.first { it.getString("name")==name }.getJSONArray("lines")
        val points=List(lines.length()) { i ->
            val line=lines.getJSONArray(i)
            List(line.length()){RoadPoint.from(line.getJSONArray(it))}
        }.first { pts->NativeCommunityGeo.distanceKm(pts.first().lat,pts.first().lon,pts.last().lat,pts.last().lon)>0.08 }
        val route=NativeRoute(listOf(TripStop("A",points.first()),TripStop("B",points.last())),points,500.0,60.0,"OSRM")
        assertTrue(name in sp.warnings(route,time("12-15T10:00")))
        assertTrue(sp.warnings(route,time("12-15T22:00")).isEmpty())
    }
    @Test fun alertSnapshotUsesCorrectedPointsAndRejectsNonAlerts() {
        val data=JSONObject().put("latitude",-25).put("longitude",-49).put("codigo","abc")
        val radar=RoadCatalog.record("radar",data)!!
        val key=RoadCatalog.key("radar",data,radar.point)
        val patch=JSONObject().put("patch",JSONObject().put("latitude",-19).put("longitude",-51).put("speed_limit_kmh",60))
        val corrected=RoadCatalog.record("radar",data,mapOf(key to patch))!!
        val snapshot=NativeRadarCatalog.snapshot(listOf(corrected,corrected,RoadCatalog.record("pedagio",data)!!,
            RoadCatalog.record("clearance",data)!!))
        assertEquals(1,snapshot.alerts.length())
        assertEquals(60,snapshot.alerts.getJSONObject(0).getInt("speedLimitKmh"))
        assertEquals(-19,snapshot.alerts.getJSONObject(0).getInt("latitude"))
        assertEquals(1,snapshot.restrictions.length())
    }
}
