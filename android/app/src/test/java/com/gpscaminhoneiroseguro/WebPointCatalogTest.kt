package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class WebPointCatalogTest {
    @Test fun validatesPublicCoordinatesBeforeReplacingOfflineData() {
        val point="""{"lat":-13.8,"lng":-56.1,"codigo":"001"}"""
        assertTrue(WebPointCatalog.valid("radar","[$point]"))
        assertTrue(WebPointCatalog.valid("escape","""{"registros":[$point]}"""))
        for(raw in listOf("[]","<html>", "[$point,{}]", """[{"lat":-13,"lng":-56}]""",
            """[{"lat":0,"lng":0,"codigo":"001"}]"""))assertFalse(WebPointCatalog.valid("radar",raw))
    }
}
