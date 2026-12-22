package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class VehicleSyncTest {
    private val truck=NativeTruckProfile("Carreta",4.3,2.5,48.5,6,90,true,"Frota",18.5).sharedFields()
    private val prefs=mapOf("whatsapp_police_alerts_opt_in" to true,
        "whatsapp_preference_updated_at" to 42L,"radar_audio_enabled" to false)

    @Test fun comparesOnlySharedFieldsExceptWhenReconfirming() {
        val web=truck+prefs+mapOf("axles" to 6L,"speed_limit_kmh" to 90.0)
        assertTrue(VehicleSync.same(web,truck))
        assertFalse(VehicleSync.same(web,truck,true))
        assertFalse(VehicleSync.same(web,web+("pbtc_t" to 40.0)))
        assertFalse(VehicleSync.same(web,web-"length_m"))
        assertTrue(VehicleSync.same(web,web+("radar_audio_enabled" to true),true))
        assertFalse(VehicleSync.same(web,web+("whatsapp_police_alerts_opt_in" to false),true))
        assertFalse(VehicleSync.same(web,web+("whatsapp_business_number" to "different"),true))
    }
    @Test fun preferencesAreNotATruck() {
        assertFalse(VehicleSync.hasTruck(prefs))
        assertTrue(VehicleSync.hasTruck(truck))
        assertTrue(VehicleSync.canReconfirm(prefs))
        assertFalse(VehicleSync.canReconfirm(truck))
        assertFalse(VehicleSync.canReconfirm(prefs-"whatsapp_police_alerts_opt_in"))
    }
    @Test fun keepsUnitsAndNeverConvertsSixAxlesToSixty() {
        assertEquals("6",VehicleSync.value(6.0,true))
        assertEquals("90",VehicleSync.value(90L,true))
        assertEquals("48.5",VehicleSync.value("48,5"))
        assertEquals("",VehicleSync.value("6,5",true))
        assertEquals("",VehicleSync.value(Double.NaN))
        assertNotEquals(VehicleSync.failure("PERMISSION_DENIED"),VehicleSync.failure("UNAVAILABLE"))
    }
}
