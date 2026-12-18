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
    @Test fun tenStopLimit() {
        val stops=List(11){ if(it%2==0)b else a }
        assertNull(trip.copy(stops=stops.take(10)).problem())
        assertNotNull(trip.copy(stops=stops).problem())
    }
}
