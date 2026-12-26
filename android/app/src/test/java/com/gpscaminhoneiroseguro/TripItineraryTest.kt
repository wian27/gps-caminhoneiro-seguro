package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class TripItineraryTest {
    private val a=NativeCityIndex.City("1","Goiânia","GO")
    private val b=NativeCityIndex.City("2","Jataí","GO")
    private val c=NativeCityIndex.City("3","Rio Verde","GO")
    private val trip=TripItinerary(false,a,listOf(b),c)

    @Test fun onlyExplicitGpsMayReplaceOrigin() {
        assertNotNull(trip.copy(origin=null).problem())
        assertNotNull(trip.copy(gps=true).problem())
        assertNotNull(trip.copy(destination=null).problem())
        val gps=trip.copy(gps=true,origin=null)
        assertNull(gps.problem())
        assertEquals(listOf("Meu local","Jataí - GO","Rio Verde - GO"),gps.labels)
        assertEquals(listOf(b,c),gps.municipalities)
    }
    @Test fun stopsAreOptionalAndOrdered() {
        assertNull(trip.copy(stops=emptyList()).problem())
        assertEquals(listOf(a,b,c),trip.municipalities)
        assertNull(trip.copy(destination=a).problem())
        assertNotNull(trip.copy(stops=listOf(a)).problem())
        assertNotNull(trip.copy(stops=listOf(c)).problem())
        assertNotNull(trip.copy(stops=listOf(b,b)).problem())
    }
    @Test fun gateReplacesOnlyFinalPoint() {
        val gate=TripItinerary.parseGate(" -17.795, -50.92 ")
        assertEquals(RoadPoint(-17.795,-50.92),gate)
        listOf("-17,79, -50,92","https://maps.google.com/","-50.92,-17.795","NaN, -44.0","").forEach {
            assertNull(TripItinerary.parseGate(it))
        }
        val cities=mapOf("1" to RoadPoint(-16.0,-49.0),"2" to RoadPoint(-17.0,-51.0),"3" to RoadPoint(-17.8,-50.9))
        val result=trip.copy(gate=gate).routeStops(cities)
        assertEquals(listOf(cities["1"],cities["2"],gate),result.map { it.point })
        assertFalse(result.last().label.contains("-17.795"))
        assertEquals(cities["3"],trip.routeStops(cities).last().point)
        assertNull(trip.copy(destination=b,gate=gate).problem())
        assertNotNull(trip.copy(stops=listOf(a),gate=gate).problem())
    }
    @Test fun tenStopLimit() {
        val stops=List(11){ if(it%2==0)b else a }
        assertNull(trip.copy(stops=stops.take(10)).problem())
        assertNotNull(trip.copy(stops=stops).problem())
    }
}
