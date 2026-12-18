package com.gpscaminhoneiroseguro

import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class NativeMapDataTest {
    @Test fun reportsExpireAndClosureCancelsNearbyWeighing(){
        val p=RoadPoint(-19.0,-51.0)
        val now=10000000L
        val fixed=RoadReport("a","balanca_fixa",p,now-60000,null)
        val mobile=fixed.copy(kind="balanca_movel",time=now-1800000)
        val closure=fixed.copy(id="b",kind="balanca_encerrada",time=now-30000,point=RoadPoint(-19.0001,-51.0))
        assertEquals(listOf(fixed),RoadReport.active(listOf(fixed,mobile),now))
        assertEquals(emptyList<RoadReport>(),RoadReport.active(listOf(fixed,closure),now))
        assertEquals(listOf(fixed),RoadReport.active(listOf(fixed,closure.copy(point=RoadPoint(-19.1,-51.0))),now))
        assertTrue(RoadReport.active(listOf(fixed.copy(kind="obra",time=now-3600000)),now).isEmpty())
    }
    @Test fun pmtilesChecksHeaderMetadataAndSource(){
        val file=File.createTempFile("map-",".pmtiles")
        try {
            val info="""{"vector_layers":[{"id":"roads"},{"id":"places"}]}""".toByteArray()
            val h=ByteBuffer.allocate(129+info.size).order(ByteOrder.LITTLE_ENDIAN)
            h.put("PMTiles".toByteArray()).put(3)
            h.putLong(8,127).putLong(16,1).putLong(24,128).putLong(32,info.size.toLong())
            h.putLong(56,128L+info.size).putLong(64,1)
            h.put(97,1).put(98,2).put(99,1).put(101,14).put(118,10)
            h.putInt(119,-510000000).putInt(123,-190000000)
            h.position(128);h.put(info)
            file.writeBytes(h.array())
            assertEquals(PmCenter(RoadPoint(-19.0,-51.0),10),PmArchive.inspect(file))
            val url=JSONObject(PmArchive.style(file)).getJSONObject("sources").getJSONObject("local").getString("url")
            assertTrue(url.startsWith("pmtiles://file:///"))
            h.put(99,2);file.writeBytes(h.array())
            assertTrue(runCatching { PmArchive.inspect(file) }.isFailure)
            h.put(99,1).putLong(24,Long.MAX_VALUE);file.writeBytes(h.array())
            assertTrue(runCatching { PmArchive.inspect(file) }.isFailure)
        } finally {file.delete()}
    }
    @Test fun orderedOfflineRouteDoesNotBridgeMissingNodes(){
        val truck=NativeTruckProfile("Carreta",4.4,2.6,57.0,7,80,true,length=25.0,hazardous=false)
        val links=listOf("A" to "B","B" to "C").map { (a,b)->
            NativeGuidance.Link(a,NativeOfflineRouter.Edge(a,b,100.0,5.0,3.0,60.0,true,true),9,true,30.0,null,false,"all",unrestrictedAxleLoad=true)
        }
        val nodes=listOf("A","B","C").mapIndexed { i,id->NativeGuidance.Node(id,-19.0+i*0.001,-51.0) }.associateBy { it.id }
        val itinerary=NativeGuidance.planItinerary(listOf("A","B","C"),links,truck)!!
        assertEquals(2,NativeGuidance.itineraryGeometry(itinerary,nodes)?.size)
        assertNull(NativeGuidance.itineraryGeometry(itinerary,nodes-"B"))
        assertNull(NativeGuidance.planItinerary(listOf("A","C","B"),links,truck))
    }
}
