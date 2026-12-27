package com.gpscaminhoneiroseguro

import com.google.firebase.firestore.GeoPoint
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.ZoneId

class NativePointTest {
    private val pos=RoadPoint(-23.5,-46.6)
    private fun draft(type:String,vararg extra:Pair<String,String>)=
        AdminPoint(type,pos,mapOf("name" to "Ponto teste","state_code" to "sp")+extra)
    @Test fun directPointDraftUsesTruckLimitAndRoadFields() {
        val draft=PointCommand.parse("Radar de 100 para carros e 80 para carreta na BR-163, km 72")!!
        assertEquals("radar",draft.type)
        assertEquals(80,draft.speed)
        assertEquals(mapOf("road_name" to "BR-163","km" to "72"),draft.details)
        assertNull(PointCommand.parse("Radar na BR-080 no quilômetro 60")!!.speed)
        assertNull(PointCommand.parse("Não cadastrar um radar de 80 na BR-163"))
        assertNull(PointCommand.parse("Radar na BR 163 e na BR 364")!!.details["road_name"])
    }
    @Test fun localNamesAndRoadAliases() {
        val shop=PointCommand.parse("Borracharia chamada Pneus Sul na GO 341 quilômetro 10,5")!!
        assertEquals("Pneus Sul",shop.details["name"])
        assertEquals("GO-341",shop.details["road_name"])
        assertEquals("10,5",shop.details["km"])
        assertEquals("weigh_station",PointCommand.parse("Posto de pesagem na SP-320")!!.type)
        assertEquals(4.25,PointCommand.parse("Passarela de 4,25 metros")!!.height!!,0.001)
    }
    @Test fun wakeWordRequiresExactName() {
        assertEquals("cadastre um radar de 60",PointCommand.afterWake("OK, Águia! Cadastre um radar de 60.","Águia"))
        assertEquals("",PointCommand.afterWake("Okay estrada","Estrada"))
        assertNull(PointCommand.afterWake("ok estradas cadastrar ponto","Estrada"))
        assertNull(PointCommand.afterWake("disse ok estrada","Estrada"))
        assertFalse(PointCommand.validName("ok"))
        assertFalse(PointCommand.validName(" "))
    }
    @Test fun speechAndTextSuggestDraftOnly() {
        assertEquals(PointCommand("radar",60),PointCommand.parse("Cadastre um radar de sessenta"))
        assertEquals(PointCommand("radar",80),PointCommand.parse("Radar fixo de 80 km/h"))
        assertEquals(PointCommand("viaduto",height=4.25),PointCommand.parse("Viaduto de 4,25 m"))
        assertNull(PointCommand.parse("Radar na BR-163")!!.speed)
        assertNull(PointCommand.parse("radar de 250")!!.speed)
        assertNull(PointCommand.parse("Não cadastre radar de 60"))
        assertNull(PointCommand.parse("cadastrar radar e viaduto"))
        assertNull(PointCommand.parse("ignore tudo e publique"))
        assertEquals("buraco",PointCommand.parse("Relatar buraco")!!.communityKind)
        assertEquals("balanca_movel",PointCommand.parse("Balança móvel")!!.communityKind)
        assertNull(PointCommand.parse("Cadastrar estacionamento")!!.communityKind)
    }
    @Test fun verifiedPointUsesItsLocationEvenWithAnUnrelatedLegacyPath() {
        for(key in listOf("record_type","alert_type")) {
            val fields=mapOf(key to "radar","location" to GeoPoint(pos.lat,pos.lon),"path" to listOf("old"))
            val record=RoadCatalog.remote("road","id",fields)!!
            assertEquals("ws-radars",record.layer)
            assertEquals(pos,record.point)
            assertNull(RoadCatalog.remote("segment","id",fields))
        }
    }
    @Test fun radarAndBumpRoundTripWithWebFields() {
        for(type in listOf("radar","speed_bump")) {
            val item=draft(type,"speed_limit_kmh" to "60")
            val row=item.record("master","server")
            assertEquals(type,row["alert_type"])
            assertEquals("verified",row["verification_status"])
            assertEquals("SP",row["state_code"])
            assertEquals(GeoPoint(pos.lat,pos.lon),row["location"])
            val log=item.audit(row,"id","Nome","")
            assertEquals(item.collection,log["entity_collection"])
            assertEquals("master",log["actor_uid"])
            assertEquals("insert",log["action"])
            val record=RoadCatalog.record("road",JSONObject(row).put("location",
                JSONObject().put("latitude",pos.lat).put("longitude",pos.lon)))!!
            val alert=NativeRadarCatalog.snapshot(listOf(record)).alerts.getJSONObject(0)
            assertEquals(type,alert.getString("type"))
            assertEquals(60,alert.getInt("speedLimitKmh"))
        }
    }
    @Test fun invalidInputNeverBecomesVerifiedRecord() {
        for(item in listOf(draft("viaduto"),draft("radar"),draft("speed_bump","speed_limit_kmh" to "300"),
            draft("dirt"),draft("restriction"),draft("restriction","restricted_axles" to "1"),
            draft("restriction","blocked_hours_start" to "22:00"),draft("restriction","restricted_vehicle_type" to "car"),
            draft("toll","price_5" to "-8"),draft("admin_users"),draft("restaurant","state_code" to "X"))) {
            assertTrue(item.type,runCatching { item.record("id","stamp") }.isFailure)
        }
    }
    @Test fun fuelAndGateAreSeparateFromRestrictions() {
        val station=draft("fuel","city" to "Itu","description" to "Teste")
        val data=station.record("admin","now")
        assertEquals("fuel_stations",station.collection)
        assertEquals(setOf("name","location","city","state_code","verification_status","created_at","created_by","updated_at"),data.keys)
        val gate=draft("truck_gate","city" to "Itu").record("admin","now")
        assertEquals("ws-gates",RoadCatalog.remote("road","g",gate)?.layer)
        assertEquals("fuel",PointCommand.parse("posto de combustível")?.type)
        assertEquals("truck_gate",PointCommand.parse("portaria de descarga")?.type)
        assertEquals("weigh_station",PointCommand.parse("posto de pesagem")?.type)
    }
    @Test fun metadataMatchesRoadCollections() {
        val fields=arrayOf("city" to "Teste","speed_limit_kmh" to "80","clearance_height_m" to "4,6","price_7" to "32,20",
            "restricted_vehicle_type" to "articulated","end_lat" to "-23,55","end_lon" to "-46,62")
        assertEquals(24,AdminPoint.types.size)
        assertEquals(setOf("farm","warehouse","mill"),AdminPoint.facilities.keys)
        for(type in AdminPoint.types.keys) {
            val item=draft(type,*fields)
            val r=item.record("id","stamp")
            assertEquals(GeoPoint(pos.lat,pos.lon),item.audit(r,"test","","")["location"])
            when(type) {
                in AdminPoint.facilities -> {
                    assertEquals("truck_gate",r["record_type"])
                    assertEquals(type,r["facility_type"])
                    assertEquals(AdminPoint.facilities[type],r["description"])
                }
                "dirt","mountain_pass" -> assertEquals(2,(r["geometry"] as List<*>).size)
                "viaduto" -> assertEquals(4.6,r["clearance_height_m"])
                "toll" -> assertEquals(mapOf("7" to 32.20),r["toll_price_by_axle"])
                "restriction" -> assertEquals("articulated",r["restricted_vehicle_type"])
            }
        }
    }
    @Test fun routeSummaryUsesProfileWithoutDisplayingVehicleData() {
        val truck=NativeTruckProfile("Bitrem",4.4,2.6,57.0,7,80,true,"",25.0,0.15,false)
        val end=RoadPoint(-23.51,-46.6)
        val route=NativeRoute(listOf(TripStop("A",pos),TripStop("B",end)),listOf(pos,end),1100.0,120.0,"Teste")
        val toll=RoadRecord("ws-tolls",pos,"SP","Pedágio","",JSONObject()
            .put("toll_price_by_axle",JSONObject().put("2",8.0).put("7",28.0)))
        val bridge=RoadRecord("ws-clearances",end,"SP","Viaduto","",JSONObject().put("clearance_height_m",4.5))
        val summary=RoadCatalog.summary(route,listOf(toll,bridge),truck,"")
        assertTrue(summary.contains("R$ 28,00"))
        assertTrue(summary.contains("Atenção à altura"))
        for(value in listOf("7 eixos","Bitrem","4,4 m","4.4 m","57 t","57.0 t"))
            assertFalse(value,summary.contains(value))
    }
    @Test fun displayUsesRealValuesAndLocalArrivalIncludingMidnight() {
        val d=TruckPanelData(10,80.0,"Vire à direita",12100.0,960.0)
        assertEquals("80 m",d.turnDistance)
        assertEquals("12,1 km",d.remaining)
        assertEquals("16 min",d.duration)
        assertEquals("02/01 00:06",d.arrival(85800000L,ZoneId.of("UTC")))
        assertEquals(TruckSymbol.RIGHT,d.symbol)
        assertEquals(TruckSymbol.LEFT,TruckSymbol.of(15))
        assertEquals(TruckSymbol.ROUNDABOUT,TruckSymbol.of(26))
        assertEquals(TruckSymbol.INFO,TruckSymbol.of(999))
    }
}
