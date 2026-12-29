package com.gpscaminhoneiroseguro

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
    val delivery:RoadDelivery=RoadDelivery.VOICE,
    val personalLimit:Int?=null,val cameraAlarm:Boolean=true,
    val highlightTurns:Boolean=false,val highlightRoad:Boolean=false,
    val highlightBeeps:Boolean=false,val highlightSpeed:Boolean=false,
    val policeBaseNotice:PoliceBaseNotice=PoliceBaseNotice.BOTH) {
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
                RoadDelivery.fromStored(p.getString("delivery",null),p.getBoolean("voice",true)),
                p.getInt("personalLimit",0).takeIf { it>0 },p.getBoolean("cameraAlarm",true),
                p.getBoolean("highlightTurns",false),p.getBoolean("highlightRoad",false),
                p.getBoolean("highlightBeeps",false),p.getBoolean("highlightSpeed",false),
                PoliceBaseNotice.fromStored(p.getString("policeBaseNotice",null)))
        }
        fun save(c:Context,s:NativeAlertSettings) {
            c.getSharedPreferences("native_alert_settings",Context.MODE_PRIVATE).edit().putBoolean("radar",s.radar)
                .putBoolean("voice",s.voice).putString("delivery",s.delivery.name).remove("sound").putInt("volume",s.volume.coerceIn(0,100))
                .putInt("personalLimit",s.personalLimit?:0).putBoolean("cameraAlarm",s.cameraAlarm)
                .putBoolean("highlightTurns",s.highlightTurns).putBoolean("highlightRoad",s.highlightRoad)
                .putBoolean("highlightBeeps",s.highlightBeeps).putBoolean("highlightSpeed",s.highlightSpeed)
                .putBoolean("bumps",s.bumps).putBoolean("restrictions",s.restrictions).putInt("distance",s.distance)
                .putString("policeBaseNotice",s.policeBaseNotice.name).apply()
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

class NativeAlertSettingsActivity:GpsActivity() {
    private val output=VoiceOutput(this)
    private var sample:TextToSpeech?=null
    private var previewId=0
    private val preview=RoadChime(this)
    private val handler=Handler(Looper.getMainLooper())
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        window.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN)
        val current=NativeAlertSettings.load(this)
        fun dp(n:Int)=(n*resources.displayMetrics.density+0.5f).toInt()
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(dp(18),dp(8),dp(18),dp(12)) }
        fun heading(value:String)=TextView(this).apply {
            text=value;textSize=19f;setTextColor(palette.ink)
            setTypeface(typeface,android.graphics.Typeface.BOLD)
            setPadding(0,dp(16),0,dp(8))
            root.addView(this)
        }
        fun label(value:String)=TextView(this).apply { text=value;textSize=16f;setPadding(0,12,0,12);root.addView(this) }
        fun check(value:String,enabled:Boolean)=CheckBox(this).apply { text=value;isChecked=enabled;root.addView(this) }
        heading("Alarme de velocidade")
        label("Até quantos km/h você quer dirigir?")
        val personal=EditText(this).apply {
            inputType=android.text.InputType.TYPE_CLASS_NUMBER
            filters=arrayOf(android.text.InputFilter.LengthFilter(3))
            hint="Ex. 88 km/h"
            setSingleLine()
            setText(current.personalLimit?.toString().orEmpty())
            root.addView(this)
        }
        label("Com 88, o alarme começa aos 89 km/h. Deixe em branco para desligar o limite pessoal.")
        val cameraAlarm=check("Avisar ao exceder o limite do radar à frente",current.cameraAlarm)
        label("Ative o monitoramento do GPS. Vale o menor limite. Quanto maior o excesso, mais forte e rápido fica o toque. O alarme usa o volume de mídia e funciona à parte dos avisos de estrada.")
        heading("Como receber avisos da estrada")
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
        heading("Pontos de atenção")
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
        label("Aviso de base policial fixa na rota")
        val baseModes=PoliceBaseNotice.entries
        val baseNotice=Spinner(this).apply {
            adapter=ArrayAdapter(this@NativeAlertSettingsActivity,android.R.layout.simple_spinner_dropdown_item,baseModes.map { it.label })
            setSelection(baseModes.indexOf(current.policeBaseNotice))
            root.addView(this)
        }
        label("Aviso por voz durante a viagem, sem repetir por reconexão. Base cadastrada não indica fiscalização ativa.")
        heading("Som sobre a música")
        label("Desmarcado, o aviso acompanha o volume de mídia. Marque para destacar o aviso e baixar a música por alguns instantes, inclusive no Bluetooth. Depende do aplicativo de música.")
        val turns=check("Destacar voz das manobras",current.highlightTurns)
        val road=check("Destacar voz dos avisos da estrada",current.highlightRoad)
        val beeps=check("Destacar bipes de radar e lombada",current.highlightBeeps)
        val speed=check("Destacar alarme de velocidade",current.highlightSpeed)
        heading("Som e navegação")
        val voice=check("Voz das manobras",current.voice)
        root.addView(Button(this).apply {
            text="Testar voz"
            setOnClickListener { testVoice(turns.isChecked) }
        })
        root.addView(Button(this).apply {
            text="Testar voz da estrada"
            setOnClickListener { testVoice(road.isChecked,true) }
        })
        val volumeText=label("Volume máximo dos bipes e do alarme • ${current.volume}%")
        val volume=SeekBar(this).apply {
            max=100;progress=current.volume
            setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener {
                override fun onStartTrackingTouch(bar:SeekBar?)=Unit
                override fun onStopTrackingTouch(bar:SeekBar?)=Unit
                override fun onProgressChanged(bar:SeekBar?,progress:Int,fromUser:Boolean){volumeText.text="Volume máximo dos bipes e do alarme • $progress%"}
            });root.addView(this)
        }
        root.addView(Button(this).apply {
            text="Testar alarme de velocidade"
            setOnClickListener {
                stopPreview()
                val base=personal.text.toString().toIntOrNull()?:88
                fun sample(excess:Int) {
                    val warning=SpeedWarning(base,excess)
                    if(!preview.play(SpeedWarning.samples,warning.level(volume.progress),guidance=true,highlight=speed.isChecked)) {
                        Toast.makeText(this@NativeAlertSettingsActivity,"Confira o volume de mídia, o alarme e o modo silencioso.",Toast.LENGTH_SHORT).show()
                        return
                    }
                    if(excess<11)handler.postDelayed({ sample(excess+5) },warning.intervalMs)
                    else handler.postDelayed({stopPreview()},500)
                }
                sample(1)
            }
        })
        label("Na opção Voz e bipes, o bip duplo começa a até 500 m do radar e acelera a 300 m e a 150 m, respeitando a distância selecionada.")
        root.addView(Button(this).apply { text="Testar bip";setOnClickListener {
            stopPreview()
            fun pair(index:Int) {
                if(!preview.play(RadarTone.samples,volume.progress,guidance=true,highlight=beeps.isChecked)) {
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
        heading("GPS em segundo plano")
        label("Se os avisos pararem quando a tela apagar, confira o sinal e as opções de bateria do Android.")
        root.addView(Button(this).apply {
            text="Verificar GPS e bateria"
            setOnClickListener { startActivity(Intent(this@NativeAlertSettingsActivity,NativeMonitorActivity::class.java)) }
        })
        val actions=LinearLayout(this).apply {
            setPadding(dp(12),dp(6),dp(12),dp(6))
            setBackgroundColor(palette.surface)
            elevation=dp(6).toFloat()
        }
        actions.addView(Button(this).apply {
            text="Cancelar"
            tone(ActionTone.CANCEL)
            setOnClickListener { finish() }
        },LinearLayout.LayoutParams(0,-1,1f))
        val save=Button(this).apply {
            text="Salvar alertas"
            tone(ActionTone.SAVE)
            setOnClickListener {
                val limit=personal.text.toString().trim().toIntOrNull()
                if(personal.text.isNotBlank() && (limit==null || limit<=0)) {
                    personal.error="Informe um valor positivo ou deixe em branco."
                    personal.requestFocus()
                    return@setOnClickListener
                }
                val mode=modes.entries.first { it.value.isChecked }.key
                NativeAlertSettings.save(this@NativeAlertSettingsActivity,NativeAlertSettings(radar.isChecked,voice.isChecked,
                    volume.progress,bumps.isChecked,restrictions.isChecked,distances[distance.selectedItemPosition],mode,limit,cameraAlarm.isChecked,
                    turns.isChecked,road.isChecked,beeps.isChecked,speed.isChecked,baseModes[baseNotice.selectedItemPosition]))
                if(mode==RoadDelivery.SYSTEM && android.os.Build.VERSION.SDK_INT>=33 &&
                    checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
                    requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),303)
                else saved()
            }
        }
        actions.addView(save,LinearLayout.LayoutParams(0,-1,1.3f))
        label("As mudanças valem a partir da próxima posição do GPS. Configure com o veículo parado.")
        setForm(LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            addView(ScrollView(this@NativeAlertSettingsActivity).apply { addView(root) },LinearLayout.LayoutParams(-1,0,1f))
            addView(actions,-1,-2)
        })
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
    private fun testVoice(highlight:Boolean,road:Boolean=false) {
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
                val prompt=if(road)"Radar a quinhentos metros." else RouteLanguage.PT.prompt(300,"Vire à direita.")
                if(output.speak(engine,"Teste de voz. $prompt",highlight,TextToSpeech.QUEUE_FLUSH)==TextToSpeech.ERROR)
                    explain("Não foi possível reproduzir o teste. Confira a síntese de voz do Android.")
            }
        }
    }
    private fun stopPreview(){
        previewId++
        handler.removeCallbacksAndMessages(null)
        preview.stop()
        output.clear()
        sample?.stop()
        sample?.shutdown()
        sample=null
    }
    override fun onPause(){stopPreview();super.onPause()}
}
