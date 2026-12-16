package com.gpscaminhoneiroseguro

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.widget.*
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Handler
import android.os.Looper
import android.app.NotificationManager
import android.content.Intent
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

data class NativeAlertSettings(val radar:Boolean=true,val voice:Boolean=true,val sound:Boolean=true,val volume:Int=85,
    val bumps:Boolean=true,val restrictions:Boolean=true,val distance:Int=1500) {
    fun preferences():JSONObject=JSONObject().put("enabled",true).put("background",true)
        .put("radar",radar).put("speed_bump",bumps).put("policia",false)
        .put("restriction",restrictions).put("balanca",false)
        .put("volumes",JSONArray(listOf(volume*25/85,volume*55/85,volume).map { it.coerceIn(0,100) }))
    companion object {
        fun load(c:Context):NativeAlertSettings {
            val p=c.getSharedPreferences("native_alert_settings",Context.MODE_PRIVATE)
            return NativeAlertSettings(p.getBoolean("radar",true),p.getBoolean("voice",true),p.getBoolean("sound",true),p.getInt("volume",85).coerceIn(0,100),
                p.getBoolean("bumps",true),p.getBoolean("restrictions",true),p.getInt("distance",1500).coerceIn(250,1500))
        }
        fun save(c:Context,s:NativeAlertSettings) {
            c.getSharedPreferences("native_alert_settings",Context.MODE_PRIVATE).edit().putBoolean("radar",s.radar)
                .putBoolean("voice",s.voice).putBoolean("sound",s.sound).putInt("volume",s.volume.coerceIn(0,100))
                .putBoolean("bumps",s.bumps).putBoolean("restrictions",s.restrictions).putInt("distance",s.distance).apply()
        }
    }
}

class NativeAlertSettingsActivity:Activity() {
    private var preview:ToneGenerator?=null
    private val handler=Handler(Looper.getMainLooper())
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        val current=NativeAlertSettings.load(this)
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24) }
        fun label(value:String)=TextView(this).apply { text=value;textSize=16f;setPadding(0,12,0,12);root.addView(this) }
        fun check(value:String,enabled:Boolean)=CheckBox(this).apply { text=value;isChecked=enabled;root.addView(this) }
        label("Configurações de alertas")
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
        val voice=check("Aviso por voz",current.voice)
        val sound=check("Bipes persistentes",current.sound)
        val volumeText=label("Intensidade do bip: ${current.volume}%")
        val volume=SeekBar(this).apply {
            max=100;progress=current.volume
            setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener {
                override fun onStartTrackingTouch(bar:SeekBar?)=Unit
                override fun onStopTrackingTouch(bar:SeekBar?)=Unit
                override fun onProgressChanged(bar:SeekBar?,progress:Int,fromUser:Boolean){volumeText.text="Intensidade do bip: $progress%"}
            });root.addView(this)
        }
        label("Bipes de radar nos últimos 500 m, dentro da distância selecionada. A distância depende da posição e do sentido estimado.")
        root.addView(Button(this).apply { text="Testar bip";setOnClickListener {
            val am=getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val nm=getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if(am.ringerMode!=AudioManager.RINGER_MODE_NORMAL || nm.currentInterruptionFilter!=NotificationManager.INTERRUPTION_FILTER_ALL || am.getStreamVolume(AudioManager.STREAM_NOTIFICATION)==0) {
                Toast.makeText(this@NativeAlertSettingsActivity,"Verifique o modo silencioso e Não perturbe.",Toast.LENGTH_SHORT).show()
            } else {
                stopPreview()
                runCatching {
                    preview=ToneGenerator(AudioManager.STREAM_NOTIFICATION,volume.progress)
                    preview?.startTone(ToneGenerator.TONE_PROP_BEEP,300)
                    handler.postDelayed({stopPreview()},500)
                }
            }
        } })
        root.addView(Button(this).apply { text="Configurações de notificações do Android";setOnClickListener {
            startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,packageName))
        } })
        root.addView(Button(this).apply { text="Salvar alertas";setOnClickListener {
            NativeAlertSettings.save(this@NativeAlertSettingsActivity,NativeAlertSettings(radar.isChecked,voice.isChecked,sound.isChecked,volume.progress,bumps.isChecked,restrictions.isChecked,distances[distance.selectedItemPosition]))
            Toast.makeText(this@NativeAlertSettingsActivity,"Salvo. Reinicie o monitoramento para aplicar.",Toast.LENGTH_LONG).show()
        } })
        label("A prévia é um bip simples. As preferências se aplicam na próxima sessão. Não configure enquanto dirige.")
        setContentView(ScrollView(this).apply { addView(root) })
    }
    private fun stopPreview(){handler.removeCallbacksAndMessages(null);preview?.release();preview=null}
    override fun onPause(){stopPreview();super.onPause()}
}
