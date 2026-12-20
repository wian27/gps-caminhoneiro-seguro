package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class TripGuidanceTest {
    @Test fun gpsCanRecoverWithoutAnotherStart() {
        assertNotNull(guidancePause(1000,true,false))
        assertNull(guidancePause(2000,true,true))
    }

    @Test fun visualRoutesAndStalePlansKeepInstructionsPaused() {
        assertNotNull(guidancePause(null,true,true))
        assertNotNull(guidancePause(1000,false,true))
        assertNotNull(guidancePause(600001,true,true))
        assertNull(guidancePause(600000,true,true))
    }
}
