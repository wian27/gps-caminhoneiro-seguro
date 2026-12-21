package com.gpscaminhoneiroseguro

import android.content.Context
import android.os.Handler
import android.os.SystemClock
import kotlin.math.*

/** Compare the same whole km/h as the dashboard. A camera is supplied only after route matching. */
internal data class SpeedWarning(val limit:Int,val excess:Int) {
    val intervalMs=(2400L-(excess-1)*170L).coerceAtLeast(650L)
    val intensity=(40+(excess-1)*6).coerceAtMost(100)
    fun level(volume:Int)=(volume.coerceIn(0,100)*intensity/100.0).roundToInt()

    companion object {
        fun current(kmh:Int?,personal:Int?,camera:Int?):SpeedWarning? {
            val limit=listOfNotNull(personal,camera).filter { it>0 }.minOrNull()?:return null
            if(kmh==null || kmh<=limit)return null
            return SpeedWarning(limit,kmh-limit)
        }
        val samples:ShortArray by lazy {
            val note=RadarTone.RATE/12
            val gap=RadarTone.RATE/20
            val pcm=ShortArray(3*note+2*gap)
            for((j,hz) in listOf(660,880,1175).withIndex())for(i in 0 until note) {
                val t=i.toDouble()/RadarTone.RATE
                val envelope=minOf(1.0,i/120.0,(note-1-i)/250.0)
                pcm[j*(note+gap)+i]=(15500*envelope*sin(2*PI*hz*t)).toInt().toShort()
            }
            pcm
        }
    }
}

/** One repeating sound for both limits. Do not keep alarming from a frozen speed sample. */
internal class SpeedAlarm(context:Context,private val handler:Handler) {
    private val player=RoadChime(context)
    private var warning:SpeedWarning?=null
    private var validThrough=0L
    private var lastPlay:Long?=null
    private var volume=0
    private var highlight=false
    val active get()=warning!=null
    private val tick=Runnable { schedule() }
    private fun schedule() {
        handler.removeCallbacks(tick)
        val w=warning?:return
        val now=SystemClock.elapsedRealtime()
        if(now>=validThrough)return stop()
        var delay=(lastPlay?.plus(w.intervalMs)?:now)-now
        if(delay<=0) {
            player.play(SpeedWarning.samples,w.level(volume),guidance=true,highlight=highlight)
            lastPlay=now
            delay=w.intervalMs
        }
        handler.postDelayed(tick,min(delay,validThrough-now))
    }
    fun update(value:SpeedWarning?,fixMs:Long,volume:Int,highlight:Boolean=false) {
        if(value==null || volume<=0 || SystemClock.elapsedRealtime()-fixMs !in 0L..2999L)return stop()
        warning=value
        this.volume=volume
        this.highlight=highlight
        validThrough=fixMs+3000L
        schedule()
    }
    fun stop() {
        if(!active)return
        handler.removeCallbacks(tick)
        warning=null
        lastPlay=null
        player.stop()
    }
}
