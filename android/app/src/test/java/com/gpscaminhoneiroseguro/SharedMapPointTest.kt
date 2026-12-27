package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class SharedMapPointTest {
    @Test fun pinNotCamera() {
        val pt=RoadPoint(-12.1,-55.2)
        for(s in listOf("-12.1, -55.2","geo:0,0?q=-12.1,-55.2(Portaria)",
            "https://www.google.com/maps/place/A/@-14,-50,15z/data=!3d-12.1!4d-55.2",
            "https://maps.google.com/?q=-12.1%2C-55.2",
            "https://www.google.com/maps/dir/?api=1&origin=-20,-55&destination=-12.1,-55.2",
            "https://www.google.com/maps/dir/-20,-48/-12.1,-55.2/@-21,-50,8z")) assertEquals(s,pt,SharedMapPoint.resolve(s))
        assertEquals(pt,SharedMapPoint.resolve("Entrada https://maps.app.goo.gl/abc"){ "https://www.google.com/maps/search/-12.1,-55.2" })
    }
    @Test fun rejectUnclear() {
        for(s in listOf("https://www.google.com/maps/@-20,-50,12z","https://example.org/?q=-20,-50",
            "https://www.google.com/maps/dir/-20,-50/","geo:0,0?q=Place","52,10"))
            assertNull(SharedMapPoint.resolve(s))
        assertNull(SharedMapPoint.resolve("https://maps.app.goo.gl/test"){ "https://example.org/?q=-20,-50" })
    }
}
