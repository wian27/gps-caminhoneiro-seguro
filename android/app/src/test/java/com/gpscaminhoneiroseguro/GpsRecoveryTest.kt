package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class GpsRecoveryTest {
    private val policy=GpsRecovery().apply { requested(0) }

    @Test fun warmLossBacksUpBeforeReconnecting() {
        assertTrue(policy.accept(1_000_000_000,1_000_000_000,false,6f))
        assertFalse(policy.needsBackup(5999))
        assertTrue(policy.needsBackup(6000))
        assertFalse(policy.retryDue(12999))
        assertTrue(policy.retryDue(13000))
        policy.requested(13000)
        assertFalse(policy.retryDue(14000))
        assertFalse(policy.retryDue(42999))
        assertTrue(policy.retryDue(43000))
    }
    @Test fun coldReceiverGetsTimeToAcquire() {
        assertTrue(policy.needsBackup(5000))
        assertFalse(policy.retryDue(29999))
        assertTrue(policy.retryDue(30000))
        policy.reset()
        assertFalse(policy.needsBackup(50000))
        assertTrue(policy.retryDue(50000))
    }
    @Test fun backupNeverReplaysOlderOrUncertainFix() {
        assertFalse(policy.accept(2_000_000_000,2_000_000_000,true,5f))
        assertFalse(policy.accept(8_000_000_000,5_000_000_000,true,5f))
        assertFalse(policy.accept(8_000_000_000,8_000_000_000,true,16f))
        assertTrue(policy.accept(8_000_000_000,8_000_000_000,true,10f))
        assertFalse(policy.accept(8_000_000_000,8_000_000_000,true,10f))
        assertFalse(policy.accept(8_000_000_000,7_000_000_000,false,6f))
        assertTrue(policy.accept(9_000_000_000,9_000_000_000,false,5f))
        assertFalse(policy.needsBackup(10000))
    }
    @Test fun delayedOrLowQualityGpsDoesNotMaskLoss() {
        assertFalse(policy.accept(9_000_000_000,3_000_000_000,false,6f))
        assertFalse(policy.accept(9_000_000_000,10_000_000_000,false,6f))
        assertTrue(policy.accept(9_000_000_000,9_000_000_000,false,35f))
        assertTrue(policy.needsBackup(9000))
    }
}
