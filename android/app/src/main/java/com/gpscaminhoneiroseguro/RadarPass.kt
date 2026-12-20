package com.gpscaminhoneiroseguro

/** One approach. A notification is not evidence that the speech engine accepted the warning. */
internal class RadarPass {
    private var stage=-1
    private var closest=Int.MAX_VALUE
    private var spoken=false
    private var retryAt=0L
    var lastChime:Long?=null

    fun notifyAt(meters:Int):Boolean {
        closest=minOf(closest,meters)
        val first=RadarAlertPolicy.shouldAnnounceFirstWarning(meters,stage)
        val near=RadarAlertPolicy.isPersistentSoundActive(meters) && stage<1
        if(first)stage=0
        if(near)stage=1
        return first || near
    }

    fun voiceDue(now:Long)=!spoken && now>=retryAt
    fun voiceResult(now:Long,accepted:Boolean) {
        spoken=accepted
        retryAt=now+RadarAlertPolicy.SOUND_REPEAT_INTERVAL_MILLIS
    }

    // Avoid rearming on a momentary bearing change or a noisy fix beside the radar.
    fun passed(distance:Float,angle:Float)=closest<=100 && distance>=200f && angle>=120f
}
