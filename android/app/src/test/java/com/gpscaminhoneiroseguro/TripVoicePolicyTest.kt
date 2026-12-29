package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class TripVoicePolicyTest {
    private val turn=RoadPoint(-25.0,-49.0)
    private val destination=RoadPoint(-24.0,-49.0)
    private val first=Any()
    private val recalculated=Any()

    @Test fun distantInstructionOnlyAtStartThenNearStages() {
        val gate=ManeuverVoiceGate()
        fun ask(m:Double,plan:Any=first,p:RoadPoint=turn,index:Int=3)=gate.candidate(p,destination,10,m,plan,0,index)
        val initial=ask(25000.0)!!
        assertEquals(0,initial.stage)
        assertNotNull(ask(24500.0)) // TTS has not accepted the first request yet.
        gate.accept(initial)
        assertNull(ask(24500.0))
        assertNull(ask(18000.0,recalculated))
        assertNull(ask(5000.0,first,turn.copy(lat=-24.5),9))
        val near=ask(1500.0,recalculated)!!
        assertEquals(1,near.stage)
        gate.accept(near)
        assertNull(ask(1400.0,first))
        val close=ask(500.0)!!
        gate.accept(close)
        assertNull(ask(520.0,recalculated))
        val final=ask(100.0,recalculated)!!
        gate.accept(final)
        assertNull(ask(80.0))
        assertNull(ask(1200.0,recalculated))
    }
    @Test fun separateCloseTurnsInSamePlanStillWarn() {
        val gate=ManeuverVoiceGate()
        val a=gate.candidate(turn,destination,10,50.0,first,0,3)!!
        gate.accept(a)
        assertNotNull(gate.candidate(turn.copy(lat=-24.9999),destination,10,60.0,first,0,4))
    }
    @Test fun fixedBaseOptionsAndNoReconnectRepeat() {
        assertNull(PoliceBaseNotice.OFF.stage(3000.0))
        assertNull(PoliceBaseNotice.FIVE.stage(6000.0))
        assertEquals(1,PoliceBaseNotice.TEN.stage(9000.0))
        assertEquals(2,PoliceBaseNotice.BOTH.stage(5000.0))
        assertNull(PoliceBaseNotice.BOTH.stage(10001.0))
        assertNull(PoliceBaseNotice.BOTH.stage(-1.0))
        val gate=PoliceBaseVoiceGate()
        assertTrue(gate.allowed(turn,1))
        gate.accept(turn,1)
        assertFalse(gate.allowed(turn,1))
        assertTrue(gate.allowed(turn,2))
        gate.accept(turn,2)
        assertFalse(gate.allowed(turn.copy(lat=-24.99995),1))
        assertFalse(gate.allowed(turn,2))
        assertTrue(gate.allowed(destination,1))
    }
}
