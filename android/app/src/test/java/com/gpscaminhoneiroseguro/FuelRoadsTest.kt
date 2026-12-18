package com.gpscaminhoneiroseguro

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class FuelRoadsTest {
    private val truck=NativeTruckProfile("Carreta",4.3,2.5,48.5,6,90,true,"Particular",18.5,0.15,false)
    private val start=RoadPoint(-18.0,-52.0)
    private val a=MapPlace("ws-anp",RoadPoint(-18.01,-52.0),"Posto A","GO","")
    private val b=a.copy(name="Posto B",point=RoadPoint(-18.02,-52.0))
    private val c=a.copy(name="Posto C",point=RoadPoint(-21.0,-52.0))
    private val places=listOf(a,b,c)
    private val batch=FuelRoads.targets(start,places)
    private fun pair(index:Int,km:Double)=JSONObject()
        .put("from_index",0).put("to_index",index).put("time",400).put("distance",km)
        .put("begin_lat",start.lat).put("begin_lon",start.lon)
        .put("end_lat",places[index].point.lat).put("end_lon",places[index].point.lon)
    private fun matrix(first:JSONObject=pair(0,7.3),second:JSONObject=pair(1,3.2))=
        JSONObject().put("units","kilometers").put("sources_to_targets",JSONArray().put(JSONArray().put(first).put(second)))

    @Test fun oneTruckQueryWithinServiceRadius() {
        assertEquals(listOf(a,b),batch)
        val body=FuelRoads.body(start,batch,truck)
        assertEquals("truck",body.getString("costing"))
        assertEquals(2,body.getJSONArray("targets").length())
        assertEquals(1,body.getJSONArray("sources").length())
        val opts=body.getJSONObject("costing_options").getJSONObject("truck")
        assertEquals(48.5,opts.getDouble("weight"),0.0)
        assertEquals(6,opts.getInt("axle_count"))
        assertFalse(opts.has("axle_load"))
        assertFalse(body.toString().contains("Particular"))
        assertTrue(runCatching { FuelRoads.body(start,places,truck) }.isFailure)
        assertTrue(runCatching { FuelRoads.body(start,batch,truck.copy(weight=0.0)) }.isFailure)
    }
    @Test fun rankByRoadAndNeverSubstituteGeodesicDistance() {
        val distances=FuelRoads.parse(matrix().toString(),start,batch)
        assertEquals(listOf(b,a),FuelRoads.ordered(places,distances))
        assertTrue(FuelRoads.label(b,distances[b]).contains("3,2 km por rodovia"))
        assertFalse(FuelRoads.label(c,distances[c]).contains("km"))
    }
    @Test fun enforceHundredKmBeforeSendingAndOnActualRoadDistance() {
        val distant=a.copy(point=RoadPoint(-19.0,-52.0))
        assertEquals(listOf(a,b),FuelRoads.targets(start,listOf(distant,b,a)))
        assertTrue(runCatching { FuelRoads.body(start,listOf(distant),truck) }.isFailure)
        val km=FuelRoads.parse(matrix(pair(0,100.001),pair(1,100.0)).toString(),start,batch)
        assertEquals(listOf(b),FuelRoads.ordered(batch,km))
        assertFalse(FuelRoads.withinLimit(100.001))
        assertTrue(FuelRoads.withinLimit(100.0))
        assertFalse(FuelRoads.withinLimit(null))
        assertTrue(runCatching { FuelRoads.label(a,100.001) }.isFailure)
    }
    @Test fun rejectWrongUnitsIndicesDistantSnapsAndInvalidRoutes() {
        val invalid=listOf(
            matrix().put("units","miles"),
            matrix(pair(1,3.0),pair(0,4.0)),
            matrix(pair(0,0.1),pair(1,3.2).put("time",JSONObject.NULL)),
            matrix(pair(0,3.1).put("end_lat",-17),pair(1,3.1).put("begin_lon",-50)),
            matrix().put("warnings",JSONArray().put(JSONObject().put("code",123)))
        )
        invalid.forEach { assertTrue(FuelRoads.parse(it.toString(),start,batch).isEmpty()) }
    }
    @Test fun skipOnlyExplicitlyFlaggedSecondPassPairs() {
        val warning=JSONObject().put("code",400)
            .put("text","CostMatrix turned off destination-only on a second pass for connections: 1")
        val data=matrix().put("warnings",JSONArray().put(warning))
        assertEquals(mapOf(a to 7.3),FuelRoads.parse(data.toString(),start,batch))
        warning.put("text","Unrecognized warning")
        assertTrue(FuelRoads.parse(data.toString(),start,batch).isEmpty())
    }
}
