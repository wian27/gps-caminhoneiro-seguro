package com.gpscaminhoneiroseguro

import android.app.Activity
import android.os.Bundle
import android.text.InputType
import android.widget.*
import android.view.View
import android.text.TextWatcher
import android.text.Editable
import org.json.JSONArray

/** Local planning with explicit online preview and account synchronization. */
class NativeTripSettingsActivity:Activity() {
    private val preview by lazy { NativeTripPreview(this) }
    override fun onDestroy(){preview.close();super.onDestroy()}
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24) }
        val saved=NativeTruckProfile.load(this)
        val planning=intent.getBooleanExtra("plan",false)
        if(planning && saved!=null && saved.routingProblem()==null) {
            showPlanner()
        } else {
            showTruckSettings(saved,planning)
        }
        val scroll=ScrollView(this).apply { addView(root) }
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(scroll) { view,insets ->
            val safe=insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars() or androidx.core.view.WindowInsetsCompat.Type.displayCutout())
            view.setPadding(safe.left,safe.top,safe.right,safe.bottom)
            insets
        }
        setContentView(scroll)
    }

    private lateinit var root:LinearLayout
    private fun title(s:String) {
        root.addView(TextView(this).apply { text=s;textSize=18f;setPadding(0,16,0,8) })
    }
    private fun edit(hintText:String,type:Int,value:String=""):EditText=EditText(this).apply {
        if(hintText!="Digite município ou UF")root.addView(TextView(this@NativeTripSettingsActivity).apply {
            text=hintText
            setPadding(0,14,0,0)
        })
        hint=hintText;inputType=type;setText(value);root.addView(this)
    }

    private fun showTruckSettings(saved:NativeTruckProfile?,planning:Boolean) {
        title(getString(R.string.truck_settings))
        if(planning)root.addView(TextView(this).apply {
            text="Complete o perfil para continuar o planejamento da viagem."
        })
        val name=edit("Nome do veículo",InputType.TYPE_CLASS_TEXT,saved?.name.orEmpty())
        val kinds=Spinner(this)
        val choices=listOf("Selecione o tipo de caminhão")+NativeTruckProfile.TYPES.filterNot { it=="Outro" }
        kinds.adapter=ArrayAdapter(this,android.R.layout.simple_spinner_dropdown_item,choices)
        kinds.setSelection(choices.indexOf(saved?.kind).coerceAtLeast(0));root.addView(kinds)
        val decimal=InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
        val height=edit("Altura total (m)",decimal,saved?.height?.toString()?:"")
        val width=edit("Largura total (m)",decimal,saved?.width?.toString()?:"")
        val length=edit("Comprimento total do conjunto (m)",decimal,saved?.length?.toString().orEmpty())
        val margin=edit("Margem de segurança (m)",decimal,(saved?.margin?:0.15).toString())
        val weight=edit("Peso bruto total combinado (t)",decimal,saved?.weight?.toString()?:"")
        val axles=edit("Número de eixos",InputType.TYPE_CLASS_NUMBER,saved?.axles?.toString()?:"")
        val axleLoad=edit("Peso no eixo mais carregado (t)",decimal,saved?.axleLoad?.toString().orEmpty())
        root.addView(TextView(this).apply { text="Use o maior peso por eixo do conjunto carregado. Não divida o PBTC pelo número de eixos." })
        val cargo=Spinner(this).apply {
            adapter=ArrayAdapter(this@NativeTripSettingsActivity,android.R.layout.simple_spinner_dropdown_item,
                listOf("Tipo de carga • selecione","Sem carga perigosa","Carga perigosa"))
            setSelection(when(saved?.hazardous){true->2;false->1;null->0})
            root.addView(this)
        }
        root.addView(TextView(this).apply { text="Peso por eixo e tipo de carga ficam no aparelho e são enviados ao motor de rotas ao calcular. A margem mínima de altura é de 10 cm." })
        val speed=edit("Limite de referência do veículo (km/h)",InputType.TYPE_CLASS_NUMBER,saved?.speed?.toString()?:"")
        val etaPrefs=NativeTruckProfile.local(this,"native_trip_eta")
        val average=edit("Velocidade média de viagem (km/h)",InputType.TYPE_CLASS_NUMBER,etaPrefs.getString("average","")?:"")
        root.addView(TextView(this).apply { text="Usada apenas para estimar a chegada, não como limite de velocidade." })
        val dirt=CheckBox(this).apply { text="Evitar estradas sem pavimento";isChecked=saved?.avoidDirt?:true };root.addView(dirt)
        val owner=NativeTruckProfile.uid(this)
        fun saveProfile():NativeTruckProfile? {
            if(owner!=NativeTruckProfile.uid(this)) { recreate();return null }
            if(kinds.selectedItemPosition==0) {
                root.post { (root.parent as? ScrollView)?.smoothScrollTo(0,0) }
                Toast.makeText(this,"Selecione caminhão rígido, carreta, bitrem ou rodotrem.",Toast.LENGTH_LONG).show()
                return null
            }
            fun number(e:EditText)=e.text.toString().replace(',','.').toDoubleOrNull()?:Double.NaN
            val p=NativeTruckProfile(kinds.selectedItem.toString(),number(height),number(width),number(weight),
                axles.text.toString().toIntOrNull()?:0,speed.text.toString().toIntOrNull()?:0,dirt.isChecked,
                name.text.toString().trim(),if(length.text.isBlank()) null else number(length),number(margin),
                if(axleLoad.text.isBlank())null else number(axleLoad),when(cargo.selectedItemPosition){1->false;2->true;else->null})
            if(p.axleLoad!=null && (p.axleLoad !in 0.001..minOf(p.weight,40.0) || p.axleLoad*p.axles+0.000001<p.weight)){
                axleLoad.requestFocus()
                axleLoad.error="O valor não é compatível com o PBTC e o número de eixos."
                return null
            }
            val avg=average.text.toString().trim()
            if(avg.isNotEmpty() && avg.toIntOrNull()?.let { it in 1..120 }!=true) {
                average.requestFocus()
                average.error="Informe uma média entre 1 e 120 km/h"
                return null
            }
            if(!NativeTruckProfile.save(this,p)) {
                Toast.makeText(this,"Confira dimensões, margem (0 a 2 m), peso, eixos e velocidade.",Toast.LENGTH_LONG).show()
                return null
            }
            etaPrefs.edit().putString("average",avg).apply()
            return p
        }
        root.addView(Button(this).apply {
            text=if(planning)"Salvar e continuar" else "Salvar no aparelho"
            setOnClickListener {
                val profile=saveProfile()?:return@setOnClickListener
                val problem=profile.routingProblem()
                if(problem!=null) {
                    Toast.makeText(this@NativeTripSettingsActivity,"Rascunho salvo. $problem",Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }
                val message=if(NavigationLocationService.nativeMonitoringActive)
                    "Perfil salvo. Reinicie o monitoramento para aplicar." else "Perfil salvo."
                Toast.makeText(this@NativeTripSettingsActivity,message,Toast.LENGTH_LONG).show()
                if(planning)recreate() else finish()
            }
        })
        NativeProfileSync(this,root,{ fields ->
            axleLoad.text.clear();cargo.setSelection(0)
            name.setText(fields["name"] as? String ?: "")
            val type=when(fields["vehicle_type"]) {
                "rigid" -> "Caminhão rígido"
                "articulated" -> saved?.takeIf { it.webType=="articulated" }?.kind?:"Carreta"
                else -> "Outro"
            }
            kinds.setSelection(choices.indexOf(type).coerceAtLeast(0))
            for((field,key) in listOf(height to "height_m",width to "width_m",weight to "pbtc_t",
                length to "length_m",axles to "axles",speed to "speed_limit_kmh",margin to "safety_margin_m")) {
                field.setText((fields[key] as? Number)?.toString() ?: if(key=="safety_margin_m") "0.15" else "")
            }
        },::saveProfile)
    }

    private fun showPlanner() {
        val owner=NativeTruckProfile.uid(this)
        title("Planejamento de viagem")
        val cities=runCatching {
            val a=assets.open("municipios.json").bufferedReader().use { JSONArray(it.readText()) }
            (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let { NativeCityIndex.City(it.optString("codigo_ibge"),it.optString("nome"),it.optString("uf")) } }
        }.getOrDefault(emptyList())
        val prefs=NativeTruckProfile.local(this,"native_trip_draft")
        prefs.edit().remove("origin_lat").remove("origin_lon").apply()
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
                            .remove("origin_lat").remove("origin_lon")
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
        val stops=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;visibility=View.GONE }
        val stopList=mutableListOf<NativeCityIndex.City>()
        runCatching {
            val arr=JSONArray(prefs.getString("waypoints","[]"))
            for(i in 0 until arr.length()) cities.firstOrNull { it.code==arr.getString(i) }?.let { stopList.add(it) }
        }
        val toggle=Button(this)
        val rows=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        fun refreshStops() {
            toggle.text="Paradas intermediárias ("+stopList.size+")"
            rows.removeAllViews()
            stopList.forEachIndexed { i,city ->
                rows.addView(Button(this).apply {
                    text="${i+1}. $city  • Remover"
                    setOnClickListener { stopList.removeAt(i);prefs.edit().putString("waypoints",JSONArray(stopList.map { it.code }).toString()).apply();refreshStops() }
                })
            }
        }
        toggle.setOnClickListener { stops.visibility=if(stops.visibility==View.VISIBLE) View.GONE else View.VISIBLE }
        root.addView(toggle);root.addView(stops);stops.addView(rows)
        val stopSearch=EditText(this).apply { hint="Adicionar município de parada";inputType=InputType.TYPE_CLASS_TEXT }
        stops.addView(stopSearch)
        val matches=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL };stops.addView(matches)
        stopSearch.addTextChangedListener(object:TextWatcher {
            override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int)=Unit
            override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int) {
                matches.removeAllViews()
                NativeCityIndex.search(cities,s?.toString().orEmpty(),8).forEach { city ->
                    matches.addView(Button(this@NativeTripSettingsActivity).apply {
                        text=city.toString()
                        setOnClickListener {
                            if(stopList.size>=10) { Toast.makeText(this@NativeTripSettingsActivity,"Limite inicial de 10 paradas.",Toast.LENGTH_SHORT).show();return@setOnClickListener }
                            stopList.add(city);prefs.edit().putString("waypoints",JSONArray(stopList.map { it.code }).toString()).apply()
                            stopSearch.setText("");refreshStops()
                        }
                    })
                }
            }
            override fun afterTextChanged(s:Editable?)=Unit
        })
        refreshStops()
        root.addView(Button(this).apply {
            text="Editar ordem da viagem"
            setOnClickListener {
                val gpsPoint=if(prefs.getString("origin_mode","")=="gps")
                    NativeCityIndex.City("GPS","Minha localização","GPS") else null
                val from=gpsPoint?:cities.firstOrNull { it.code==prefs.getString("origin",null) }
                val to=cities.firstOrNull { it.code==prefs.getString("destination",null) }
                if(from==null || to==null) {
                    Toast.makeText(this@NativeTripSettingsActivity,"Selecione origem e destino por município para editar a ordem.",Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }
                val ordered=(listOf(from)+stopList+listOf(to)).toMutableList()
                val editor=LinearLayout(this@NativeTripSettingsActivity).apply { orientation=LinearLayout.VERTICAL }
                fun redraw() {
                    editor.removeAllViews()
                    ordered.forEachIndexed { i,city ->
                        val row=LinearLayout(this@NativeTripSettingsActivity).apply { orientation=LinearLayout.HORIZONTAL }
                        row.addView(TextView(this@NativeTripSettingsActivity).apply {
                            text=(if(i==0)"Origem" else if(i==ordered.lastIndex)"Destino" else "Parada $i")+" • $city"
                        },LinearLayout.LayoutParams(0,LinearLayout.LayoutParams.WRAP_CONTENT,1f))
                        for(delta in listOf(-1,1)) row.addView(Button(this@NativeTripSettingsActivity).apply {
                            text=if(delta<0)"↑" else "↓";isEnabled=i+delta in ordered.indices && (gpsPoint==null || (i!=0 && i+delta!=0))
                            setOnClickListener { java.util.Collections.swap(ordered,i,i+delta);redraw() }
                        })
                        editor.addView(row)
                    }
                    editor.addView(Button(this@NativeTripSettingsActivity).apply {
                        text="Inverter viagem completa";isEnabled=gpsPoint==null;setOnClickListener { ordered.reverse();redraw() }
                    })
                }
                redraw()
                android.app.AlertDialog.Builder(this@NativeTripSettingsActivity).setTitle("Editar viagem")
                    .setView(ScrollView(this@NativeTripSettingsActivity).apply { addView(editor) })
                    .setNegativeButton("Cancelar",null)
                    .setPositiveButton("Salvar"){_,_->
                        if(gpsPoint!=null && ordered.first()!=gpsPoint) {
                            Toast.makeText(this@NativeTripSettingsActivity,"Por enquanto, a localização atual deve permanecer como origem. Selecione um município para mover todos os pontos.",Toast.LENGTH_LONG).show()
                        } else {
                        val edit=prefs.edit().putString("origin",ordered.first().code).putString("origin_label",ordered.first().toString())
                            .putString("destination",ordered.last().code).putString("destination_label",ordered.last().toString())
                            .putString("waypoints",JSONArray(ordered.drop(1).dropLast(1).map { it.code }).toString())
                        if(gpsPoint!=null) edit.remove("origin").putString("origin_mode","gps").putString("origin_label","Minha localização")
                        else edit.putString("origin_mode","city").remove("origin_lat").remove("origin_lon")
                        edit.apply()
                        recreate()
                        }
                    }.show()
            }
        })
        stops.addView(TextView(this).apply { text="Até 10 paradas, na ordem selecionada." })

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
                        .putString("origin_mode","city").remove("origin_lat").remove("origin_lon")
                        .putString("waypoints",JSONArray(stopList.asReversed().map { it.code }).toString()).apply()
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
        root.addView(TextView(this).apply {
            text="A rota usa a configuração salva. Se o veículo ou a carga mudou, atualize o perfil pelo menu antes de calcular. A cobertura de restrições é parcial."
        })
        root.addView(Button(this).apply {
            text="Calcular rota de caminhão"
            setOnClickListener {
                val screen=this@NativeTripSettingsActivity
                if(owner!=NativeTruckProfile.uid(screen)) {
                    finish()
                    return@setOnClickListener
                }
                val profile=NativeTruckProfile.load(screen)
                if(profile==null || profile.routingProblem()!=null) {
                    recreate()
                    return@setOnClickListener
                }
                preview.calculate(this,cities,stopList.toList(),profile)
            }
        })
    }
}
