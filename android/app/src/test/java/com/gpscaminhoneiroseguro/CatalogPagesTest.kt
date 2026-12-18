package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class CatalogPagesTest {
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
