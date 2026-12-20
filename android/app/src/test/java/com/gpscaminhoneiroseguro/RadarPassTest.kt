package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class RadarPassTest {
    @Test fun voiceCanStartAfterFirstVisualNotice() {
        val pass=RadarPass()
        assertTrue(pass.notifyAt(1000))
        assertFalse(pass.notifyAt(950))
        assertTrue(pass.voiceDue(1000))
        pass.voiceResult(1000,false)
        assertFalse(pass.voiceDue(2000))
        assertTrue(pass.voiceDue(4000))
        pass.voiceResult(4000,true)
        assertFalse(pass.voiceDue(8000))
        assertTrue(pass.notifyAt(480))
        assertFalse(pass.notifyAt(400))
    }

    @Test fun newPassRequiresEvidenceOfDeparture() {
        val pass=RadarPass()
        pass.notifyAt(820)
        assertFalse(pass.passed(400f,160f))
        pass.notifyAt(75)
        assertFalse(pass.passed(80f,175f))
        assertFalse(pass.passed(210f,45f))
        assertTrue(pass.passed(230f,155f))
    }

    @Test fun enteringInsideChimeRangeNotifiesOnce() {
        val pass=RadarPass()
        assertTrue(pass.notifyAt(410))
        assertFalse(pass.notifyAt(515))
        assertFalse(pass.notifyAt(485))
    }
}
