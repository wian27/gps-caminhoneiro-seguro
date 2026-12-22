package com.gpscaminhoneiroseguro

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class TripBriefTest {
    private val profile=NativeTruckProfile("Carreta",4.3,2.5,48.5,6,90,true,"Teste",18.5,0.15,false)
    private fun point(x:Int,y:Int=0)=RoadPoint(y/111320.0,x/111320.0)
    private val path=listOf(point(0),point(1000),point(1000,800),point(0,800))
    private val route=NativeRoute(listOf(TripStop("A",path.first()),TripStop("B",path.last())),path,2800.0,180.0,"Teste")
    private fun base(name:String,p:RoadPoint)=RoadRecord("ws-police",p,"GO",name,"",JSONObject())
    private fun booth(x:Int,v:Double?,direction:String="ambos")=RoadRecord("ws-tolls",point(x),"GO","Praça","",
        JSONObject().put("sentido",direction).put("toll_price_by_axle",JSONObject().put("6",v).put("5",1)))
    @Test fun basesAreInRoadOrderAndPassedBasesDoNotReturn() {
        val a=base("Primeira",point(900,35))
        val b=base("Segunda",point(0,800))
        val brief=TripBrief.build(route,listOf(b,a,a,base("Outra",point(200,310))),profile)
        assertTrue(brief.police().contains("2 bases policiais"))
        assertTrue(brief.police().contains("Primeira, a 899 m"))
        assertTrue(brief.voice(1000.0)!!.contains("Segunda, a 1,8 quilômetros"))
        assertTrue(brief.police(3000.0).contains("Nenhuma"))
    }
    @Test fun usesAxleTariffsAndRejectsPartialTotals() {
        val a=booth(200,64.80)
        val b=booth(700,12.90)
        fun text(rows:List<RoadRecord>,p:NativeTruckProfile?=profile)=TripBrief.build(route,rows,p).tollText
        assertTrue(text(listOf(a,b)).contains("77,70"))
        assertTrue(text(listOf(a,b),profile.copy(axles=5)).contains("2,00"))
        val missing="Dados insuficientes para calcular pedágios"
        assertEquals(missing,text(listOf(a,booth(800,null))))
        assertEquals(missing,text(listOf(a),null))
        assertEquals(missing,text(emptyList()))
        assertEquals(missing,text(listOf(booth(300,20.0,"pista externa"))))
        assertEquals(missing,text(listOf(a),profile.copy(axles=9)))
        assertTrue(text(listOf(a,booth(500,10.0,"Oeste"))).contains("64,80"))
        a.row.put("tariff_effective_at","2100-01-01")
        assertEquals(missing,text(listOf(a)))
    }
    @Test fun oneTollPerActualPassage(){
        val thereAndBack=route.copy(path=listOf(point(0),point(500),point(1000),point(500),point(0)))
        val info=TripBrief.build(thereAndBack,listOf(booth(500,12.50)),profile)
        assertEquals(2,info.tolls.size)
        assertTrue(info.tollText.contains("25,00"))
    }
}
