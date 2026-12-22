package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class CatalogPagesTest {
    @Test fun confirmedInsertSurvivesAnOlderReadAndKeepsServerVersion() {
        val memory=CatalogMemory<String>()
        memory.merge("road",mapOf("a" to "old"),true,1)
        memory.insert("road","b","published",3)
        val after=memory.merge("road",mapOf("a" to "old"),true,2)
        assertEquals(mapOf("a" to "old","b" to "published"),after)
        memory.merge("road",mapOf("b" to "server"),true,4)
        memory.insert("road","b","published",5)
        assertEquals("server",memory.merge("road",emptyMap(),false,6)["b"])
        assertTrue(memory.merge("road",emptyMap(),true,7).isEmpty())
    }

    @Test fun partialRefreshKeepsRadarsUntilServerConfirmsRemoval() {
        val memory=CatalogMemory<Int>()
        memory.merge("road",mapOf("r" to 80),true,1)
        assertEquals(80,memory.merge("road",emptyMap(),false,2)["r"])
        assertEquals(60,memory.merge("road",mapOf("r" to 60),true,4)["r"])
        assertEquals(60,memory.merge("road",mapOf("r" to 80),true,3)["r"])
        assertTrue(memory.merge("road",emptyMap(),true,5).isEmpty())
        assertTrue(memory.merge("edits",emptyMap(),false,6).isEmpty())
    }

    @Test fun failuresDistinguishAccessTimeoutAndService() {
        assertTrue(catalogFailure("PERMISSION_DENIED",false).contains("negou acesso"))
        assertEquals(catalogFailure(null,true),catalogFailure("DEADLINE_EXCEEDED",false))
        assertTrue(catalogFailure("UNAVAILABLE",false).contains("conexão"))
        assertFalse(catalogFailure(null,false).contains("conexão"))
    }
    @Test fun fullPageRequiresAnotherConfirmedPage() {
        for(count in listOf(0,1,499,500,501,1000,1001)) {
            val pages=CatalogPages<Int>()
            val rows=(0 until count).toList()
            var offset=0
            while(pages.append(rows.drop(offset).take(500),true)) {
                assertFalse(pages.complete)
                offset+=500
            }
            assertTrue(pages.complete)
            assertEquals(rows,pages.documents)
        }
    }

    @Test fun unconfirmedPageIsForDisplayOnly() {
        val pages=CatalogPages<Int>()
        assertTrue(pages.append((0..499).toList(),true))
        assertFalse(pages.complete)
        assertFalse(pages.append(listOf(500),false))
        assertFalse(pages.complete)
        assertEquals(501,pages.documents.size)
    }
}
