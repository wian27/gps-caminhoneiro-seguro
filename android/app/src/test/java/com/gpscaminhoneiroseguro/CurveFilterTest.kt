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
    private fun detourRoute(road:String="SP-320", rejoin:String=road, reverse:Boolean=false,
                            named:Boolean=true, exitType:Int=20):NativeRoute {
        val from=point(0.0,0.0)
        val exit=point(300.0,0.0)
        val roundabout=point(400.0,50.0)
        val join=point(500.0,0.0)
        val end=point(if(reverse)200.0 else 800.0,0.0)
        val base=route(listOf(from,exit,roundabout,join,end))
        val turns=listOf(TruckTurn(0,"Rodovia",1,roadRefs=setOf(road),namedRoad=true),
            TruckTurn(1,"Saída",exitType,namedRoad=named),
            TruckTurn(2,"Via de ligação",10,namedRoad=named),
            TruckTurn(3,"Volte à rodovia",27,roadRefs=setOf(rejoin),namedRoad=true),
            TruckTurn(4,"Destino",4))
        return base.copy(guidance=base.guidance!!.copy(legs=listOf(TruckLeg(0,4,turns))))
    }

    @Test fun identifiesSameDirectionHighwayReentryButDoesNotInventADirectRoute() {
        val detour=detourRoute()
        val direct=route(listOf(detour.path.first(),detour.path.last())).copy(seconds=130.0)
        assertEquals(1,CurveFilter.highwayDetours(detour))
        assertEquals(0,CurveFilter.highwayDetours(direct))
        assertEquals(1,CurveFilter.preferredIndex(listOf(detour,direct)))
        assertEquals(0,CurveFilter.preferredIndex(listOf(detour)))
        assertEquals(0,CurveFilter.preferredIndex(listOf(detour,direct.copy(routerWarning=true))))
        assertEquals(0,CurveFilter.preferredIndex(listOf(detour,direct.copy(curvePenalty=5))))
        assertEquals(0,CurveFilter.preferredIndex(listOf(detour,direct.copy(seconds=141.0))))
    }

    @Test fun doesNotConfuseNecessaryRoadChangesOrOppositeDirectionWithHighwayContinuity() {
        assertEquals(0,CurveFilter.highwayDetours(detourRoute(rejoin="SP-321")))
        assertEquals(0,CurveFilter.highwayDetours(detourRoute(reverse=true)))
        assertEquals(0,CurveFilter.highwayDetours(detourRoute(named=false,exitType=10)))
        val detour=detourRoute()
        val plan=detour.guidance!!
        val turns=plan.legs.single().turns
        val via=detour.copy(stops=listOf(detour.stops.first(),TripStop("Via",detour.path[2]),detour.stops.last()),
            guidance=plan.copy(legs=listOf(TruckLeg(0,2,turns.take(3)),
                TruckLeg(2,4,turns.drop(2)))))
        assertEquals(0,CurveFilter.highwayDetours(via))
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
    @Test fun gateReversalYieldsToLongerBypassInBothDirections() {
        val points=listOf(point(0.0,0.0),point(100.0,0.0),point(91.5,3.0))
        for(path in listOf(points,points.reversed())) {
            val routes=CurveFilter.advise(listOf(route(path),route(arc(40.0)).copy(seconds=215.0)))
            assertEquals(CurveFilter.Risk.REVERSAL,routes.first().bends.single().risk)
            assertEquals(1,CurveFilter.preferredIndex(routes))
            assertEquals(0,CurveFilter.preferredIndex(listOf(routes[0],routes[1].copy(routerWarning=true))))
        }
    }
}
