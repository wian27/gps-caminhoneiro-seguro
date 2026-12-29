package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class ExternalRouteImportTest {
    private fun point(lat:Double,lon:Double)=SharedTarget.Coordinates(RoadPoint(lat,lon))
    @Test fun googleQueryPreservesOrderAndCoordinates() {
        val route=SharedMapPoint.resolveRoute("https://www.google.com/maps/dir/?api=1&origin=-20,-50&destination=-23.5,-46.6&waypoints=-21,-49%7C-22,-48&travelmode=walking")!!
        assertEquals(point(-20.0,-50.0),route.origin)
        assertEquals(listOf(point(-21.0,-49.0),point(-22.0,-48.0)),route.stops)
        assertEquals(point(-23.5,-46.6),route.destination)
    }
    @Test fun googlePathWithMixedNamesAndCoordinates() {
        val route=SharedMapPoint.resolveRoute("https://www.google.com/maps/dir/Goi%C3%A2nia,+GO/-17.2,-51.0/Rio+Verde,+GO/@-17.5,-50,8z")!!
        assertEquals(SharedTarget.Address("Goiânia, GO"),route.origin)
        assertEquals(listOf(point(-17.2,-51.0)),route.stops)
        assertEquals(SharedTarget.Address("Rio Verde, GO"),route.destination)
        val gps=SharedMapPoint.resolveRoute("https://www.google.com/maps/dir//-17.2,-51.0/")!!
        assertNull(gps.origin)
        assertEquals(point(-17.2,-51.0),gps.destination)
    }
    @Test fun shortGoogleLinkFollowsOnlyRecognizedHosts() {
        val text="Localização: https://maps.app.goo.gl/Abc"
        val r=SharedMapPoint.resolveRoute(text) {
            assertEquals("maps.app.goo.gl",it.host)
            "https://www.google.com/maps/dir/?api=1&origin=Minha+localiza%C3%A7%C3%A3o&destination=-12.1,-55.2"
        }!!
        assertNull(r.origin)
        assertEquals(point(-12.1,-55.2),r.destination)
        var count=0
        assertNull(SharedMapPoint.resolveRoute(text) { count++;"https://not-a-map.example/ul?ll=-20,-50" })
        assertEquals(1,count)
    }
    @Test fun wazeGeoAndAddresses() {
        for(s in listOf("https://waze.com/ul?ll=-20,-50&navigate=yes","https://ul.waze.com/ul?ll=-20%2C-50",
            "waze://?ll=-20,-50","geo:0,0?q=-20,-50(Entrada)","google.navigation:q=-20,-50"))
            assertEquals(s,point(-20.0,-50.0),SharedMapPoint.resolveRoute(s)?.destination)
        assertEquals(SharedTarget.Address("Rua Brasil, 123, Goiânia"),SharedMapPoint.resolveRoute("Rua Brasil, 123, Goiânia")?.destination)
        assertEquals(SharedTarget.Address("Rua Brasil, 123"),SharedMapPoint.resolveRoute("https://waze.com/ul?q=Rua+Brasil%2C+123")?.destination)
        assertEquals(SharedTarget.Address("Campinas, SP"),SharedMapPoint.resolveRoute("geo:0,0?q=Campinas%2C+SP")?.destination)
    }
    @Test fun ownSharedRouteAndGooglePin() {
        val route=SharedMapPoint.resolveRoute("https://wian27.github.io/gps-caminhoneiro-seguro/?origem=Goi%C3%A2nia+-+GO&destino=Jata%C3%AD+-+GO")!!
        assertEquals(SharedTarget.Address("Goiânia - GO"),route.origin)
        assertEquals(SharedTarget.Address("Jataí - GO"),route.destination)
        assertEquals(point(-12.1,-55.2),SharedMapPoint.resolveRoute("https://www.google.com/maps/place/X/@-20,-50,8z/data=!3d-12.1!4d-55.2")?.destination)
    }
    @Test fun exactPlacePinTakesPriorityOverTextQuery() {
        val route=SharedMapPoint.resolveRoute("https://www.google.com/maps/place/Empresa/@-20,-50,8z/data=!3d-20.8222999!4d-49.3571914?q=BR-153")!!
        assertEquals(point(-20.8222999,-49.3571914),route.destination)
    }
    @Test fun rejectsAmbiguousMalformedOrUnsupportedInputs() {
        val many=List(11) { "-20,-50" }.joinToString("%7C")
        val bad=listOf(
            "https://www.google.com/maps/@-20,-50,8z","https://www.google.com/maps/dir/-20,-50/",
            "https://evil.example/?destination=-20,-50","https://www.google.com.evil.example/maps?q=-20,-50",
            "https://user@maps.google.com/maps?q=-20,-50","geo:0,0","52,10",
            "https://waze.com/ul?ll=invalid", "https://www.google.com/maps/dir/?destination=-20,-50&destination=-21,-49",
            "https://www.google.com/maps/dir/?destination=-20,-50&waypoints=$many",
            "https://www.google.com/maps/dir/?origin=-20,-50&waypoints=-21,-49",
            "https://maps.google.com/?q=-20,-50 https://maps.google.com/?q=-21,-49")
        for(s in bad)assertNull(s,SharedMapPoint.resolveRoute(s))
    }
    @Test fun importedCoordinatesAreNotReplacedByCityCenters() {
        val city=NativeCityIndex.City("1","Goiânia","GO")
        val a=RoadPoint(-16.60,-49.21);val b=RoadPoint(-16.61,-49.22);val c=RoadPoint(-16.62,-49.23)
        val route=TripItinerary(false,city,listOf(city),city,c,true,a,listOf(b))
        assertNull(route.problem())
        assertEquals(listOf(a,b,c),route.routeStops(mapOf("1" to RoadPoint(-16.6,-49.2))).map { it.point })
        assertNotNull(route.copy(stopPoints=listOf(a)).problem())
        assertNull(route.copy(gps=true,origin=null,originPoint=null).problem())
        assertEquals(listOf(b,c),route.copy(gps=true,origin=null,originPoint=null)
            .routeStops(emptyMap()).map { it.point })
    }
}
