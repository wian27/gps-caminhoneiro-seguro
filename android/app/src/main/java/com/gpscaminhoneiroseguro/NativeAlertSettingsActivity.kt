package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.NotificationManager
import android.media.AudioAttributes
import android.media.AudioManager
import android.speech.tts.TextToSpeech
import android.content.Context
import android.os.Bundle
import android.widget.*
import android.os.Handler
import android.os.Looper
import android.content.Intent
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

data class NativeAlertSettings(val radar:Boolean=true,val voice:Boolean=true,val volume:Int=85,
    val bumps:Boolean=true,val restrictions:Boolean=true,val distance:Int=1500,
    val delivery:RoadDelivery=RoadDelivery.VOICE) {
    val sound get()=delivery==RoadDelivery.BEEPS
    fun preferences():JSONObject=JSONObject().put("enabled",true).put("background",true)
        .put("radar",radar).put("speed_bump",bumps).put("policia",false)
        .put("restriction",restrictions).put("balanca",false)
        .put("volumes",JSONArray(listOf(volume*25/85,volume*55/85,volume).map { it.coerceIn(0,100) }))
    companion object {
        @Volatile var revision=0L
            private set
        fun load(c:Context):NativeAlertSettings {
            val p=c.getSharedPreferences("native_alert_settings",Context.MODE_PRIVATE)
            return NativeAlertSettings(p.getBoolean("radar",true),p.getBoolean("voice",true),p.getInt("volume",85).coerceIn(0,100),
                p.getBoolean("bumps",true),p.getBoolean("restrictions",true),p.getInt("distance",1500).coerceIn(250,1500),
                RoadDelivery.fromStored(p.getString("delivery",null),p.getBoolean("voice",true)))
        }
        fun save(c:Context,s:NativeAlertSettings) {
            c.getSharedPreferences("native_alert_settings",Context.MODE_PRIVATE).edit().putBoolean("radar",s.radar)
                .putBoolean("voice",s.voice).putString("delivery",s.delivery.name).remove("sound").putInt("volume",s.volume.coerceIn(0,100))
                .putBoolean("bumps",s.bumps).putBoolean("restrictions",s.restrictions).putInt("distance",s.distance).apply()
            revision++
            if(s.delivery!=RoadDelivery.SYSTEM)RoadAlerts.dismissSystem(c)
        }
    }
}

internal object NavigationVoice {
    fun configure(engine:TextToSpeech):Boolean {
        engine.setAudioAttributes(AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
        return engine.setLanguage(RouteLanguage.PT.locale)>=0
    }

    // Navigation uses media volume, independently of the volume of notification sounds.
    fun audioIssue(context:Context):String? {
        val audio=context.getSystemService(AudioManager::class.java)
        return when {
            audio.getStreamVolume(AudioManager.STREAM_MUSIC)<=0 -> "Aumente o volume de mídia para ouvir as manobras."
            context.getSystemService(NotificationManager::class.java).currentInterruptionFilter!=NotificationManager.INTERRUPTION_FILTER_ALL ->
                "O modo Não perturbe está ativo."
            audio.ringerMode!=AudioManager.RINGER_MODE_NORMAL -> "Desative o modo silencioso ou vibrar para ouvir as manobras."
            else -> null
        }
    }
}

class NativeAlertSettingsActivity:Activity() {
    private var sample:TextToSpeech?=null
    private var previewId=0
    private val preview=RoadChime(this)
    private val handler=Handler(Looper.getMainLooper())
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        val current=NativeAlertSettings.load(this)
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24) }
        fun label(value:String)=TextView(this).apply { text=value;textSize=16f;setPadding(0,12,0,12);root.addView(this) }
        fun check(value:String,enabled:Boolean)=CheckBox(this).apply { text=value;isChecked=enabled;root.addView(this) }
        label("Como receber avisos da estrada")
        val delivery=RadioGroup(this).apply { root.addView(this) }
        val modes=RoadDelivery.entries.associateWith { mode ->
            RadioButton(this).apply {
                id=android.view.View.generateViewId()
                text=mode.label
                delivery.addView(this)
                isChecked=mode==current.delivery
            }
        }
        label("O GPS mantém um aviso fixo e silencioso durante o monitoramento. Na opção Android, cada aviso de estrada substitui o anterior.")
        root.addView(Button(this).apply {
            text="🔔 Avisos da estrada"
            setOnClickListener { RoadAlerts.show(this@NativeAlertSettingsActivity) }
        })
        val radar=check("Alertas de radares fixos",current.radar)
        val bumps=check("Lombadas cadastradas",current.bumps)
        val restrictions=check("Viadutos e restrições cadastradas",current.restrictions)
        val distances=listOf(250,500,750,1000,1500)
        label("Distância de aviso de radar e lombada")
        val distance=Spinner(this).apply {
            adapter=ArrayAdapter(this@NativeAlertSettingsActivity,android.R.layout.simple_spinner_dropdown_item,distances.map { "$it m" })
            setSelection(distances.indexOf(current.distance).takeIf { it>=0 }?:4)
            root.addView(this)
        }
        val voice=check("Voz das manobras",current.voice)
        root.addView(Button(this).apply {
            text="Testar voz"
            setOnClickListener { testVoice() }
        })
        val volumeText=label("Intensidade do bip: ${current.volume}%")
        val volume=SeekBar(this).apply {
            max=100;progress=current.volume
            setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener {
                override fun onStartTrackingTouch(bar:SeekBar?)=Unit
                override fun onStopTrackingTouch(bar:SeekBar?)=Unit
                override fun onProgressChanged(bar:SeekBar?,progress:Int,fromUser:Boolean){volumeText.text="Intensidade do bip: $progress%"}
            });root.addView(this)
        }
        label("Na opção Voz e bipes, o bip duplo começa a até 500 m do radar e acelera a 300 m e a 150 m, respeitando a distância selecionada.")
        root.addView(Button(this).apply { text="Testar bip";setOnClickListener {
            stopPreview()
            fun pair(index:Int) {
                if(!preview.play(RadarTone.samples,volume.progress)) {
                    Toast.makeText(this@NativeAlertSettingsActivity,"Confira o volume, o modo silencioso e Não perturbe.",Toast.LENGTH_SHORT).show()
                    return
                }
                val meters=listOf(500,300,150)
                if(index<meters.size)handler.postDelayed({pair(index+1)},RadarAlertPolicy.repeatInterval(meters[index]))
                else handler.postDelayed({stopPreview()},500)
            }
            pair(0)
        } })
        root.addView(Button(this).apply { text="Configurações de notificações do Android";setOnClickListener {
            startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,packageName))
        } })
        root.addView(Button(this).apply { text="Salvar alertas";setOnClickListener {
            val mode=modes.entries.first { it.value.isChecked }.key
            NativeAlertSettings.save(this@NativeAlertSettingsActivity,NativeAlertSettings(radar.isChecked,voice.isChecked,
                volume.progress,bumps.isChecked,restrictions.isChecked,distances[distance.selectedItemPosition],mode))
            if(mode==RoadDelivery.SYSTEM && android.os.Build.VERSION.SDK_INT>=33 &&
                checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
                requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),303)
            else saved()
        } })
        label("As mudanças valem a partir da próxima posição do GPS. Configure com o veículo parado.")
        setContentView(ScrollView(this).apply { addView(root) })
    }
    override fun onRequestPermissionsResult(code:Int,permissions:Array<out String>,results:IntArray) {
        super.onRequestPermissionsResult(code,permissions,results)
        if(code==303)saved()
    }
    private fun saved() {
        val blocked=NativeAlertSettings.load(this).delivery==RoadDelivery.SYSTEM &&
            !getSystemService(NotificationManager::class.java).areNotificationsEnabled()
        Toast.makeText(this,if(blocked)"Notificações bloqueadas pelo Android. A voz continua ativa." else "Alertas salvos.",Toast.LENGTH_LONG).show()
    }
    private fun testVoice() {
        stopPreview()
        fun explain(text:String)=Toast.makeText(this,text,Toast.LENGTH_LONG).show()
        NavigationVoice.audioIssue(this)?.let { explain(it);return }
        val id=previewId
        sample=TextToSpeech(this) { status ->
            handler.post {
                if(id!=previewId)return@post
                val engine=sample?:return@post
                if(status!=TextToSpeech.SUCCESS || !NavigationVoice.configure(engine)) {
                    explain("Confira a síntese de voz do Android e instale a voz em português do Brasil.")
                    return@post
                }
                val prompt=RouteLanguage.PT.prompt(300,"Vire à direita.")
                if(engine.speak("Teste de voz. $prompt",TextToSpeech.QUEUE_FLUSH,null,"truck-test")==TextToSpeech.ERROR)
                    explain("Não foi possível reproduzir o teste. Confira a síntese de voz do Android.")
            }
        }
    }
    private fun stopPreview(){
        previewId++
        handler.removeCallbacksAndMessages(null)
        preview.stop()
        sample?.stop()
        sample?.shutdown()
        sample=null
    }
    override fun onPause(){stopPreview();super.onPause()}
}
