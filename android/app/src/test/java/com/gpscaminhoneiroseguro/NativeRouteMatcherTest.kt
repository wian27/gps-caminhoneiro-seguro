package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class NativeRouteMatcherTest {
    private val p = NativeRouteMatcher.Point(-20.0,-50.0)
    private fun road(id:String,lon:Double,oneWay:Boolean=false)=NativeRouteMatcher.Segment(id,
        NativeRouteMatcher.Point(-20.001,lon),NativeRouteMatcher.Point(-19.999,lon),oneWay)
    @Test fun matchesClearRoad() {
        assertEquals("a",NativeRouteMatcher.match(p,0.0,5.0,listOf(road("a",-50.0),road("b",-49.999)))?.id)
    }
    @Test fun rejectsAmbiguousParallelRoads() {
        assertNull(NativeRouteMatcher.match(p,0.0,10.0,listOf(road("a",-50.0),road("b",-49.99995))))
    }
    @Test fun rejectsWrongDirection() {
        assertNull(NativeRouteMatcher.match(p,180.0,5.0,listOf(road("a",-50.0,true))))
    }
    @Test fun rejectsPoorAccuracy() {
        assertNull(NativeRouteMatcher.match(p,0.0,60.0,listOf(road("a",-50.0))))
    }
}
