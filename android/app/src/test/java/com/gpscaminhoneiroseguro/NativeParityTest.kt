package com.gpscaminhoneiroseguro

import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class NativeParityTest {
    private val truck=NativeTruckProfile("Bitrem",4.4,2.6,57.0,7,80,true,"Azul",25.0,0.25)
    private val a=RoadPoint(-25.4195,-49.2719)
    private val b=RoadPoint(-25.5161,-48.5225)
    private val stops=listOf(TripStop("Curitiba",a),TripStop("Paranaguá",b))
    private val route=NativeRoute(stops,listOf(a,b),91000.0,4300.0,"OSRM")
    @Test fun webProfileUsesSharedFieldsOnly() {
        val fields=truck.sharedFields()
        assertEquals("articulated",fields["vehicle_type"])
        assertEquals(0.25,fields["safety_margin_m"])
        assertEquals(57.0,fields["pbtc_t"])
        assertEquals(setOf("name","height_m","width_m","length_m","axles","safety_margin_m","pbtc_t","vehicle_type","speed_limit_kmh"),fields.keys)
        assertFalse(truck.copy(length=null).sharedFields().containsKey("length_m"))
        assertEquals("rigid",truck.copy(kind="Caminhão rígido").webType)
        assertFalse(truck.copy(margin=Double.NaN).valid())
        assertTrue(runCatching { truck.copy(axles=10).sharedFields() }.isFailure)
    }
    @Test fun safetyMarginIsUsedByRouterAndMap() {
        val e=NativeOfflineRouter.Edge("a","b",100.0,4.6,3.0,60.0,true,true)
        val links=listOf(NativeGuidance.Link("id",e,9,true))
        assertNull(NativeGuidance.plan("a","b",links,truck))
        assertNotNull(NativeGuidance.plan("a","b",links,truck.copy(margin=0.15)))
        val r=RoadCatalog.record("clearance",JSONObject().put("latitude",a.lat).put("longitude",a.lon).put("clearance_height_m",4.6))!!
        assertNotNull(r.conflict(truck))
        assertNull(r.conflict(truck.copy(margin=0.15)))
    }
    @Test fun municipalCoordinatesMatchAllCodes() {
        val rows=JSONArray(File("../../dados/municipios.json").readText())
        val points=File("src/main/assets/municipios-coordenadas.csv").readLines().associate {
            val (code,lat,lon)=it.split(',')
            code to RoadPoint(lat.toDouble(),lon.toDouble())
        }
        assertEquals(rows.length(),points.size)
        for(i in 0 until rows.length()) {
            val p=points.getValue(rows.getJSONObject(i).getString("codigo_ibge"))
            assertTrue(p.lat in -35.0..6.0 && p.lon in -75.0..-28.0)
        }
    }
    @Test fun orderedRequestAndRoundTrip() {
        val via=TripStop("Parada",RoadPoint(-25.48,-49.0))
        val url=NativeRoute.routeUrl(listOf(stops.first(),via,stops.last()))
        assertTrue(url.contains("-49.271900,-25.419500;-49.000000,-25.480000;-48.522500,-25.516100"))
        assertFalse(url.contains("Curitiba"))
        assertEquals(route,NativeRoute.decode(route.encode()))
        val offline=route.copy(seconds=null)
        assertEquals(offline,NativeRoute.decode(offline.encode()))
        assertTrue(runCatching { NativeRoute.routeUrl(stops+stops.last()) }.isFailure)
    }
    @Test fun invalidGeometryOrMissingLegDoesNotProduceRoute() {
        val sample="""{"code":"Ok","routes":[{"legs":[{}],"distance":91000,"duration":4300,"geometry":{"type":"LineString","coordinates":[[-49,-25],[-48,-26]]}}]}"""
        assertEquals(RoadPoint(-25.0,-49.0),NativeRoute.parseOsrm(sample,stops).single().path.first())
        assertTrue(NativeRoute.parseOsrm(sample,stops+stops.first()).isEmpty())
        assertTrue(NativeRoute.parseOsrm(sample.replace("-26","-91"),stops).isEmpty())
        assertTrue(NativeRoute.parseOsrm("""{"code":"NoRoute"}""",stops).isEmpty())
    }
    @Test fun matchesSegmentInteriorAndRejectsDistantPoints() {
        val index=RouteVicinity(listOf(a,a,b))
        assertTrue(index.near(RoadPoint((a.lat+b.lat)/2,(a.lon+b.lon)/2)))
        assertFalse(index.near(RoadPoint(a.lat+0.01,a.lon)))
    }
    @Test fun realCatalogsAndWebCorrections() {
        val rows=RoadCatalog.sources.flatMap { (source,files) ->
            files.flatMap { f ->
                val raw=File("../../dados/$f.json").readText()
                RoadCatalog.rows(source,raw).mapNotNull { RoadCatalog.record(source,it) }
            }
        }
        assertTrue(rows.count { it.layer=="ws-radars" }>2000)
        assertTrue(rows.count { it.layer=="ws-anp" }>950)
        assertTrue(rows.none { it.row.optString("toll_mode")=="validator" })
        assertTrue(rows.any { it.layer=="ws-weigh" })
        val r=rows.first { it.layer=="ws-radars" }
        val key=RoadCatalog.key("radar",r.row,r.point)
        assertTrue(key.startsWith("radar%3Aprf%3A"))
        assertNull(RoadCatalog.record("radar",r.row,mapOf(key to JSONObject().put("removed",true))))
        val patch=JSONObject().put("patch",JSONObject().put("latitude",-19).put("longitude",-51))
        assertEquals(RoadPoint(-19.0,-51.0),RoadCatalog.record("radar",r.row,mapOf(key to patch))?.point)
    }
    @Test fun tollEstimateIsPartialWhenPriceMissing() {
        val row=JSONObject().put("latitude",a.lat).put("longitude",a.lon)
        val toll=RoadCatalog.record("pedagio",row)!!
        val priced=RoadCatalog.record("pedagio",JSONObject(row.toString()).put("toll_price_by_axle",JSONObject().put("7",64.8)))!!
        assertEquals(64.8,priced.tariff(7)!!,0.0001)
        assertNull(priced.tariff(8))
        assertTrue(RoadCatalog.summary(route,listOf(toll,priced),truck,"").contains("parcial"))
        assertNull(RoadCatalog.record("pedagio",row.put("toll_mode","validator")))
    }
}
