package com.gpscaminhoneiroseguro

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.os.*
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.text.InputFilter
import android.view.View
import android.widget.*
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Short opt-in wake sessions use the on-device recognizer exclusively. No audio is stored. */
internal class PointAssistant(private val screen:Activity,private val indicator:Button,
                             private val admin:NativePointAdmin,private val reports:NativeRoadReports) {
    companion object {
        const val AUDIO=728
    }
    private val interpreter=PointInterpreter(GeminiPointGenerator)
    private var interpreting:Job?=null
    private var cloudEnabled=false
    private var owner:String?=null
    private var wakeName="Estrada"
    private val handler=Handler(Looper.getMainLooper())
    private var recognizer:SpeechRecognizer?=null
    private var awaitingPermission=false
    private var awaitingCommand=false
    private val focus=GpsAudioFocus(screen)
    private var direct=false
    private var systemDictation=false
    private var armed=false
    private var point:RoadPoint?=null
    private var travelDirection:String?=null
    private var pending:PointCommand?=null
    private var heardAt=0L
    private var wakeTime=0L
    private var generation=0
    private val expiry=Runnable { stop();toast("Escuta encerrada.") }
    private fun toast(s:String)=Toast.makeText(screen,s,Toast.LENGTH_LONG).show()
    private fun userValid()=owner!=null && NativeTruckProfile.uid(screen)==owner
    private fun localAvailable()=Build.VERSION.SDK_INT>=31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(screen)
    init {
        indicator.visibility=View.GONE
        indicator.setOnClickListener { if(pending!=null)reviewPending() else stop() }
    }
    // A map tap is itself the wake action. Retain armed listening in the menu.
    fun record() {
        if(pending!=null)return reviewPending()
        if(armed || interpreting!=null){stop();return}
        owner=NativeTruckProfile.uid(screen)?:return toast("Entre em Meu perfil para cadastrar ou relatar pontos.")
        capture()
        if(point==null)return noGps()
        cloudEnabled=false
        wakeName=NativeTruckProfile.local(screen,"point_assistant").getString("wake_name","Estrada")?:"Estrada"
        if(localAvailable())begin(true,false) else offerSystem()
    }
    private fun offerSystem() {
        if(!userValid() || screen.isFinishing || screen.isDestroyed)return
        ActionDialog(screen).setTitle("Ditar ponto")
            .setMessage("O reconhecimento local está indisponível. O ditado do Android pode usar dados móveis e enviar o áudio ao provedor. Diga, por exemplo, “Radar de 80 para carreta na BR-163, km 72”.")
            .setNegativeButton("Cancelar",null)
            .setPositiveButton("Usar ditado"){_,_-> begin(true,true) }.show()
    }
    private fun begin(once:Boolean,system:Boolean) {
        if(!userValid())return
        direct=once
        systemDictation=system
        if(screen.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)arm()
        else {
            awaitingPermission=true
            screen.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO),AUDIO)
        }
    }
    fun open() {
        if(pending!=null)return reviewPending()
        if(armed || interpreting!=null){stop();return}
        owner=NativeTruckProfile.uid(screen)?:return toast("Entre em Meu perfil para cadastrar ou relatar pontos.")
        val prefs=NativeTruckProfile.local(screen,"point_assistant")
        val content=LinearLayout(screen).apply {
            orientation=LinearLayout.VERTICAL
            val pad=(20*resources.displayMetrics.density).toInt()
            setPadding(pad,10,pad,0)
        }
        fun note(s:String)=content.addView(TextView(screen).apply { text=s })
        note("Nome para chamar o assistente")
        val name=EditText(screen).apply {
            filters=arrayOf(InputFilter.LengthFilter(37))
            setSingleLine()
            setText(prefs.getString("wake_name","Estrada"))
            content.addView(this)
        }
        note(if(admin.allowed)"Exemplo • OK Estrada, radar de 80 para carreta. A posição fica marcada ao tocar em Ouvir ou Falar."
             else "Exemplo • OK Estrada, relatar buraco. Apenas relatos comunitários, com confirmação.")
        val input=EditText(screen).apply {
            hint="Ou digite uma mensagem"
            filters=arrayOf(InputFilter.LengthFilter(180))
            content.addView(this)
        }
        val ai=CheckBox(screen).apply {
            setText(R.string.assistant_use_ai)
            isChecked=false
            content.addView(this)
        }
        note(screen.getString(R.string.assistant_ai_consent))
        val local=localAvailable()
        note(if(local)"A escuta local dura até 2 minutos com o mapa aberto. Diga OK e o nome escolhido antes do pedido. Toque em Parar para desligar. Use o formulário com o veículo parado."
            else "Falar usa o ditado do Android, que pode enviar áudio ao provedor e usar dados móveis. Também é possível digitar.")
        val dialog=ActionDialog(screen,negative=null,neutral=ActionTone.SAVE).setTitle("Assistente de pontos").setView(ScrollView(screen).apply { addView(content) })
            .setNeutralButton("Salvar nome",null).setNegativeButton("Enviar",null)
            .setPositiveButton(if(local)"Ouvir" else "Falar",null).show()
        fun save():Boolean {
            if(!userValid())return false
            wakeName=name.text.toString().trim()
            if(!PointCommand.validName(wakeName)) {
                name.error="Use um ou dois nomes com 2 a 18 letras cada."
                return false
            }
            cloudEnabled=ai.isChecked
            prefs.edit { putString("wake_name",wakeName) }
            return true
        }
        dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
            if(save()){dialog.dismiss();toast("Chame com OK $wakeName.")}
        }
        dialog.getButton(AlertDialog.BUTTON_NEGATIVE).setOnClickListener {
            if(!save())return@setOnClickListener
            val phrase=input.text.toString()
            if(phrase.isBlank()){input.error="Descreva um ponto.";return@setOnClickListener}
            capture()
            if(point==null)return@setOnClickListener noGps()
            dialog.dismiss()
            interpret(PointCommand.rawAfterWake(phrase,wakeName)?:phrase)
        }
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            if(!save())return@setOnClickListener
            capture()
            if(point==null)return@setOnClickListener noGps()
            dialog.dismiss()
            begin(!local,!local)
        }
    }

    private fun intent()=Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE,"pt-BR")
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1)
    fun permission(granted:Boolean) {
        if(!awaitingPermission)return
        awaitingPermission=false
        if(granted && userValid())arm() else toast("Microfone indisponível. Você pode digitar o pedido.")
    }
    private fun interpret(request:String) {
        if(!userValid() || interpreting!=null)return
        if(point==null || SystemClock.elapsedRealtime()-heardAt !in 0..120000)return noGps()
        val token=++generation
        val uid=owner
        val permitAdmin=admin.allowed
        val useAI=cloudEnabled
        if(useAI) {
            indicator.setText(R.string.assistant_ai_cancel)
            indicator.visibility=View.VISIBLE
        }
        val job=CoroutineScope(Dispatchers.Main.immediate).launch(start=CoroutineStart.LAZY) {
            try {
                val answer=interpreter.interpret(request,useAI)
                if(generation!=token || screen.isFinishing || screen.isDestroyed || owner!=uid || !userValid())return@launch
                indicator.visibility=View.GONE
                answer.message?.let { toast(it) }
                answer.command?.let { cmd ->
                    propose(if(permitAdmin)cmd else cmd.copy(reportOnly=true))
                }
            } finally {
                if(generation==token) {
                    interpreting=null
                    if(pending==null)indicator.visibility=View.GONE
                }
            }
        }
        interpreting=job
        job.start()
    }
    // Only user actions take a fix. Permission UI, recognizer retries, wake words
    // and delayed transcription must all use the original recording position.
    private fun capture() {
        val fix=PointCommand.currentFix()
        point=fix?.let { RoadPoint(it.latitude,it.longitude) }
        travelDirection=fix?.takeIf {
            it.hasBearing() && it.hasSpeed() && it.speed>=2.2f && it.bearing in 0f..360f &&
                (!it.hasBearingAccuracy() || it.bearingAccuracyDegrees<=25f)
        }?.let { AdminPoint.compass[((it.bearing+22.5f)/45f).toInt()%8] }
        heardAt=SystemClock.elapsedRealtime()
    }
    private fun noGps()=toast("Ative Minha localização e aguarde precisão de até 20 m.")
    private fun moving()=NativeGnss.currentFix()?.let { it.hasSpeed() && it.speed>=1.5f }==true
    private fun reviewPending() {
        val cmd=pending?:return
        if(!userValid())return stop()
        if(moving())return toast("Aguarde o veículo parar para revisar.")
        val captured=point
        stop()
        if(captured==null || SystemClock.elapsedRealtime()-heardAt !in 0..120000)
            return toast("Rascunho vencido. Faça o pedido novamente.")
        showDraft(cmd,captured)
    }
    private fun propose(cmd:PointCommand) {
        if(!userValid())return
        val p=point?.takeIf { SystemClock.elapsedRealtime()-heardAt in 0..120000 }?:return noGps()
        if(moving()) {
            pending=cmd
            indicator.setText(R.string.assistant_review_stopped)
            indicator.visibility=View.VISIBLE
            handler.postDelayed({ if(pending!=null){ stop();toast("Rascunho de ponto expirado.") } },
                (heardAt+120000-SystemClock.elapsedRealtime()).coerceAtLeast(0))
            return
        }
        showDraft(cmd,p)
    }
    private fun showDraft(cmd:PointCommand,p:RoadPoint) {
        if(!cmd.reportOnly && admin.allowed && cmd.type in AdminPoint.types) {
            val direction=travelDirection
            val draft=if(cmd.type=="radar" && direction!=null)
                cmd.copy(details=cmd.details+("direction" to direction)) else cmd
            admin.choose(p,draft)
        }
        else if(cmd.communityKind!=null)reports.choose(p,cmd.communityKind,cmd.speed)
        else if(cmd.reportOnly && admin.allowed)toast("Esse tipo só aceita cadastro permanente. Use + Ponto para revisar.")
        else toast("Este ponto exige acesso administrativo confirmado online.")
    }
    private fun arm() {
        stop()
        if(!userValid())return
        if(point==null || SystemClock.elapsedRealtime()-heardAt !in 0..120000)return noGps()
        if(systemDictation && !SpeechRecognizer.isRecognitionAvailable(screen)) {
            return toast("Ditado indisponível. Instale um serviço de voz ou digite o pedido no menu.")
        }
        if(!focus.acquire(recording=true) { stop();toast("Escuta interrompida.") })
            return toast("Áudio ocupado. Tente novamente após a chamada ou a reprodução.")
        armed=true
        indicator.visibility=View.VISIBLE
        handler.postDelayed(expiry,if(direct)30000L else 120000L)
        listen()
    }
    private fun listen() {
        if(!armed || !userValid() || screen.isFinishing || screen.isDestroyed)return stop()
        if(awaitingCommand && SystemClock.elapsedRealtime()-wakeTime>12000)awaitingCommand=false
        val token=++generation
        indicator.text="Preparando microfone • Parar"
        runCatching {
            val engine=if(!systemDictation && Build.VERSION.SDK_INT>=31)
                SpeechRecognizer.createOnDeviceSpeechRecognizer(screen)
            else SpeechRecognizer.createSpeechRecognizer(screen)
            recognizer=engine
            engine.setRecognitionListener(object:RecognitionListener {
                override fun onReadyForSpeech(params:Bundle?) {
                    if(token==generation)indicator.text=if(direct || awaitingCommand)"Diga o ponto • Parar" else "Ouvindo • Parar"
                }
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB:Float) {}
                override fun onBufferReceived(buffer:ByteArray?) {}
                override fun onEndOfSpeech() {
                    if(token==generation && direct) {
                        focus.release()
                        indicator.text="Interpretando • Cancelar"
                    }
                }
                override fun onEvent(eventType:Int,params:Bundle?) {}
                override fun onPartialResults(partialResults:Bundle?) {}
                override fun onError(error:Int) {
                    if(token!=generation)return
                    if(error==SpeechRecognizer.ERROR_NO_MATCH || error==SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                        if(direct){stop();toast("Não entendi. Toque no microfone e diga o ponto novamente.")}
                        else retry()
                    } else if(!systemDictation && direct) {
                        stop()
                        offerSystem()
                    } else {
                        stop()
                        toast("Escuta indisponível. Confira o pacote de voz em português ou digite o pedido.")
                    }
                }
                override fun onResults(results:Bundle?) {
                    if(token!=generation || !userValid())return stopIfCurrent(token)
                    val text=results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    val now=SystemClock.elapsedRealtime()
                    val request=PointCommand.rawAfterWake(text,wakeName)?:text.takeIf { direct || awaitingCommand && now-wakeTime in 0..12000 }
                    when {
                        direct && request.isNullOrBlank() -> { stop();toast("Diga o tipo de ponto após tocar no microfone.") }
                        request==null -> retry()
                        request.isBlank() -> { awaitingCommand=true;wakeTime=now;retry() }
                        else -> {
                            stop()
                            interpret(request)
                        }
                    }
                }
            })
            engine.startListening(intent().putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,!systemDictation))
        }.onFailure {
            stop()
            if(!systemDictation && direct)offerSystem() else toast("Não foi possível iniciar a escuta.")
        }
    }
    private fun stopIfCurrent(token:Int){if(token==generation)stop()}
    private fun retry() {
        release()
        if(armed)handler.postDelayed({listen()},650)
    }
    private fun release() {
        generation++
        val old=recognizer
        recognizer=null
        runCatching { old?.destroy() }
    }
    fun stop() {
        focus.release()
        armed=false
        interpreting?.cancel()
        interpreting=null
        pending=null
        awaitingCommand=false
        handler.removeCallbacksAndMessages(null)
        release()
        indicator.visibility=View.GONE
    }
}
