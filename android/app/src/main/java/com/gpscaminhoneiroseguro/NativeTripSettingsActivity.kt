package com.gpscaminhoneiroseguro

import android.os.Bundle
import android.text.InputType
import android.widget.*
import android.view.View
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.inputmethod.InputMethodManager
import androidx.core.widget.doAfterTextChanged
import kotlinx.coroutines.*
import org.json.JSONArray
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source

/** Local planning with explicit online preview and account synchronization. */
class NativeTripSettingsActivity:GpsActivity() {
    private val preview by lazy { NativeTripPreview(this) }
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
    private val chooser by lazy { MapDestinations(this) {} }
    private var gps:TripLocation?=null
    private var useGps=false
    private var foreground=false
    private var refreshAccount:(()->Unit)?=null
    override fun onStart() {
        super.onStart()
        foreground=true
        refreshAccount?.invoke()
        if(useGps)gps?.start(false)
    }
    override fun onStop() {
        foreground=false
        gps?.stop()
        super.onStop()
    }
    override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<out String>,grantResults:IntArray) {
        super.onRequestPermissionsResult(requestCode,permissions,grantResults)
        if(requestCode==TripLocation.REQUEST && useGps && foreground && !isFinishing)gps?.start(false)
    }
    override fun onDestroy(){
        scope.cancel()
        chooser.close()
        preview.close()
        super.onDestroy()
    }
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24) }
        val planning=intent.getBooleanExtra("plan",false)
        if(planning) {
            showPlanner()
        } else {
            showTruckSettings(NativeTruckProfile.load(this))
        }
        val scroll=ScrollView(this).apply { addView(root) }
        setForm(scroll)
    }

    private lateinit var root:LinearLayout
    private fun title(s:String) {
        root.addView(TextView(this).apply { text=s;textSize=18f;setPadding(0,16,0,8) })
    }
    private fun edit(hintText:String,type:Int,value:String=""):EditText=EditText(this).apply {
        root.addView(TextView(this@NativeTripSettingsActivity).apply {
            text=hintText
            setPadding(0,14,0,0)
        })
        hint=hintText;inputType=type
        if(type==(InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL)) {
            keyListener=android.text.method.DigitsKeyListener.getInstance("0123456789,.")
            setRawInputType(type)
        }
        setText(value);root.addView(this)
    }

    private fun showTruckSettings(saved:NativeTruckProfile?) {
        title(getString(R.string.truck_settings))
        var owner=NativeTruckProfile.uid(this)
        val account=TextView(this).apply { textSize=16f;setPadding(0,8,0,12) }
        root.addView(account)
        fun requireLogin() {
            if(NativeTruckProfile.uid(this)!=null) { recreate();return }
            ActionDialog(this,ActionTone.SAVE).setTitle("Você não está logado")
                .setMessage("Faça login para sincronizar seu veículo com a web. Você pode salvar no aparelho sem uma conta.")
                .setPositiveButton("Fazer login"){_,_->
                    startActivity(Intent(this,NativeAccountActivity::class.java).putExtra("returnToVehicle",true))
                }.setNegativeButton("Cancelar",null).show()
        }
        val name=edit("Nome do veículo",InputType.TYPE_CLASS_TEXT,saved?.name.orEmpty())
        val kinds=Spinner(this)
        val choices=listOf("Selecione o tipo de caminhão")+NativeTruckProfile.TYPES.filterNot { it=="Outro" }
        kinds.adapter=ArrayAdapter(this,android.R.layout.simple_spinner_dropdown_item,choices)
        kinds.setSelection(choices.indexOf(saved?.kind).coerceAtLeast(0));root.addView(kinds)
        val decimal=InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
        val height=edit("Altura total (m)",decimal,saved?.height?.toString()?:"")
        val width=edit("Largura total (m)",decimal,saved?.width?.toString()?:"")
        val length=edit("Comprimento total do conjunto (m)",decimal,saved?.length?.toString().orEmpty())
        val radius=edit("Raio mínimo de giro (m) • opcional",decimal,saved?.turnRadius?.toString().orEmpty())
        radius.hint="Deixe em branco se não souber"
        root.addView(Button(this).apply {
            text="ⓘ  Como calcular o raio de giro?"
            isAllCaps=false
            setTextColor(palette.accent)
            setOnClickListener {
                AlertDialog.Builder(this@NativeTripSettingsActivity)
                    .setTitle("Raio mínimo de giro")
                    .setMessage("É o raio da curva mais fechada que o conjunto consegue fazer. Use a trajetória do centro do eixo dianteiro como referência.\n\n"+
                        "Se a ficha técnica ou o estudo de manobra informar o diâmetro dessa trajetória, divida por 2. Exemplo ilustrativo • 26 m de diâmetro ÷ 2 = 13 m de raio. Se já informar o raio, use o valor direto.\n\n"+
                        "O diâmetro entre paredes ou das rodas externas usa outra referência. O comprimento da carreta sozinho não basta. Se tiver dúvida, deixe em branco e consulte o fabricante ou a frota.\n\n"+
                        "O GPS compara o raio com o traçado do mapa. A carreta pode fechar por dentro da curva. Largura livre, obstáculos e espaço de manobra exigem conferência no local.")
                    .setPositiveButton("Entendi",null).show()
            }
        })
        root.addView(TextView(this).apply {
            text="O GPS avisa sobre curvas apertadas sem bloquear a rota. Sem o raio, avisa sobre retornos muito fechados. A medida fica neste aparelho."
        })
        val margin=edit("Margem de segurança (m)",decimal,(saved?.margin?:0.15).toString())
        val weight=edit("Peso total do conjunto (PBTC)",decimal,saved?.weight?.toString().orEmpty()).apply {
            hint="Ex.: 74 t ou 74000 kg"
        }
        val weightUnit=Spinner(this).apply {
            adapter=ArrayAdapter(this@NativeTripSettingsActivity,android.R.layout.simple_spinner_dropdown_item,
                listOf("Toneladas (t)","Quilogramas (kg)"))
            root.addView(this)
        }
        root.addView(TextView(this).apply {
            text="Escolha a unidade e digite sem separador de milhar: 74 t = 74000 kg. O motor usa toneladas."
        })
        val axles=edit("Número de eixos",InputType.TYPE_CLASS_NUMBER,saved?.axles?.toString()?:"")
        val cargo=Spinner(this).apply {
            adapter=ArrayAdapter(this@NativeTripSettingsActivity,android.R.layout.simple_spinner_dropdown_item,
                listOf("Tipo de carga • selecione","Sem carga perigosa","Carga perigosa"))
            setSelection(when(saved?.hazardous){true->2;false->1;null->0})
            root.addView(this)
        }
        root.addView(TextView(this).apply { text="O tipo de carga fica no aparelho e é enviado ao motor de rotas ao calcular. A margem mínima de altura é de 10 cm." })
        val speed=edit("Limite de referência do veículo (km/h)",InputType.TYPE_CLASS_NUMBER,saved?.speed?.toString()?:"")
        val etaPrefs=NativeTruckProfile.local(this,"native_trip_eta")
        val average=edit("Velocidade média de viagem (km/h)",InputType.TYPE_CLASS_NUMBER,etaPrefs.getString("average","")?:"")
        root.addView(TextView(this).apply { text="Usada apenas para estimar a chegada, não como limite de velocidade." })
        val dirt=CheckBox(this).apply { text="Evitar estradas sem pavimento";isChecked=saved?.avoidDirt?:true };root.addView(dirt)
        fun saveProfile():NativeTruckProfile? {
            // An offline/local profile is available to a guest. Only web sync requires login.
            if(owner!=NativeTruckProfile.uid(this)) { recreate();return null }
            if(kinds.selectedItemPosition==0) {
                root.post { (root.parent as? ScrollView)?.smoothScrollTo(0,0) }
                Toast.makeText(this,"Selecione caminhão rígido, carreta, bitrem ou rodotrem.",Toast.LENGTH_LONG).show()
                return null
            }
            fun number(e:EditText)=e.text.toString().replace(',','.').toDoubleOrNull()?:Double.NaN
            val turnRadius=if(radius.text.isBlank())null else number(radius)
            if(turnRadius!=null && (!turnRadius.isFinite() || turnRadius<=number(width)/2 || turnRadius>1000)) {
                radius.error="Confira o raio em metros. Ele deve superar metade da largura. Em caso de dúvida, deixe em branco."
                radius.requestFocus()
                return null
            }
            val parsedWeight=PbtcInput.parse(weight.text.toString(),weightUnit.selectedItemPosition==1)
            if(parsedWeight.suggestedKg!=null) {
                val t=parsedWeight.suggestedKg
                AlertDialog.Builder(this).setTitle("Confirmar unidade do PBTC")
                    .setMessage("Você digitou ${weight.text} no campo em toneladas. Confirma que são quilogramas e que o PBTC real é $t t?")
                    .setNegativeButton("Corrigir",null)
                    .setPositiveButton("Confirmar kg"){_,_->
                        weight.setText(t.toString())
                        weightUnit.setSelection(0)
                        weight.error=null
                        Toast.makeText(this,"Peso convertido. Confira e toque em Salvar.",Toast.LENGTH_LONG).show()
                    }.show()
                return null
            }
            if(parsedWeight.tonnes==null) {
                weight.error=parsedWeight.error
                weight.requestFocus()
                return null
            }
            val p=NativeTruckProfile(kinds.selectedItem.toString(),number(height),number(width),parsedWeight.tonnes,
                axles.text.toString().toIntOrNull()?:0,speed.text.toString().toIntOrNull()?:0,dirt.isChecked,
                name.text.toString().trim(),if(length.text.isBlank()) null else number(length),number(margin),
                when(cargo.selectedItemPosition){1->false;2->true;else->null},turnRadius)
            val avg=average.text.toString().trim()
            if(avg.isNotEmpty() && avg.toIntOrNull()?.let { it in 1..120 }!=true) {
                average.requestFocus()
                average.error="Informe uma média entre 1 e 120 km/h"
                return null
            }
            val invalid=p.invalidField()
            if(invalid!=null) {
                val field=mapOf("name" to name,"height" to height,"width" to width,"length" to length,
                    "radius" to radius,"margin" to margin,"weight" to weight,"axles" to axles,"speed" to speed)[invalid]
                field?.error=p.validationProblem()
                field?.requestFocus()
                Toast.makeText(this,p.validationProblem(),Toast.LENGTH_LONG).show()
                return null
            }
            if(!NativeTruckProfile.save(this,p)) {
                Toast.makeText(this,"Não foi possível gravar no aparelho. Tente novamente.",Toast.LENGTH_LONG).show()
                return null
            }
            // The stored and synchronized weight is always tonnes, not the display unit.
            weightUnit.setSelection(0)
            weight.setText(p.weight.toString())
            NativeTruckProfile.local(this,"native_trip_eta").edit().putString("average",avg).apply()
            return p
        }
        root.addView(Button(this).apply {
            text="Salvar no aparelho"
            tone(ActionTone.SAVE)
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
                finish()
            }
        })
        val sync=NativeProfileSync(this,root,{ fields ->
            cargo.setSelection(0)
            weightUnit.setSelection(0)
            radius.text.clear()
            name.setText(fields["name"] as? String ?: "")
            val type=when(fields["vehicle_type"]) {
                "rigid" -> "Caminhão rígido"
                "articulated" -> saved?.takeIf { it.webType=="articulated" }?.kind?:"Carreta"
                else -> "Outro"
            }
            kinds.setSelection(choices.indexOf(type).coerceAtLeast(0))
            for((field,key) in listOf(height to "height_m",width to "width_m",weight to "pbtc_t",
                length to "length_m",axles to "axles",speed to "speed_limit_kmh",margin to "safety_margin_m")) {
                field.setText(VehicleSync.value(fields[key],key=="axles" || key=="speed_limit_kmh")
                    .ifEmpty { if(key=="safety_margin_m") "0.15" else "" })
            }
        },::saveProfile,::requireLogin)
        refreshAccount={
            val current=NativeTruckProfile.uid(this)
            if(owner!=null && current!=owner)recreate()
            else {
                if(owner!=current) { owner=current;sync.bind() }
                val email=if(current==null)null else runCatching {
                    com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.email
                }.getOrNull()
                account.text=if(current==null)"Perfil local • faça login apenas para sincronizar com a web."
                    else "Você está logado"+(email?.let { " • $it" }?:"")
                account.setTextColor(if(current==null)palette.warning else palette.accent)
            }
        }
    }

    private data class DraftStop(val city:NativeCityIndex.City,val point:RoadPoint?) {
        override fun toString()=city.toString()+(point?.let { " • "+SharedTripDraft.text(it) }.orEmpty())
    }
    private fun editOrder(cities:List<NativeCityIndex.City>,stopList:List<NativeCityIndex.City>) {
        val prefs=NativeTruckProfile.local(this,"native_trip_draft")
        val gpsPoint=if(prefs.getString("origin_mode","")=="gps")
            DraftStop(NativeCityIndex.City("GPS","Minha localização","GPS"),null) else null
        val from=gpsPoint?:cities.firstOrNull { it.code==prefs.getString("origin",null) }?.let { DraftStop(it,SharedTripDraft.origin(prefs)) }
        val to=cities.firstOrNull { it.code==prefs.getString("destination",null) }?.let {
            DraftStop(it,prefs.getString("shared_point",null)?.let { value->TripItinerary.parseGate(value) })
        }
        if(from==null || to==null) {
            Toast.makeText(this@NativeTripSettingsActivity,"Selecione origem e destino para editar a ordem.",Toast.LENGTH_LONG).show()
            return
        }
        val points=SharedTripDraft.stops(prefs,stopList)
        val ordered=(listOf(from)+stopList.mapIndexed { i,city->DraftStop(city,points[i]) }+listOf(to)).toMutableList()
        val editor=LinearLayout(this@NativeTripSettingsActivity).apply { orientation=LinearLayout.VERTICAL }
        fun redraw() {
            editor.removeAllViews()
            ordered.forEachIndexed { i,stop ->
                val row=LinearLayout(this@NativeTripSettingsActivity).apply { orientation=LinearLayout.HORIZONTAL }
                row.addView(TextView(this@NativeTripSettingsActivity).apply {
                    text=(if(i==0)"Origem" else if(i==ordered.lastIndex)"Destino" else "Parada $i")+" • $stop"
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
        ActionDialog(this@NativeTripSettingsActivity,ActionTone.SAVE).setTitle("Editar viagem")
            .setView(ScrollView(this@NativeTripSettingsActivity).apply { addView(editor) })
            .setNegativeButton("Cancelar",null)
            .setNeutralButton("Limpar planejamento"){_,_->
                prefs.edit().clear().apply()
                finish()
            }
            .setPositiveButton("Salvar"){_,_->
                if(gpsPoint!=null && ordered.first()!=gpsPoint) {
                    Toast.makeText(this@NativeTripSettingsActivity,"A localização atual deve permanecer como origem.",Toast.LENGTH_LONG).show()
                } else {
                    val last=ordered.last()
                    val edit=prefs.edit().putString("destination",last.city.code).putString("destination_label",last.city.toString())
                    if(last.point!=null)edit.putString("shared_point",SharedTripDraft.text(last.point)) else edit.remove("shared_point")
                    val first=ordered.first()
                    SharedTripDraft.writeOrigin(edit,first.city.takeUnless { first==gpsPoint },first.point)
                    val middle=ordered.drop(1).dropLast(1)
                    SharedTripDraft.writeStops(edit,middle.map { it.city },middle.map { it.point })
                    edit.apply()
                    recreate()
                }
            }.show()
    }

    private fun dp(n:Int)=(n*resources.displayMetrics.density).toInt()
    private val green get()=palette.accent
    private fun panel(color:Int)=GradientDrawable().apply { setColor(color);cornerRadius=dp(14).toFloat() }
    private fun Button.withIcon(id:Int)=apply {
        val icon=getDrawable(id)?.mutate()?.apply { setTint(green) }
        setCompoundDrawablesRelativeWithIntrinsicBounds(icon,null,null,null)
        compoundDrawablePadding=dp(10)
        gravity=Gravity.START or Gravity.CENTER_VERTICAL
    }
    private fun caption(text:String) {
        root.addView(TextView(this).apply {
            this.text=text
            textSize=14f
            setTextColor(palette.muted)
            setTypeface(typeface,android.graphics.Typeface.BOLD)
            setPadding(dp(2),dp(12),0,dp(6))
        })
    }
    private fun action(label:String,primary:Boolean=false,click:()->Unit)=
        Button(this,null,android.R.attr.borderlessButtonStyle).apply {
            text=label
            isAllCaps=false
            textSize=16f
            minHeight=dp(50)
            setTextColor(if(primary)Color.WHITE else green)
            if(primary)tone(ActionTone.SAVE)
            setOnClickListener { click() }
        }

    private fun showPlanner() {
        val owner=NativeTruckProfile.uid(this)
        val prefs=NativeTruckProfile.local(this,"native_trip_draft")
        prefs.edit().remove("origin_lat").remove("origin_lon").apply()
        root.setPadding(dp(20),dp(16),dp(20),dp(16))
        root.addView(TextView(this).apply {
            text="Traçar rota"
            textSize=25f
            setTextColor(green)
            setTypeface(typeface,android.graphics.Typeface.BOLD)
            setPadding(0,0,0,dp(12))
        })
        val loading=TextView(this).apply { text="Carregando municípios…" }
        root.addView(loading)
        val cancel=action("Cancelar"){ finish() }.apply { tone(ActionTone.CANCEL) }
        root.addView(cancel)
        scope.launch {
            val cities=try { chooser.municipalities() }
                catch(e:CancellationException){ throw e }
                catch(_:Exception){ emptyList() }
            if(isFinishing || owner!=NativeTruckProfile.uid(this@NativeTripSettingsActivity))return@launch
            if(cities.isEmpty()) {
                loading.text="Catálogo de municípios indisponível."
                return@launch
            }
            root.removeView(cancel)
            root.removeView(loading)
            routeFields(cities)
        }
    }

    private var gateResult:((Intent)->Unit)?=null
    @Deprecated("Activity result API")
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        if(requestCode==472 && resultCode==RESULT_OK && data!=null)gateResult?.invoke(data)
    }

    private fun routeFields(cities:List<NativeCityIndex.City>) {
        val owner=NativeTruckProfile.uid(this)
        val prefs=NativeTruckProfile.local(this,"native_trip_draft")
        val byCode=cities.associateBy { it.code }
        val destination=byCode[prefs.getString("destination",null)]
        var origin=byCode[prefs.getString("origin",null)]
        useGps=prefs.getString("origin_mode","")=="gps"
        var originPoint=SharedTripDraft.origin(prefs).takeIf { !useGps && origin!=null }
        val stops=mutableListOf<NativeCityIndex.City>()
        val codes=runCatching { JSONArray(prefs.getString("waypoints","[]")) }.getOrDefault(JSONArray())
        for(i in 0 until codes.length())byCode[codes.optString(i)]?.let { stops.add(it) }
        val stopPoints=SharedTripDraft.stops(prefs,stops).toMutableList()

        caption("Destino")
        val target=action(destination?.toString()?:"Escolher destino") {
            chooser.open(hintText="Pesquisar destino") { city ->
                prefs.edit().remove("shared_point").putString("destination",city.code).putString("destination_label",city.toString()).apply()
                recreate()
            }
        }.withIcon(R.drawable.map_navigation).apply {
            background=panel(palette.selected)
            setPadding(dp(14),dp(10),dp(14),dp(10))
            contentDescription="Alterar destino, $text"
        }
        root.addView(target)
        root.addView(action("Pesquisar empresa no Google Maps") {
            chooser.companySearch(destination?.toString().orEmpty())
        })
        caption("Portaria de carga ou descarga (opcional)")
        val gateField=EditText(this).apply {
            hint="Exemplo -23.5505, -46.6333"
            setSingleLine()
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
            visibility=View.GONE
        }
        val gateLabel=TextView(this).apply { text="Sem portaria, a rota termina na referência do município." }
        val shared=prefs.getString("shared_point",null)
        if(shared!=null && destination!=null) {
            gateField.setText(shared)
            gateLabel.text="Ponto recebido • $shared. Confira o acesso antes de iniciar."
        }
        fun chooseGate(name:String,point:RoadPoint?) {
            prefs.edit().remove("shared_point").apply()
            gateField.setText(point?.pretty().orEmpty())
            gateField.visibility=View.GONE
            gateLabel.text=if(point==null)"Destino aproximado do município" else "Entrada selecionada • $name"
        }
        if(destination!=null) {
            val db=runCatching { FirebaseFirestore.getInstance() }.getOrNull()
            val selectGate=action("Escolher portaria cadastrada") {
                if(db==null)return@action
                db.collection("road_restrictions").whereEqualTo("record_type","truck_gate")
                    .whereEqualTo("state_code",destination.uf).get().addOnCompleteListener(this) { result ->
                        if(isFinishing || owner!=NativeTruckProfile.uid(this))return@addOnCompleteListener
                        if(!result.isSuccessful) {
                            Toast.makeText(this,"Não foi possível consultar as portarias.",Toast.LENGTH_LONG).show()
                            return@addOnCompleteListener
                        }
                        val options=result.result.documents.mapNotNull { doc ->
                            if(doc.getString("verification_status")!="verified" || doc.metadata.hasPendingWrites() ||
                                NativeCityIndex.normalize(doc.getString("city").orEmpty())!=destination.normalizedName)return@mapNotNull null
                            val pos=doc.getGeoPoint("location")?:return@mapNotNull null
                            if(pos.latitude !in -34.0..6.0 || pos.longitude !in -74.0..-28.0)return@mapNotNull null
                            Pair(listOfNotNull(doc.getString("name"),doc.getString("description")?.takeIf { it.isNotBlank() }).joinToString(" • "),
                                RoadPoint(pos.latitude,pos.longitude))
                        }.sortedBy { it.first }
                        AlertDialog.Builder(this).setTitle(if(options.isEmpty())"Nenhuma portaria em $destination" else "Escolha a entrada")
                            .setItems((options.map { it.first }+"Usar referência do município").toTypedArray()){_,i->
                                val item=options.getOrNull(i)
                                chooseGate(item?.first.orEmpty(),item?.second)
                            }.setNegativeButton("Voltar",null).show()
                    }
            }
            root.addView(selectGate)
            val register=action("Cadastrar portaria • GPS ou mapa") {
                startActivityForResult(Intent(this,GatePickerActivity::class.java)
                    .putExtra("city",destination.name).putExtra("uf",destination.uf).putExtra("code",destination.code),472)
            }.apply { visibility=View.GONE }
            root.addView(register)
            if(owner!=null)db?.collection("admin_users")?.document(owner)?.get(Source.SERVER)?.addOnSuccessListener(this) { doc ->
                if(owner==NativeTruckProfile.uid(this) && NativeAdminAccess.isAllowed(doc.getString("role")))register.visibility=View.VISIBLE
            }
            gateResult={ data ->
                if(owner==NativeTruckProfile.uid(this) && data.getStringExtra("uf")==destination.uf &&
                    NativeCityIndex.normalize(data.getStringExtra("city").orEmpty())==destination.normalizedName) {
                    chooseGate(data.getStringExtra("name").orEmpty(),RoadPoint(data.getDoubleExtra("lat",0.0),data.getDoubleExtra("lon",0.0)))
                } else Toast.makeText(this,"Portaria cadastrada em outro município. Confira o destino.",Toast.LENGTH_LONG).show()
            }
        }
        root.addView(gateLabel)
        root.addView(action("Digitar coordenadas ou limpar") {
            gateField.visibility=View.VISIBLE
            gateLabel.text="Confirme a portaria. Deixe em branco para usar o município."
            gateField.requestFocus()
        })
        root.addView(gateField)
        caption("Origem")
        val field=EditText(this).apply {
            hint="Digite a cidade de origem"
            background=panel(palette.surface).apply { setStroke(dp(1),palette.border) }
            setPadding(dp(14),dp(12),dp(14),dp(12))
            minHeight=dp(52)
            textSize=16f
            setHintTextColor(palette.muted)
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            setSingleLine()
            setSelectAllOnFocus(true)
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
            setText(if(useGps)"Meu local" else origin?.toString().orEmpty())
        }
        root.addView(field)
        val originDetail=TextView(this).apply { setTextColor(palette.muted) }
        fun renderOriginPoint() {
            originDetail.text=originPoint?.let { "Ponto de origem recebido • "+SharedTripDraft.text(it) }.orEmpty()
            originDetail.visibility=if(originPoint!=null)View.VISIBLE else View.GONE
        }
        root.addView(originDetail)
        renderOriginPoint()
        val matches=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        root.addView(matches)
        val status=TextView(this).apply { setTextColor(palette.muted);visibility=View.GONE }
        status.doAfterTextChanged { status.visibility=if(it.isNullOrEmpty())View.GONE else View.VISIBLE }
        gps=TripLocation(this){if(status.text.toString()!=it)status.text=it}
        val next=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        fun refresh() {
            next.visibility=if((origin!=null || useGps) && destination!=null)View.VISIBLE else View.GONE
        }
        var lookup:Job?=null
        var filling=false
        fun select(city:NativeCityIndex.City?) {
            lookup?.cancel()
            matches.removeAllViews()
            origin=city
            originPoint=null
            renderOriginPoint()
            useGps=city==null
            val change=prefs.edit()
            SharedTripDraft.writeOrigin(change,city,null)
            if(city==null)gps?.start(true) else { gps?.stop();status.text="" }
            change.apply()
            filling=true
            field.setText(city?.toString()?:"Meu local")
            filling=false
            field.clearFocus()
            getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(field.windowToken,0)
            refresh()
        }
        root.addView(action("Meu local"){select(null)}.withIcon(R.drawable.map_my_location))
        root.addView(status)
        field.doAfterTextChanged { value ->
            if(filling)return@doAfterTextChanged
            lookup?.cancel()
            matches.removeAllViews()
            if(useGps || origin!=null) {
                gps?.stop()
                useGps=false
                origin=null
                originPoint=null
                renderOriginPoint()
                prefs.edit().remove("origin").remove("origin_mode").remove("origin_label").remove(SharedTripDraft.ORIGIN).apply()
                refresh()
            }
            val query=value.toString()
            status.text="Digite pelo menos duas letras e escolha uma cidade da lista."
            if(NativeCityIndex.normalize(query).length>=2)lookup=scope.launch {
                delay(120)
                val list=withContext(Dispatchers.Default) { NativeCityIndex.search(cities,query,8) }
                status.text=if(list.isEmpty())"Nenhum município encontrado." else ""
                list.forEach { city ->
                    matches.addView(action(city.toString()){select(city)}.apply { gravity=Gravity.START or Gravity.CENTER_VERTICAL })
                }
            }
        }
        if(useGps && foreground)gps?.start(false)

        next.addView(View(this).apply { setBackgroundColor(palette.border) },-1,dp(1))
        val rows=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        next.addView(rows)
        val add=action("Adicionar paradas") {}.withIcon(R.drawable.map_add)
        next.addView(add)
        fun renderStops() {
            rows.removeAllViews()
            add.isEnabled=stops.size<TripItinerary.MAX_STOPS
            add.text=if(add.isEnabled)"Adicionar paradas" else "Limite de 10 paradas"
            stops.forEachIndexed { i,city ->
                val exact=stopPoints[i]?.let { "\nPonto recebido • "+SharedTripDraft.text(it) }.orEmpty()
                rows.addView(action("${i+1}. $city$exact   ·   Remover") {
                    stops.removeAt(i)
                    stopPoints.removeAt(i)
                    prefs.edit().also { SharedTripDraft.writeStops(it,stops,stopPoints) }.apply()
                    renderStops()
                })
            }
        }
        add.setOnClickListener {
            chooser.open(hintText="Pesquisar parada") { city ->
                if(stops.size<TripItinerary.MAX_STOPS) {
                    stops.add(city)
                    stopPoints.add(null)
                    prefs.edit().also { SharedTripDraft.writeStops(it,stops,stopPoints) }.apply()
                    renderStops()
                }
            }
        }
        renderStops()
        next.addView(action("Editar ordem da viagem"){editOrder(cities,stops)}.withIcon(R.drawable.map_menu))
        next.addView(TextView(this).apply {
            text="A rota usa o perfil salvo do caminhão. A cobertura de restrições é parcial."
            setPadding(0,dp(8),0,dp(16))
        })
        next.addView(action("Traçar rotas",primary=true) {
            if(owner!=NativeTruckProfile.uid(this)) {
                finish()
            } else {
                val input=gateField.text.toString()
                val gate=TripItinerary.parseGate(input)
                if(input.isNotBlank() && gate==null) {
                    gateField.error="Confira a latitude e longitude no Brasil. Use o formato -23.5505, -46.6333."
                    gateField.requestFocus()
                    return@action
                }
                val trip=TripItinerary(useGps,origin,stops.toList(),destination,gate,shared!=null && input==shared,
                    originPoint,stopPoints.toList())
                trip.problem()?.let {
                    Toast.makeText(this,it,Toast.LENGTH_LONG).show()
                    return@action
                }
                val profile=NativeTruckProfile.load(this)
                val problem=profile?.routingProblem()
                if(profile==null || problem!=null) {
                    AlertDialog.Builder(this).setTitle("Confira o perfil do caminhão")
                        .setMessage((problem ?: "Ainda não há um perfil válido salvo neste aparelho. Informe o PBTC real, as medidas e a carga.")+" Sua origem, destino e paradas ficarão salvos.")
                        .setNegativeButton("Voltar",null)
                        .setPositiveButton("Configurar caminhão"){_,_->
                            startActivity(Intent(this,NativeTripSettingsActivity::class.java))
                        }.show()
                } else {
                    if(useGps)gps?.start(true)
                    preview.calculate(trip,profile,{gps?.planning()}) {
                        chooser.open(hintText="Pesquisar cidade de origem") { city ->
                            gps?.stop()
                            select(city)
                        }
                    }
                }
            }
        })
        root.addView(next)
        root.addView(action("Cancelar"){finish()}.apply { tone(ActionTone.CANCEL) })
        refresh()
    }
}

