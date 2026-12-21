package com.gpscaminhoneiroseguro

/** Monotonic times only. Never turn a subscription retry into a new position. */
internal class GpsRecovery {
    private var requestedAt:Long?=null
    private var goodGpsAt:Long?=null
    private var lastAcceptedNanos=-1L

    fun requested(now:Long) { requestedAt=now }
    fun reset() {
        requestedAt=null
        goodGpsAt=null
        lastAcceptedNanos=-1L
    }
    fun needsBackup(now:Long):Boolean {
        val reference=goodGpsAt ?: requestedAt ?: return false
        return now-reference>=5000L
    }
    fun retryDue(now:Long):Boolean {
        val request=requestedAt?:return true
        val last=goodGpsAt?:return now-request>=30000L
        // A warm receiver can recover sooner. Space further retries to let it reacquire satellites.
        return now-last>=12000L && (last>=request || now-request>=30000L)
    }
    fun accept(nowNanos:Long,fixNanos:Long,backup:Boolean,accuracy:Float):Boolean {
        val age=nowNanos-fixNanos
        if(age !in 0L..5_000_000_000L || fixNanos<lastAcceptedNanos || accuracy !in 0.1f..Float.MAX_VALUE)return false
        if(backup) {
            if(!needsBackup(nowNanos/1_000_000L) || age>2_000_000_000L || accuracy>15f ||
                fixNanos==lastAcceptedNanos)return false
        } else if(accuracy<=20f && age<3_000_000_000L) {
            goodGpsAt=fixNanos/1_000_000L
        }
        lastAcceptedNanos=fixNanos
        return true
    }
}
