package com.gpscaminhoneiroseguro

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.util.Log
import java.nio.ByteBuffer
import java.nio.ByteOrder

internal class RoadChime(private val context:Context) {
    private var track:AudioTrack?=null

    private var restore:(()->Unit)?=null
    fun stop() {
        restore?.invoke()
        restore=null
        track?.let { runCatching { it.stop() }; it.release() }
        track=null
    }

    fun play(samples:ShortArray,volume:Int,guidance:Boolean=false,highlight:Boolean=false):Boolean {
        val audio=context.getSystemService(AudioManager::class.java)
        val alerts=context.getSystemService(NotificationManager::class.java)
        if(volume<=0 || audio.ringerMode!=AudioManager.RINGER_MODE_NORMAL ||
            audio.getStreamVolume(if(guidance)AudioManager.STREAM_MUSIC else AudioManager.STREAM_NOTIFICATION)==0 ||
            alerts.currentInterruptionFilter!=NotificationManager.INTERRUPTION_FILTER_ALL ||
            !guidance && alerts.getNotificationChannel(NavigationLocationService.CHANNEL_ALERTS)?.importance==NotificationManager.IMPORTANCE_NONE)
            return false
        stop()
        return runCatching {
            val output=AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder().setUsage(if(guidance)AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE else AudioAttributes.USAGE_NOTIFICATION_EVENT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                .setAudioFormat(AudioFormat.Builder().setSampleRate(RadarTone.RATE)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(samples.size*2)
                .build()
            track=output
            val pcm=ByteBuffer.allocate(samples.size*2).order(ByteOrder.nativeOrder())
            pcm.asShortBuffer().put(samples)
            check(output.write(pcm.array(),0,pcm.capacity())==pcm.capacity())
            check(output.setVolume(volume.coerceIn(0,100)/100f)==AudioTrack.SUCCESS)
            if(highlight)restore=GpsAudioFocus.highlight(context,samples.size*1000L/RadarTone.RATE+100)
            output.play()
        }.onFailure {
            stop()
            Log.w("RoadChime","Não foi possível reproduzir o toque",it)
        }.isSuccess
    }
}
