package com.gpscaminhoneiroseguro

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class RadarRoadTest {
    private fun at(n:Int,e:Int=0)=RoadPoint(-18.0+n/111320.0,-51.0+e/105873.0)
    private fun road(vararg points:RoadPoint)=RadarRoad(NativeRoute(
        listOf(TripStop("A",points.first()),TripStop("B",points.last())),points.toList(),3000.0,180.0,"map"))
    @Test fun dualCarriagewayWithMapOnlyTripAt88Meters() {
        val r=road(at(-900),at(1200))
        val here=r.locate(at(0),0.0,null)!!
        assertEquals(88f,r.ahead(here,at(88,3),0.0,1500)!!,0.5f)
        assertNull(r.ahead(here,at(88,-16),null,1500))
        assertNull(r.ahead(here,at(88,-2),180.0,1500))
        assertNull(r.ahead(here,at(-88),0.0,1500))
        assertNull(r.locate(at(0,-18),0.0,null))
        assertNull(r.locate(at(0),180.0,null))
        assertNull(r.locate(at(0),0.0,600.0))
        assertNotNull(r.locate(at(0),0.0,900.0))
    }
    @Test fun bendsUseDistanceAndTravelDirectionAtRadar() {
        val r=road(at(-100),at(0),at(0,500),at(-600,500))
        val origin=r.locate(at(-50),0.0,null)!!
        assertEquals(850f,r.ahead(origin,at(-300,500),180.0,1500)!!,3f)
        assertNull(r.ahead(origin,at(-300,500),0.0,1500))
        assertNull(r.ahead(origin,at(-300,500),180.0,700))
        assertNull(r.ahead(origin,at(50),null,1500))
    }
    @Test fun withoutTripRejectOtherCarriagewayOrOppositeBearing() {
        assertNull(RadarRoad.straight(88f,10f,0.0,null))
        assertNull(RadarRoad.straight(88f,1f,0.0,180.0))
        assertNotNull(RadarRoad.straight(88f,1f,358.0,1.0))
    }
    private fun record(id:String,n:Int,km:Int,sense:String)=RoadRecord("ws-radars",at(n),"GO",id,"",
        JSONObject().put("codigo",id).put("rodovia","BR-364").put("km",km).put("sentido",sense)
            .put("limite_pesado_kmh",80))
    @Test fun kilometerDirectionsUseSameHighwayAndState() {
        val a=record("a",0,30,"CRESCENTE")
        val b=record("b",2000,32,"DECRESCENTE")
        assertNull(RadarDirections(listOf(a,b.copy(uf="MS"))).heading(a))
        val alerts=NativeRadarCatalog.snapshot(listOf(a,b,record("both",3500,34,"CRESCENTE/DECRESCENTE"))).alerts
        assertEquals(0.0,alerts.getJSONObject(0).getDouble("travelHeading"),0.1)
        assertEquals(180.0,alerts.getJSONObject(1).getDouble("travelHeading"),0.1)
        assertFalse(alerts.getJSONObject(2).has("travelHeading"))
    }
    @Test fun speedOnlyFromUnambiguousOfficialMatch() {
        val a=record("a",0,30,"CRESCENTE")
        assertEquals(80,PointAutofill.truckLimit(listOf(a),at(2)))
        assertNull(PointAutofill.truckLimit(listOf(a),at(20)))
        assertNull(PointAutofill.truckLimit(listOf(a,a.copy(point=at(20))),at(2)))
    }
    @Test fun speedOfHeavyVehiclesWinsOverLightSpeedRoadNumbersAndMileage() {
        fun speed(s:String)=PointCommand.parse(s)?.speed
        assertEquals(80,speed("Radar na BR-163 km 72, 100 para carros e 80 para carreta"))
        assertEquals(60,speed("Radar fixo 90 km/h para leves e sessenta para veículos pesados"))
        assertEquals(70,speed("Cadastrar radar com limite de velocidade para caminhões de setenta"))
        assertEquals(90,speed("Radar, velocidade da carreta 90 km/h, carros 110"))
        assertEquals(80,speed("Radar de 80 na BR-158 no km 200"))
        assertNull(speed("Radar na BR-163 km 70"))
        assertNull(speed("Radar de 100 para veículos leves"))
        assertNull(speed("Radar de oitenta e cinco"))
        assertNull(speed("Radar de 80 para carreta e 60 para caminhões"))
    }
}
