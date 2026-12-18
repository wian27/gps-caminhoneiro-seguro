package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class TripGuidanceTest {
    @Test fun gpsCanRecoverWithoutAnotherStart() {
        assertNotNull(guidancePause(1000,true,null))
        assertNotNull(guidancePause(2000,true,61.0))
        assertNull(guidancePause(3000,true,60.0))
    }

    @Test fun visualRoutesAndStalePlansKeepInstructionsPaused() {
        assertNotNull(guidancePause(null,true,0.0))
        assertNotNull(guidancePause(1000,false,0.0))
        assertNotNull(guidancePause(600001,true,0.0))
        assertNull(guidancePause(600000,true,0.0))
    }
}
