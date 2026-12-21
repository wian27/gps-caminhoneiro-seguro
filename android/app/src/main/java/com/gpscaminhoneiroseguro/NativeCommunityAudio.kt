package com.gpscaminhoneiroseguro

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import android.widget.*
import com.google.firebase.Timestamp
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import java.io.File

internal class NativeCommunityAudio(private val screen:Activity,private val panel:ChatPanel) {
    private val status=panel.status
    private val captureFocus=GpsAudioFocus(screen)
    private val playbackFocus=GpsAudioFocus(screen)
    private val handler=Handler(Looper.getMainLooper())
    private var started=0L
    private val timer=object:Runnable {
        override fun run() {
            if(!recording)return
            val seconds=((SystemClock.elapsedRealtime()-started)/1000).toInt()
            if(seconds>=20)return finish()
            panel.recording.text="●  Gravando  0:${seconds.toString().padStart(2,'0')} / 0:20"
            handler.postDelayed(this,250)
        }
    }
    private var recorder:MediaRecorder?=null
    private var player:MediaPlayer?=null
    private var draft:File?=null
    private var playing:File?=null
    private var ticket=0
    val recording get()=recorder!=null
    fun encoded()=draft?.takeIf { !recording && it.length() in 1L..245760L }?.let {
        Base64.encodeToString(it.readBytes(),Base64.NO_WRAP)
    }
    init {
        panel.mic.setOnClickListener {
            when {
                recording -> finish()
                screen.checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED ->
                    screen.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO),MIC)
                else -> start()
            }
        }
        panel.preview.setOnClickListener {
            if(player!=null)stopPlayer() else draft?.let { play(it) }
        }
        panel.discard.setOnClickListener {
            clear()
            status.text="Gravação descartada."
        }
        controls()
    }
    private fun controls()=panel.audioState(recording,draft!=null && !recording)
    @Suppress("DEPRECATION")
    fun start() {
        if(screen.isFinishing || screen.isDestroyed || recording || draft!=null)return
        if(NativeTruckProfile.uid(screen)==null){status.text="Entre na conta para gravar.";return}
        stopPlayer()
        if(!captureFocus.acquire(recording=true) {
            if(recording){ finish();status.text="Gravação interrompida. Confira antes de enviar." }
        }) {
            status.text="Áudio ocupado. Tente gravar novamente."
            return
        }
        runCatching {
            val file=File.createTempFile("voice-",".m4a",screen.cacheDir)
            draft=file
            val mic=if(Build.VERSION.SDK_INT>=31)MediaRecorder(screen) else MediaRecorder()
            recorder=mic
            mic.setAudioSource(MediaRecorder.AudioSource.MIC)
            mic.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            mic.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            mic.setAudioEncodingBitRate(64000)
            mic.setAudioSamplingRate(44100)
            mic.setMaxDuration(20000)
            mic.setMaxFileSize(235000L)
            mic.setOnInfoListener { source,what,_ ->
                if(source===recorder && (what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED ||
                    what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED))finish()
            }
            mic.setOnErrorListener { source,_,_->
                if(source===recorder){clear();status.text="Gravação interrompida. Tente novamente."}
            }
            mic.setOutputFile(file.absolutePath)
            mic.prepare()
            mic.start()
            started=SystemClock.elapsedRealtime()
            timer.run()
            status.text="Gravando. Pare para ouvir antes de enviar."
            controls()
        }.onFailure { clear();status.text="Microfone indisponível." }
    }
    private fun finish() {
        val mic=recorder?:return
        recorder=null
        val ok=runCatching { mic.stop() }.isSuccess
        handler.removeCallbacks(timer)
        runCatching { mic.release() }
        captureFocus.release()
        if(!ok || draft?.length() !in 1L..245760L) {
            clear();status.text="Gravação inválida. Tente novamente."
        } else {
            status.text="Áudio pronto. Só será publicado ao tocar em Enviar."
            controls()
        }
    }
    fun stopPlayer() {
        ticket++
        runCatching { player?.release() }
        player=null
        playbackFocus.release()
        panel.preview.text="▶  Ouvir gravação"
        playing?.delete();playing=null
    }
    fun clear(){
        stopPlayer()
        handler.removeCallbacks(timer)
        runCatching { recorder?.release() }
        recorder=null
        captureFocus.release()
        draft?.delete();draft=null
        controls()
    }
    fun pause(){
        if(recording)finish()
        stopPlayer()
    }
    private fun play(file:File) {
        runCatching {
            val p=MediaPlayer()
            player=p
            p.setOnPreparedListener {
                if(it!==player)return@setOnPreparedListener
                if(!playbackFocus.acquire(recording=false) { stopPlayer() } || runCatching { it.start() }.isFailure) {
                    stopPlayer()
                    status.text="Não foi possível reproduzir o áudio."
                } else if(file===draft)panel.preview.text="■  Parar áudio"
            }
            p.setOnCompletionListener { if(it===player)stopPlayer() }
            p.setOnErrorListener { value,_,_->
                if(value===player){stopPlayer();status.text="Formato de áudio indisponível neste aparelho."}
                true
            }
            file.inputStream().use { p.setDataSource(it.fd) }
            p.prepareAsync()
        }.onFailure { stopPlayer();status.text="Não foi possível reproduzir o áudio." }
    }
    fun listen(id:String,uid:String) {
        if(recording || id.isBlank() || '/' in id)return
        stopPlayer()
        val request=ticket
        FirebaseFirestore.getInstance().collection("road_community_audio").document(id)
            .get(Source.SERVER).addOnCompleteListener(screen) { task ->
                if(request!=ticket || NativeTruckProfile.uid(screen)!=uid)return@addOnCompleteListener
                runCatching {
                    val doc=task.result
                    require(doc.getTimestamp("expires_at")!!>Timestamp.now())
                    val data=doc.getString("audio_data")!!
                    require(data.length<=350000)
                    val file=File.createTempFile("play-",".audio",screen.cacheDir)
                    playing=file
                    file.writeBytes(Base64.decode(data,Base64.DEFAULT))
                    play(file)
                }.onFailure { stopPlayer();status.text="Áudio expirado ou indisponível." }
            }
    }
    companion object { const val MIC=740 }
}
