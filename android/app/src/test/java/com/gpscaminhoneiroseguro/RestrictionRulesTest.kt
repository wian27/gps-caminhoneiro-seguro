package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class RestrictionRulesTest {
    private val zone = TimeZone.getTimeZone("America/Sao_Paulo")
    private fun instant(hour: Int, minute: Int = 0, day: Int = 10): Long =
        Calendar.getInstance(zone).apply { clear(); set(2026, Calendar.DECEMBER, day, hour, minute) }.timeInMillis

    @Test fun exactAxleAndWeightThreshold() {
        val r = RestrictionRules.Rule(type="articulated", axles=9, pbtcAbove=57.0)
        assertEquals(RestrictionRules.Match.YES, RestrictionRules.matches(r, RestrictionRules.Profile("articulated",9,74.0)))
        assertEquals(RestrictionRules.Match.NO, RestrictionRules.matches(r, RestrictionRules.Profile("articulated",6,74.0)))
        assertEquals(RestrictionRules.Match.NO, RestrictionRules.matches(r, RestrictionRules.Profile("articulated",9,57.0)))
        assertEquals(RestrictionRules.Match.YES, RestrictionRules.matches(r, RestrictionRules.Profile("articulated",9,57.01)))
        assertEquals(RestrictionRules.Match.UNKNOWN, RestrictionRules.matches(r, RestrictionRules.Profile("articulated",9)))
        assertEquals(RestrictionRules.Match.NO, RestrictionRules.matches(r, RestrictionRules.Profile("rigid")))
    }
    @Test fun generalAndIndependentRules() {
        assertEquals(RestrictionRules.Match.YES, RestrictionRules.matches(RestrictionRules.Rule(type="all"), RestrictionRules.Profile()))
        assertEquals(RestrictionRules.Match.UNKNOWN, RestrictionRules.matches(RestrictionRules.Rule(type="articulated"), RestrictionRules.Profile()))
        assertEquals(RestrictionRules.Match.YES, RestrictionRules.matches(RestrictionRules.Rule(axles=9), RestrictionRules.Profile(axles=9)))
        assertEquals(RestrictionRules.Match.NO, RestrictionRules.matches(RestrictionRules.Rule(axles=9), RestrictionRules.Profile(axles=6)))
        assertEquals(RestrictionRules.Match.YES, RestrictionRules.matches(RestrictionRules.Rule(pbtcAbove=57.0), RestrictionRules.Profile(pbtc=74.0)))
    }
    @Test fun overnightAndValidity() {
        val r = RestrictionRules.Rule(start="22:00",end="06:00")
        assertTrue(RestrictionRules.active(r, instant(23),zone))
        assertTrue(RestrictionRules.active(r, instant(3,day=11),zone))
        assertTrue(RestrictionRules.active(r, instant(6,day=11),zone))
        assertFalse(RestrictionRules.active(r, instant(12),zone))
        assertFalse(RestrictionRules.active(r.copy(validUntil=instant(22)), instant(23),zone))
        assertFalse(RestrictionRules.active(r.copy(validFrom=instant(23)), instant(22),zone))
        assertTrue(RestrictionRules.active(RestrictionRules.Rule(), instant(12),zone))
        assertFalse(RestrictionRules.active(r.copy(end=""), instant(23),zone))
    }
    @Test fun arrivalCanEnterRestrictedWindow() {
        val r = RestrictionRules.Rule(start="18:00",end="06:00")
        val now = instant(17,59)
        val arrival = RestrictionRules.arrival(now,2000.0,20.0)
        assertFalse(RestrictionRules.active(r,now,zone))
        assertTrue(RestrictionRules.active(r,arrival,zone))
    }
}
