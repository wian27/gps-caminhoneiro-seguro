package com.gpscaminhoneiroseguro
import org.junit.Test
import org.junit.Assert.*
class NativeCommunityGeoTest {
    @Test fun standardHash(){assertEquals("ezs42",NativeCommunityGeo.hash(42.6,-5.6,5))}
    @Test fun nearbyCovered(){val p=NativeCommunityGeo.prefixes(-16.68,-49.25,50);assertTrue(p.contains(NativeCommunityGeo.hash(-16.68,-49.25,4)));assertTrue(p.contains(NativeCommunityGeo.hash(-16.4,-49.25,4)));assertTrue(p.size<50)}
    @Test fun distance(){assertEquals(0.0,NativeCommunityGeo.distanceKm(-16.0,-49.0,-16.0,-49.0),0.001)}
}
