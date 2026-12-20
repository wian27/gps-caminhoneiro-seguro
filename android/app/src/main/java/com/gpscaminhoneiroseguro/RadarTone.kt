package com.gpscaminhoneiroseguro

import kotlin.math.PI
import kotlin.math.min
import kotlin.math.sin

/** Two softly gated notes, separated by silence. Shared by the service and sound preview. */
internal object RadarTone {
    const val RATE=22050
    private const val NOTE_MS=115
    private const val GAP_MS=75
    val samples:ShortArray by lazy {
        val note=RATE*NOTE_MS/1000
        val gap=RATE*GAP_MS/1000
        val pcm=ShortArray(2*note+gap)
        for((index,hz) in listOf(880,1100).withIndex()) {
            val start=index*(note+gap)
            for(i in 0 until note) {
                val t=i.toDouble()/RATE
                val envelope=min(1.0,min(t/0.008,(note-1-i)/(RATE*0.022)))
                val phase=2*PI*hz*t
                pcm[start+i]=(10500*envelope*(sin(phase)+0.12*sin(phase*2))).toInt().toShort()
            }
        }
        pcm
    }
}
