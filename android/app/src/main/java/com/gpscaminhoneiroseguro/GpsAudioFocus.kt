package com.gpscaminhoneiroseguro

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener

/** Main-thread owner. Let Android manage other players on the current route, including A2DP. */
internal class GpsAudioFocus(context:Context) {
    private val audio=context.getSystemService(AudioManager::class.java)
    private val handler=Handler(Looper.getMainLooper())
    private var request:AudioFocusRequest?=null

    fun acquire(recording:Boolean,onLoss:()->Unit):Boolean {
        release()
        val gain=if(recording)AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE else AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
        val usage=if(recording)AudioAttributes.USAGE_ASSISTANT else AudioAttributes.USAGE_MEDIA
        lateinit var next:AudioFocusRequest
        next=AudioFocusRequest.Builder(gain)
            .setAudioAttributes(attributes(usage))
            .setOnAudioFocusChangeListener({ change ->
                if(change<0 && request===next) {
                    release()
                    onLoss()
                }
            },handler).build()
        if(!granted(audio,next))return false
        request=next
        priorityOwners++
        return true
    }

    fun release() {
        val active=request?:return
        request=null
        priorityOwners--
        runCatching { audio.abandonAudioFocusRequest(active) }
    }

    companion object {
        private fun attributes(usage:Int)=AudioAttributes.Builder().setUsage(usage)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
        private fun granted(audio:AudioManager,request:AudioFocusRequest)=
            runCatching { audio.requestAudioFocus(request)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED }.getOrDefault(false)
        private var priorityOwners=0
        private val alerts=mutableSetOf<Any>()
        private var duck:AudioFocusRequest?=null

        // A chime and a sentence may overlap. Restore music only after the last one finishes.
        fun highlight(context:Context,durationMs:Long):()->Unit {
            if(priorityOwners>0)return {}
            val audio=context.getSystemService(AudioManager::class.java)
            val handler=Handler(Looper.getMainLooper())
            if(duck==null) {
                val next=AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(attributes(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE))
                    .setOnAudioFocusChangeListener({},handler).build()
                if(!granted(audio,next))return {}
                duck=next
            }
            val key=Any()
            alerts.add(key)
            val end=Runnable {
                if(alerts.remove(key) && alerts.isEmpty()) {
                    duck?.let { runCatching { audio.abandonAudioFocusRequest(it) } }
                    duck=null
                }
            }
            handler.postDelayed(end,durationMs)
            return { handler.removeCallbacks(end);end.run() }
        }
    }
}

/** Only reduce music while the selected utterance is actually playing, not while queued. */
internal class VoiceOutput(private val context:Context):UtteranceProgressListener() {
    private val main=Handler(Looper.getMainLooper())
    private val pending=mutableSetOf<String>()
    private val active=mutableMapOf<String,()->Unit>()
    private var sequence=0L
    fun speak(engine:TextToSpeech?,text:String,highlight:Boolean,queue:Int=TextToSpeech.QUEUE_ADD):Int {
        if(engine==null)return TextToSpeech.ERROR
        if(queue==TextToSpeech.QUEUE_FLUSH)clear()
        val id="gps-${++sequence}"
        if(highlight && engine.setOnUtteranceProgressListener(this)==TextToSpeech.SUCCESS) {
            pending.add(id)
            main.postDelayed({ pending.remove(id) },60000)
        }
        val result=engine.speak(text,queue,null,id)
        if(result!=TextToSpeech.SUCCESS)pending.remove(id)
        return result
    }
    override fun onStart(id:String) {
        main.post {
            if(pending.remove(id)) {
                active[id]=GpsAudioFocus.highlight(context,30000)
                main.postDelayed({ active.remove(id)?.invoke() },30000)
            }
        }
    }
    override fun onDone(id:String) {
        main.post { pending.remove(id);active.remove(id)?.invoke() }
    }
    @Deprecated("Legacy TTS callback")
    override fun onError(id:String)=onDone(id)
    override fun onStop(id:String,interrupted:Boolean)=onDone(id)
    fun clear() {
        main.removeCallbacksAndMessages(null)
        pending.clear()
        active.values.forEach { it() }
        active.clear()
    }
}
