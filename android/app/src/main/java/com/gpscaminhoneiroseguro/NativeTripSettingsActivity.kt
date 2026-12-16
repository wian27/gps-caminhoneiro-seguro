package com.gpscaminhoneiroseguro

import android.app.Activity
import android.os.Bundle
import android.text.InputType
import android.widget.*
import android.view.View
import android.text.TextWatcher
import android.text.Editable
import org.json.JSONArray

/** Offline profile and municipality selection. Selection is not a calculated route. */
class NativeTripSettingsActivity:Activity() {
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24) }
        fun title(s:String) { root.addView(TextView(this).apply { text=s;textSize=18f;setPadding(0,16,0,8) }) }
        fun edit(hintText:String,type:Int,value:String=""):EditText=EditText(this).apply {
            hint=hintText;inputType=type;setText(value);root.addView(this)
        }
        title("Perfil do caminhão")
        val saved=NativeTruckProfile.load(this)
        val kinds=Spinner(this)
        kinds.adapter=ArrayAdapter(this,android.R.layout.simple_spinner_dropdown_item,NativeTruckProfile.TYPES)
        kinds.setSelection(NativeTruckProfile.TYPES.indexOf(saved?.kind).coerceAtLeast(0));root.addView(kinds)
        val decimal=InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
        val height=edit("Altura total (m)",decimal,saved?.height?.toString()?:"")
        val width=edit("Largura total (m)",decimal,saved?.width?.toString()?:"")
        val weight=edit("Peso bruto total combinado (t)",decimal,saved?.weight?.toString()?:"")
        val axles=edit("Número de eixos",InputType.TYPE_CLASS_NUMBER,saved?.axles?.toString()?:"")
        val speed=edit("Limite de referência do veículo (km/h)",InputType.TYPE_CLASS_NUMBER,saved?.speed?.toString()?:"")
        val etaPrefs=getSharedPreferences("native_trip_eta",MODE_PRIVATE)
        val average=edit("Velocidade média de viagem (km/h)",InputType.TYPE_CLASS_NUMBER,etaPrefs.getString("average","")?:"")
        root.addView(TextView(this).apply { text="Usada apenas para estimar a chegada, não como limite de velocidade." })
        val dirt=CheckBox(this).apply { text="Evitar estradas de terra";isChecked=saved?.avoidDirt?:true };root.addView(dirt)
        root.addView(Button(this).apply { text="Salvar perfil";setOnClickListener {
            fun number(e:EditText)=e.text.toString().replace(',','.').toDoubleOrNull()?:Double.NaN
            val p=NativeTruckProfile(kinds.selectedItem.toString(),number(height),number(width),number(weight),
                axles.text.toString().toIntOrNull()?:0,speed.text.toString().toIntOrNull()?:0,dirt.isChecked)
            val averageText=average.text.toString().trim()
            if(averageText.isNotEmpty() && averageText.toIntOrNull()?.let { it in 1..120 }!=true) {
                average.error="Informe uma média entre 1 e 120 km/h"
                return@setOnClickListener
            }
            val ok=NativeTruckProfile.save(this@NativeTripSettingsActivity,p)
            if(ok) etaPrefs.edit().putString("average",averageText).apply()
            Toast.makeText(this@NativeTripSettingsActivity,if(ok) "Perfil salvo. Reinicie o monitoramento para aplicar." else "Confira todos os valores.",Toast.LENGTH_LONG).show()
        } })
        title("Planejamento de viagem • municípios offline")
        val cities=runCatching {
            val a=assets.open("municipios.json").bufferedReader().use { JSONArray(it.readText()) }
            (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let { NativeCityIndex.City(it.optString("codigo_ibge"),it.optString("nome"),it.optString("uf")) } }
        }.getOrDefault(emptyList())
        val prefs=getSharedPreferences("native_trip_draft",MODE_PRIVATE)
        fun cityField(label:String,key:String) {
            title(label)
            val field=edit("Digite município ou UF",InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS)
            field.importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
            val selected=TextView(this).apply { text=prefs.getString(key+"_label","Nenhum município selecionado") };root.addView(selected)
            if(key=="origin") root.addView(Button(this).apply {
                text="Usar minha localização"
                setOnClickListener {
                    val fix=NativeGnss.currentFix()
                    if(fix==null) {
                        Toast.makeText(this@NativeTripSettingsActivity,"Localização indisponível. Ative o GPS e aguarde um sinal preciso.",Toast.LENGTH_LONG).show()
                    } else {
                        prefs.edit().remove("origin").putString("origin_mode","gps")
                            .putString("origin_lat",fix.latitude.toString()).putString("origin_lon",fix.longitude.toString())
                            .putString("origin_label","Minha localização").apply()
                        selected.text="Minha localização";field.setText("")
                    }
                }
            })
            val suggestions=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL };root.addView(suggestions)
            field.addTextChangedListener(object:TextWatcher {
                override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int)=Unit
                override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int) {
                    suggestions.removeAllViews()
                    for(city in NativeCityIndex.search(cities,s?.toString()?:"",8)) suggestions.addView(Button(this@NativeTripSettingsActivity).apply {
                        text=city.toString();setOnClickListener {
                            prefs.edit().putString(key,city.code).putString(key+"_label",city.toString()).apply {
                                if(key=="origin") putString("origin_mode","city").remove("origin_lat").remove("origin_lon")
                            }.apply()
                            selected.text=city.toString();field.setText("");suggestions.removeAllViews()
                        }
                    })
                }
                override fun afterTextChanged(s:Editable?)=Unit
            })
        }
        cityField("Origem","origin");cityField("Destino","destination")
        root.addView(Button(this).apply {
            text="Inverter origem e destino"
            setOnClickListener {
                val from=prefs.getString("origin",null)
                val to=prefs.getString("destination",null)
                if(from.isNullOrBlank() || to.isNullOrBlank()) {
                    Toast.makeText(this@NativeTripSettingsActivity,"Selecione dois municípios para inverter.",Toast.LENGTH_SHORT).show()
                } else {
                    val fromLabel=prefs.getString("origin_label","")
                    val toLabel=prefs.getString("destination_label","")
                    prefs.edit().putString("origin",to).putString("origin_label",toLabel)
                        .putString("destination",from).putString("destination_label",fromLabel)
                        .putString("origin_mode","city").remove("origin_lat").remove("origin_lon").apply()
                    recreate()
                }
            }
        })
        root.addView(Button(this).apply {
            text="Limpar planejamento"
            setOnClickListener {
                prefs.edit().clear().apply()
                recreate()
            }
        })
        root.addView(TextView(this).apply { text="Rascunho salvo neste aparelho. Ainda não calcula rota, coordenadas ou tempo de viagem. Perfil não substitui sinalização e limites legais." })
        setContentView(ScrollView(this).apply { addView(root) })
    }
}
