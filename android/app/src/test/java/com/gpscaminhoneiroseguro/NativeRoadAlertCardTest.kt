package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test
class NativeRoadAlertCardTest {
    @Test fun expiresAndRejectsFutureEvents(){
        val a=NativeRoadAlertCard("1","Radar","100m",1000)
        assertFalse(a.activeAt(999))
        assertTrue(a.activeAt(1000))
        assertTrue(a.activeAt(10999))
        assertFalse(a.activeAt(11000))
    }
    @Test fun duplicateDoesNotExtendAndCriticalWins(){
        val a=NativeRoadAlertCard("1","Radar","100m",1000)
        val repeated=a.copy(shownAtMs=2000)
        assertEquals(a,NativeRoadAlertCard.choose(a,repeated,2000))
        val critical=NativeRoadAlertCard("2","Atenção","Restrição",2000,true)
        assertEquals(critical,NativeRoadAlertCard.choose(a,critical,2000))
        assertEquals(critical,NativeRoadAlertCard.choose(critical,a.copy(shownAtMs=3000),3000))
        assertEquals(a,NativeRoadAlertCard.choose(critical,a,13000))
    }
}
