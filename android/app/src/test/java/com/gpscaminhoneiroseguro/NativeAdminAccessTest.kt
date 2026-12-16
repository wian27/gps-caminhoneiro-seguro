package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class NativeAdminAccessTest {
    @Test fun permitsOnlyProductionAdminRoles() {
        assertTrue(NativeAdminAccess.isAllowed("master"))
        assertTrue(NativeAdminAccess.isAllowed("admin"))
        listOf(null,"","user","pending","Master","administrator").forEach {
            assertFalse(NativeAdminAccess.isAllowed(it))
        }
    }
}
