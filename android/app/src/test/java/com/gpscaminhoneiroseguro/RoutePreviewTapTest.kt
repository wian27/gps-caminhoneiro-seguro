package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class RoutePreviewTapTest {
    @Test fun switchesBothDirections() {
        assertEquals(1,RoutePreviewTap.pick(0,2,false,listOf(1)))
        assertEquals(0,RoutePreviewTap.pick(1,2,false,listOf(0)))
    }
    @Test fun overlapDoesNotSwitchUnexpectedly() {
        assertNull(RoutePreviewTap.pick(0,2,true,listOf(1)))
        assertNull(RoutePreviewTap.pick(0,3,false,listOf(1,2)))
        assertEquals(1,RoutePreviewTap.pick(0,2,false,listOf(1,1)))
    }
    @Test fun ignoresMissingOrInvalidRoutes() {
        assertNull(RoutePreviewTap.pick(0,1,false,listOf(1)))
        assertNull(RoutePreviewTap.pick(0,2,false,emptyList()))
        assertNull(RoutePreviewTap.pick(0,2,false,listOf(5)))
    }
}
