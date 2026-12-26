package com.gpscaminhoneiroseguro

import kotlin.math.*
import org.junit.Assert.*
import org.junit.Test

class CurveFilterTest {
    private val truck=NativeTruckProfile("Carreta",4.3,2.5,48.5,6,90,true,"Teste",18.5,0.15,false)
    private fun point(x:Double,y:Double)=RoadPoint(y/111320.0,x/111320.0)
    private fun arc(radius:Double)=(0..8).map {
        val angle=it*PI/16
        point(radius*cos(angle),radius*sin(angle))
    }
    private fun route(path:List<RoadPoint>):NativeRoute {
        val along=DoubleArray(path.size)
        for(i in 1..path.lastIndex)along[i]=along[i-1]+path[i].metersTo(path[i-1])
        val profile=truck.copy(turnRadius=13.0)
        return NativeRoute(listOf(TripStop("A",path.first()),TripStop("B",path.last())),path,along.last(),120.0,"Teste",
            TruckPlan(profile,emptyList(),along,0,false))
    }
    @Test fun optionalRadiusWarnsWithoutDroppingAnyRoute(){
        assertNull(CurveFilter.risk(arc(8.0),truck))
        val tight=route(arc(8.0))
        val wide=route(arc(30.0))
        val options=listOf(tight,wide,route(tight.path.reversed()))
        val results=CurveFilter.advise(options)
        assertEquals(options.map { it.path },results.map { it.path })
        assertEquals(listOf(true,false,true),results.map { it.caution!=null })
        assertTrue(CurveFilter.advise(listOf(tight)).single().caution!!.contains("Raio"))
        assertTrue(CurveFilter.advise(emptyList()).isEmpty())
        assertFalse(truck.copy(turnRadius=Double.NaN).valid())
        assertEquals(truck.sharedFields(),truck.copy(turnRadius=13.0).sharedFields())
    }
    @Test fun reversalAndSparseJunctionAreNotCertified(){
        val a=point(0.0,0.0)
        val b=point(100.0,0.0)
        assertEquals(CurveFilter.Risk.REVERSAL,CurveFilter.risk(listOf(a,b,b,a),truck))
        assertEquals(CurveFilter.Risk.UNRESOLVED,CurveFilter.risk(listOf(a,b,point(100.0,100.0)),truck.copy(turnRadius=13.0)))
        assertNull(CurveFilter.risk(listOf(a,b,point(200.0,0.0)),truck.copy(turnRadius=13.0)))
    }
    @Test fun preferFewerTightTurnsWithoutRemovingChoices() {
        val turn=route(listOf(point(0.0,0.0),point(100.0,0.0),point(100.0,100.0)))
        val clear=route(arc(40.0))
        val options=CurveFilter.advise(listOf(turn,clear.copy(seconds=138.0)))
        assertTrue(options.first().caution!!.contains("90°"))
        assertEquals(1,CurveFilter.preferredIndex(options))
        assertEquals(0,CurveFilter.preferredIndex(CurveFilter.advise(listOf(turn,clear.copy(seconds=139.0)))))
        assertEquals(0,CurveFilter.preferredIndex(CurveFilter.advise(listOf(turn,clear.copy(caution="Aviso")))))
        val folded=route(listOf(point(0.0,0.0),point(100.0,0.0),point(0.0,0.0)))
        val warned=CurveFilter.advise(listOf(folded,turn))
        assertEquals(2,warned.size)
        assertTrue(warned.first().caution!!.contains("180°"))
        assertEquals(1,CurveFilter.preferredIndex(warned))
    }
    @Test fun markEachBendOnlyNearTheActualJunction() {
        val line=listOf(point(0.0,0.0),point(500.0,0.0),point(500.0,100.0),point(600.0,100.0))
        val result=CurveFilter.advise(listOf(route(line))).single()
        assertEquals(listOf(1,2),result.bends.map { it.vertex })
        assertTrue(result.caution!!.contains("até o destino"))
        for(bend in result.bends) {
            val part=bend.segment(line)
            assertEquals(line[bend.vertex],part[1])
            assertEquals(32.0,part.first().metersTo(part[1]),0.1)
            assertEquals(32.0,part.last().metersTo(part[1]),0.1)
        }
    }
    @Test fun animationFollowsBendAndUsesShortestHeadingWithoutExtrapolation(){
        val route=route(arc(40.0))
        val a=FollowSample(route.path.first(),359.0,RouteCursor.at(route,0.0))
        val b=FollowSample(route.path.last(),1.0,RouteCursor.at(route,route.meters))
        val middle=a.between(b,0.5,route)
        assertEquals(0.0,middle.bearing,0.001)
        assertTrue(middle.point.metersTo(route.path[4])<0.2)
        assertEquals(a,a.between(b,-1.0,route))
        assertEquals(b,a.between(b,1.2,route))
    }
}
