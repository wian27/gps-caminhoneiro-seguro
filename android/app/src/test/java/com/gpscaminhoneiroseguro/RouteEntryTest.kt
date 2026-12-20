package com.gpscaminhoneiroseguro

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class RouteEntryTest {
    private fun at(meters:Int)=RoadPoint(-18.0+meters/111100.0,-51.0)
    private fun fix(meters:Int,time:Long=1000L)=TruckFix(at(meters),0.0,28.0/3.6,6.0,time)
    private val truck=NativeTruckProfile("Bitrem",4.4,2.6,57.0,7,80,true,"Teste",25.0,0.15,false)
    private val path=listOf(0,300,3000,3300,3500).map(::at)
    private val turns=listOf(TruckTurn(0,"Siga",1),TruckTurn(1,"Anterior",10),TruckTurn(2,"Vire à direita.",10),
        TruckTurn(3,"Vire à esquerda.",15),TruckTurn(4,"Chegada",4))
    private val plan=TruckPlan(truck,listOf(TruckLeg(0,4,turns)),doubleArrayOf(0.0,300.0,3000.0,3300.0,3500.0),0,false)
    private val route=NativeRoute(listOf(TripStop("A",path.first()),TripStop("B",path.last())),path,3500.0,350.0,"test",plan)

    @Test fun startWhileMovingUsesRemainingRoadAndSpeaksEachBandOnce() {
        val nav=TruckNavigator(route)
        val start=nav.update(fix(2600),1000)
        assertEquals("400 m",start.panel!!.turnDistance)
        assertEquals("Em 400 metros. Vire à direita.",start.voice)
        assertEquals("900 m",nav.estimate(1000).distance)
        nav.confirmVoice(start)
        assertNull(nav.update(fix(2610,2000),2000).voice)
        val next=nav.update(fix(2920,16000),16000)
        assertEquals("Em 80 metros. Vire à direita.",next.voice)
        val left=nav.update(fix(3020,19000),19000)
        assertEquals("Em 280 metros. Vire à esquerda.",left.voice)
        assertEquals(TruckSymbol.LEFT,left.panel!!.symbol)
    }

    @Test fun firstFixCanAlsoBeParkedButJitterDoesNotEraseMoreRoad() {
        val nav=TruckNavigator(route)
        val start=nav.update(fix(1300).copy(speed=0.0,heading=null),1000)
        assertEquals("Em 1,7 quilômetros. Vire à direita.",start.voice)
        assertEquals("1,7 km",start.panel!!.turnDistance)
        val cursor=nav.cursor!!
        assertEquals(1300.0,cursor.meters,0.01)
        nav.update(fix(1309,2000).copy(speed=0.0,heading=null),2000)
        assertSame(cursor,nav.cursor)
        nav.update(fix(1296,3000),3000)
        assertSame(cursor,nav.cursor)
        nav.update(fix(1400,4000).copy(accuracy=90.0),4000)
        assertSame(cursor,nav.cursor)
    }

    @Test fun wrongWayStaleAndAmbiguousFixesDoNotStartOrTrim() {
        val nav=TruckNavigator(route)
        assertNull(nav.update(fix(2600),6200).voice)
        assertNull(nav.update(fix(2600,7000).copy(heading=180.0),7000).panel)
        assertNull(nav.update(fix(2600,8000).copy(speed=0.0,heading=null),8000).voice)
        assertNull(nav.cursor)
        val loop=route.copy(path=listOf(at(0),at(1000),at(0),at(1000),at(1500)),
            guidance=plan.copy(distances=doubleArrayOf(0.0,1000.0,2000.0,3000.0,3500.0)))
        val ambiguous=TruckNavigator(loop)
        assertNull(ambiguous.update(fix(650),1000).panel)
        assertNull(ambiguous.cursor)
    }

    @Test fun neverJumpOverAPendingStop() {
        val stop=TripStop("Parada",path[1])
        val legs=listOf(TruckLeg(0,1,turns.take(2)),TruckLeg(1,4,turns.drop(1)))
        val nav=TruckNavigator(route.copy(stops=listOf(route.stops.first(),stop,route.stops.last()),guidance=plan.copy(legs=legs)))
        for(t in 1000L..3000L step 1000L) {
            val update=nav.update(fix(2600,t),t)
            assertNull(update.voice)
            assertEquals(t==3000L,update.reroute)
        }
        assertNull(nav.cursor)
        assertEquals(stop,nav.remaining(at(2600))[1])
    }

    @Test fun reviewUsesRemainingGeometryAndApproachTime() {
        val remainder=RouteCursor.at(route,2600.0).remainingForReview(route)
        assertEquals(90.0,remainder.seconds!!,0.01)
        val bridge=RoadRecord("ws-clearances",at(300),"GO","Ponte","",JSONObject().put("max_height_m",3.0))
        assertNull(TruckSafety.conflict(remainder,listOf(bridge),1000))
        assertNotNull(TruckSafety.conflict(remainder,listOf(bridge.copy(point=at(2900))),1000))
        assertEquals(5,route.path.size)
    }

    @Test fun projectionAndChunkBoundariesKeepTheLineContinuousUntilArrival() {
        val points=(0..310).map { at(it*10) }
        val long=route.copy(path=points,guidance=plan.copy(distances=DoubleArray(points.size){it*10.0}))
        for(m in listOf(0,1,1279,1280,1281,2559,2560,3099)) {
            val cursor=RouteCursor.at(long,m.toDouble())
            val boundary=cursor.boundary(points)
            val front=cursor.pathUntil(points,boundary)
            assertTrue(front.size in 2..129)
            assertEquals(0.0,front.first().metersTo(at(m)),0.01)
            assertEquals(points[boundary],front.last())
            assertEquals(listOf(cursor.point)+points.drop(cursor.segment+1),front+points.drop(boundary+1))
        }
        val finish=RouteCursor.at(long,3100.0)
        assertTrue(finish.pathUntil(points,finish.boundary(points)).isEmpty())
    }
}
