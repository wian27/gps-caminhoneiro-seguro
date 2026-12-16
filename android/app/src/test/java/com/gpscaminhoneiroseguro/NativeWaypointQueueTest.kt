package com.gpscaminhoneiroseguro

import org.junit.Test
import org.junit.Assert.*

class NativeWaypointQueueTest {
    @Test fun skipStopsWithoutEndingTrip() {
        val q=NativeWaypointQueue(listOf("A","B"),"C")
        assertEquals("A",q.nextTarget)
        assertTrue(q.skipNext())
        assertEquals("B",q.nextTarget)
        assertTrue(q.skipNext())
        assertEquals("C",q.nextTarget)
        assertFalse(q.canSkip)
        assertFalse(q.skipNext())
        assertFalse(q.ended)
        assertTrue(q.arriveAtNext())
        assertTrue(q.ended)
    }
    @Test fun arrivalAdvancesOnlyOneStop() {
        val q=NativeWaypointQueue(listOf("A","B"),"C")
        assertTrue(q.arriveAtNext())
        assertEquals(listOf("B"),q.remainingStops)
        assertFalse(q.ended)
        q.endTrip()
        assertFalse(q.skipNext())
        assertFalse(q.arriveAtNext())
    }
}
