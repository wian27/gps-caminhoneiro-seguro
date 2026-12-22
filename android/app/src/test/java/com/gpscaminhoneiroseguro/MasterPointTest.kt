package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test
import org.json.JSONObject
import com.google.firebase.firestore.GeoPoint

class MasterPointTest {
    private fun original()=JSONObject().put("latitude",-18.0).put("longitude",-51.0)
        .put("uf","GO").put("codigo","A").put("rodovia","BR-364").put("limite_pesado_kmh",60)

    @Test fun onlyMasterManagesPermanentRecords() {
        assertTrue(NativeAdminAccess.isMaster("master"))
        for(role in listOf(null,"admin","Master","user",""))assertFalse(NativeAdminAccess.isMaster(role))
        assertNull(MasterTarget.forRecord("reports",null,"uid",null))
        assertNull(MasterTarget.forRecord("road",null,"other/doc",null))
        for(source in RoadCatalog.sources.keys)assertTrue(RoadCatalog.record(source,original().put("id","a"))!!.target!!.imported)
    }
    @Test fun importedChangesKeepOriginalKeyAndPropagateToAlerts() {
        val item=MasterChange(RoadCatalog.record("radar",original())!!)
        assertEquals("radar%3Aprf%3AGO%3ABR-364%3AA",item.target.id)
        assertTrue(item.target.current(false,null))
        assertFalse(item.target.current(true,null))
        val patch=item.update(item.fields+mapOf("latitude" to "-18,01","speed_limit_kmh" to "80"),"now")
        val edited=RoadCatalog.record("radar",original(),mapOf(item.target.id to JSONObject(patch)))!!
        assertEquals(item.target.id,edited.target!!.id)
        assertEquals(-18.01,edited.point.lat,1e-8)
        assertEquals(80,NativeRadarCatalog.snapshot(listOf(edited)).alerts.getJSONObject(0).getInt("speedLimitKmh"))
        assertNull(RoadCatalog.record("radar",original(),mapOf(item.target.id to JSONObject(item.removal("now")))))
        assertThrows(IllegalArgumentException::class.java){item.update(item.fields+("speed_limit_kmh" to "250"),"now")}
    }
    @Test fun firestoreChangesPreserveUnrelatedFieldsAndAudit() {
        for((source,collection) in mapOf("road" to "road_restrictions","clearance" to "road_clearances",
            "segment" to "road_segments","fuel" to "fuel_stations")) {
            val item=MasterChange(RoadCatalog.record(source,original().put("id","a").put("clearance_height_m",4.5))!!)
            assertEquals(collection,item.target.collection)
            assertFalse(item.target.current(false,null))
            val values=item.fields+("name" to "Ponto novo")
            val patch=item.update(values,"now")
            assertEquals("Ponto novo",patch["name"])
            assertFalse("created_by" in patch || "geometry" in patch)
            assertEquals("update",item.audit(values,"uid","a","b","now")["action"])
            assertEquals("delete",item.audit(null,"uid","a","b","now")["action"])
            if(source=="segment") {
                val line=listOf(GeoPoint(-18.0,-51.0),GeoPoint(-18.1,-51.1),GeoPoint(-18.2,-51.2))
                val changed=item.update(values+("latitude" to "-18.01"),"now",mapOf("geometry" to line))
                assertEquals(listOf(GeoPoint(-18.01,-51.0))+line.drop(1),changed["geometry"])
            }
        }
    }

    @Test fun importedAndRegisteredCamerasWithSameCodeAreIndependent() {
        val imported=RoadCatalog.record("radar",original())!!
        val other=RoadCatalog.record("radar",original().put("rodovia","BR-158"))!!
        val manual=RoadCatalog.record("road",original().put("id","A").put("alert_type","radar"))!!
        NativeRadarCatalog.update(listOf(imported,other,manual))
        assertEquals(3,NativeRadarCatalog.latest!!.alerts.length())
        NativeRoadCatalog.confirmRemoval(imported)
        val items=NativeRadarCatalog.latest!!.alerts
        assertEquals(2,items.length())
        assertEquals(NativeRadarCatalog.id(other),items.getJSONObject(0).getString("id"))
        assertEquals(NativeRadarCatalog.id(manual),items.getJSONObject(1).getString("id"))
        NativeRoadCatalog.confirmRemoval(manual)
        assertEquals(1,NativeRadarCatalog.latest!!.alerts.length())
        NativeRoadCatalog.confirmRemoval(other)
        assertEquals(0,NativeRadarCatalog.latest!!.alerts.length())
    }

    @Test fun distinguishDeletionFromEditAndFromMissingPermission() {
        val row=RoadCatalog.record("radar",original())!!
        val target=row.target!!
        assertTrue(target.failure(true,"PERMISSION_DENIED").contains("excluir"))
        assertFalse(target.failure(true,"PERMISSION_DENIED").contains("salvar"))
        assertTrue(target.failure(true,"PERMISSION_DENIED","SEM_MASTER").contains("não tem"))
        assertTrue(target.failure(true,"PERMISSION_DENIED","LEITURA").contains("leitura"))
        assertTrue(target.failure(true,"PERMISSION_DENIED","GRAVACAO").contains("admin_audit_logs"))
        assertTrue(target.failure(true,"PERMISSION_DENIED").contains("catalog_point_overrides"))
        assertTrue(target.failure(false,"UNAVAILABLE").contains("salvar"))
        assertFalse(target.failure(true,"UNAVAILABLE").contains("Master"))
        assertEquals("radar",MasterChange(row).audit(null,"m","","","now")["record_type"])
    }
}
