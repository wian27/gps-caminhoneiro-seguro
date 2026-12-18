package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class MapPlacesTest {
    private val center=RoadPoint(-18.0,-52.0)
    private fun station(name:String,uf:String,lat:Double)=
        MapPlace("ws-anp",RoadPoint(lat,-52.0),name,uf,"")

    @Test fun ordersByDistanceBeforeLimiting() {
        val places=sequenceOf(station("Longe","GO",-20.0),station("Perto","MS",-18.001),station("Médio","GO",-18.2))
        val result=MapPlace.nearest(places,center,"Todas as UFs",2)
        assertEquals(listOf("Perto","Médio"),result.map { it.first.name })
        assertEquals(0.111,result[0].second,0.001)
    }
    @Test fun respectsRegionAndEmptyCatalogs() {
        val places=sequenceOf(station("A","mt",-18.01),station("B","GO",-18.0))
        assertEquals("A",MapPlace.nearest(places,center,"MT").single().first.name)
        assertTrue(MapPlace.nearest(places,center,"PR").isEmpty())
        assertTrue(MapPlace.nearest(emptySequence(),center,"Todas as UFs").isEmpty())
    }
}
