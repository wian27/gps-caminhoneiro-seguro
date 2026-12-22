package com.gpscaminhoneiroseguro

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import java.util.Locale
import android.widget.*
import org.json.JSONObject
import java.io.File

/** Experimental offline planning: no fabricated graph, no navigation instructions. */
class NativeOfflineActivity:GpsActivity(){
    private var lastRemainingMeters:Double?=null
    private val etaSamples=java.util.ArrayDeque<Pair<Long,Double>>()
    private fun recordEtaSpeed(speedKmh:Double) {
        if(!speedKmh.isFinite() || speedKmh !in 10.0..120.0) return
        val now=android.os.SystemClock.elapsedRealtime()
        if(etaSamples.isNotEmpty() && now-etaSamples.peekLast().first<900L) return
        etaSamples.addLast(now to speedKmh)
        while(etaSamples.isNotEmpty() && now-etaSamples.peekFirst().first>600000L) etaSamples.removeFirst()
    }
    private fun estimateArrival(meters:Double):String {
        val average=NativeTruckProfile.local(this@NativeOfflineActivity,"native_trip_eta").getString("average","")?.toIntOrNull()
        if(average==null || average !in 1..120 || !meters.isFinite() || meters<0) return "cadastre uma média válida"
        val now=android.os.SystemClock.elapsedRealtime()
        while(etaSamples.isNotEmpty() && now-etaSamples.peekFirst().first>600000L) etaSamples.removeFirst()
        val observed=etaSamples.size>=120 && etaSamples.peekLast().first-etaSamples.peekFirst().first>=120000L
        val effective=if(observed) etaSamples.map{it.second}.average() else average.toDouble()
        val drivingMinutes=kotlin.math.ceil(meters/1000/effective*60).toLong()
        val plannedStops=NativeTruckProfile.local(this@NativeOfflineActivity,"native_trip_eta").getString("remaining_stops","0")?.toIntOrNull()?.coerceIn(0,1440)?:0
        val remainingStops=plannedStops.toLong()
        val minutes=drivingMinutes+remainingStops
        val arrival=java.util.Date(System.currentTimeMillis()+minutes*60000L)
        val clock=java.text.SimpleDateFormat("dd/MM HH:mm",java.util.Locale("pt","BR")).format(arrival)
        return "$clock • ${minutes/60}h ${minutes%60}min (média ${effective.toInt()} km/h, ${if(observed) "GPS" else "cadastrada"}; paradas restantes: $remainingStops min)"
    }

    private lateinit var status:TextView
    private lateinit var origin:EditText
    private lateinit var destination:EditText
    private lateinit var intermediate:EditText
    private fun itineraryPoints()=listOf(origin.text.toString().trim())+intermediate.text.toString().split(",").map{it.trim()}.filter{it.isNotEmpty()}+listOf(destination.text.toString().trim())
    private var graph:List<NativeOfflineRouter.Edge> = emptyList()
    private var nodes=emptyMap<String,NativeGuidance.Node>()
    private var links=emptyList<NativeGuidance.Link>()
    private var active:NativeGuidance.Plan?=null
    private var target=""
    private var queue:NativeWaypointQueue<String>?=null
    private var profile:NativeTruckProfile?=null
    private var lastOff=""
    private var offCount=0
    private var lastCue=""
    private var lastFixTime=0L
    private val speech=VoiceOutput(this)
    private var tts:TextToSpeech?=null
    private var voiceReady=false
    private val handler=Handler(Looper.getMainLooper())
    private val tick=object:Runnable{override fun run(){guide();handler.postDelayed(this,1500)}}
    private var selectedRegion="LEGACY"
    private val file get()=NativeRegionalStore.file(this,selectedRegion)
    private lateinit var regionSpinner:Spinner
    private lateinit var regionAdapter:ArrayAdapter<String>
    private var switching=false
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        val root=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24)}
        fun label(s:String)=TextView(this).apply{text=s;textSize=16f;setPadding(0,8,0,8);root.addView(this)}
        label("Planejamento offline experimental")
        label("Importe pacote revisado de teste. Schema 2 contém geometria, eixos e horários. Instruções e recálculo experimentais; não use para dirigir.")
        status=label("Nenhum pacote disponível.")
        label("Pacotes por estado (armazenamento local)")
        regionAdapter=ArrayAdapter(this,android.R.layout.simple_spinner_dropdown_item,mutableListOf<String>())
        regionSpinner=Spinner(this).apply{adapter=regionAdapter;root.addView(this)}
        regionSpinner.onItemSelectedListener=object:android.widget.AdapterView.OnItemSelectedListener{
            override fun onNothingSelected(parent:android.widget.AdapterView<*>?)=Unit
            override fun onItemSelected(parent:android.widget.AdapterView<*>?,view:android.view.View?,position:Int,id:Long){
                if(switching)return
                val region=NativeRegionalStore.regions[position]
                if(region!=selectedRegion){stopGuidance();selectedRegion=region;NativeRegionalStore.select(this@NativeOfflineActivity,region);origin.text.clear();intermediate.text.clear();destination.text.clear();load()}
            }
        }
        label("Importe pacote JSON da região. Pacotes de referência mostram estradas reais, mas não autorizam cálculo de rota.")
        root.addView(Button(this).apply{text="Importar pacote JSON";setOnClickListener{startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply{type="application/json";addCategory(Intent.CATEGORY_OPENABLE)},41)}})
        origin=EditText(this).apply{hint="Identificador do nó de origem";root.addView(this)}
        intermediate=EditText(this).apply{hint="Nós das paradas (separados por vírgula, opcional)";root.addView(this)}
        destination=EditText(this).apply{hint="Identificador do nó de destino";root.addView(this)}
        label("Velocidade média de viagem (km/h)")
        root.addView(EditText(this).apply {
            inputType=android.text.InputType.TYPE_CLASS_NUMBER
            hint="Ex.: 60"
            setText(NativeTruckProfile.local(this@NativeOfflineActivity,"native_trip_eta").getString("average",""))
            addTextChangedListener(object:android.text.TextWatcher {
                override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
                override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){
                    NativeTruckProfile.local(this@NativeOfflineActivity,"native_trip_eta").edit().putString("average",s?.toString().orEmpty()).apply()
                }
                override fun afterTextChanged(s:android.text.Editable?){}
            })
        })
        label("Tempo de paradas ainda previstas (minutos)")
        root.addView(EditText(this).apply {
            inputType=android.text.InputType.TYPE_CLASS_NUMBER
            setText(NativeTruckProfile.local(this@NativeOfflineActivity,"native_trip_eta").getString("remaining_stops","0"))
            addTextChangedListener(object:android.text.TextWatcher {
                override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
                override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){
                    val value=s?.toString()?.toIntOrNull()
                    if(value!=null && value in 0..1440) NativeTruckProfile.local(this@NativeOfflineActivity,"native_trip_eta").edit().putString("remaining_stops",value.toString()).apply()
                }
                override fun afterTextChanged(s:android.text.Editable?){}
            })
        })
        root.addView(Button(this).apply{text="Calcular offline";setOnClickListener{calculate()}})
        root.addView(Button(this).apply{text="Simular acompanhamento GNSS";setOnClickListener{beginGuidance()}})
        root.addView(Button(this).apply{text="X • Opções da viagem";setOnClickListener{
            val q=queue
            if(active==null){status.text="Nenhuma viagem ativa.";return@setOnClickListener}
            val options=if(q?.canSkip==true) arrayOf("Ignorar próxima parada","Encerrar viagem") else arrayOf("Encerrar viagem")
            ActionDialog(this@NativeOfflineActivity).setTitle("Opções da viagem").setItems(options){_,i->
                if(options[i]=="Ignorar próxima parada") skipUpcomingStop()
                else ActionDialog(this@NativeOfflineActivity).setTitle("Encerrar viagem inteira?")
                    .setNegativeButton("Cancelar",null).setPositiveButton("Encerrar"){_,_->stopGuidance();status.text="Acompanhamento encerrado."}.show()
            }.setNegativeButton("Cancelar",null).show()
        }})
        root.addView(Button(this).apply{text="Remover pacote";setOnClickListener{stopGuidance();NativeRegionalStore.delete(this@NativeOfflineActivity,selectedRegion);refreshRegions();load()}})
        setForm(ScrollView(this).apply{addView(root)})
        tts=TextToSpeech(this){code->if(code==TextToSpeech.SUCCESS){voiceReady=tts?.let(NavigationVoice::configure)==true}}
        selectedRegion=NativeRegionalStore.selected(this)
        refreshRegions();load()
    }
    private fun parse(data:String):List<NativeOfflineRouter.Edge>{
        val json=JSONObject(data);require(json.getInt("schema") in 1..2)
        val reference=json.optBoolean("referenceOnly")
        require(json.getString("source").isNotBlank())
        val arr=json.getJSONArray("edges");require(arr.length() in 1..20000)
        return (0 until arr.length()).map{i->
            val x=arr.getJSONObject(i)
            NativeOfflineRouter.Edge(x.getString("from"),x.getString("to"),x.getDouble("meters"),
                x.getDouble("maxHeightM"),x.getDouble("maxWidthM"),x.getDouble("maxWeightT"),
                !reference && x.getBoolean("truckVerified"),x.getBoolean("paved")).also{e->
                require(e.from.isNotBlank()&&e.to.isNotBlank()&&e.from.length<=100&&e.to.length<=100&&e.meters.isFinite()&&e.meters>0)
            }
        }
    }
    private fun geometry(data:String,edges:List<NativeOfflineRouter.Edge>):Pair<Map<String,NativeGuidance.Node>,List<NativeGuidance.Link>> {
        val j=JSONObject(data)
        if(j.getInt("schema")!=2)return emptyMap<String,NativeGuidance.Node>() to emptyList()
        val a=j.getJSONArray("nodes");require(a.length() in 2..20000)
        val ns=(0 until a.length()).map{i->val n=a.getJSONObject(i);NativeGuidance.Node(n.getString("id"),n.getDouble("lat"),n.getDouble("lon")).also{require(it.id.isNotBlank()&&it.lat in -35.0..6.0&&it.lon in -75.0..-28.0)}}.associateBy{it.id}
        require(ns.size==a.length())
        val raw=j.getJSONArray("edges")
        val ls=edges.mapIndexed{i,e->
            val n=ns.getValue(e.from);val m=ns.getValue(e.to)
            val length=NativeGuidance.distance(n,m)
            // Dense straight segments only. Refuse geometry that cannot represent its length.
            require(length in 2.0..1000.0&&e.meters in length*0.95..length*1.05)
            val x=raw.getJSONObject(i);val ax=x.getInt("maxAxles");require(ax in 1..15)
            NativeGuidance.Link(x.getString("id"),e,ax,x.getBoolean("unrestrictedHours"),
                x.optDouble("maxLengthM").takeIf { it.isFinite() },x.optDouble("maxAxleLoadT").takeIf { it.isFinite() },
                x.opt("hazmatAllowed") as? Boolean,x.optString("vehicleType"),
                !x.has("maxAxleLoadT") && x.opt("unrestrictedAxleLoad")==true).also{require(it.id.isNotBlank())}
        }
        require(ls.map{it.id}.distinct().size==ls.size)
        return ns to ls
    }
    private fun refreshRegions(){
        switching=true
        regionAdapter.clear()
        regionAdapter.addAll(NativeRegionalStore.regions.map{r->"$r • "+if(NativeRegionalStore.file(this,r).exists())"instalado" else "não instalado"})
        regionSpinner.setSelection(NativeRegionalStore.regions.indexOf(selectedRegion))
        switching=false
    }
    private fun load(){if(!file.exists()){graph=emptyList();nodes=emptyMap();links=emptyList();status.text="Nenhum pacote instalado em $selectedRegion.";return}
        runCatching{
        val data=file.readText();val es=parse(data);val g=geometry(data,es)
        graph=es;nodes=g.first;links=g.second
        status.text="Pacote local: ${graph.size} trechos • ${nodes.size} nós. "+if(JSONObject(data).optBoolean("referenceOnly"))"Somente referência visual; nenhuma rota autorizada." else "Dados experimentais."
    }.onFailure{graph=emptyList();nodes=emptyMap();links=emptyList();status.text="Pacote inválido."}}
    @Deprecated("Activity result API")
    override fun onActivityResult(request:Int,result:Int,data:Intent?){
        super.onActivityResult(request,result,data)
        if(request!=41||result!=RESULT_OK)return
        val uri=data?.data?:return
        runCatching{
            val bytes=contentResolver.openInputStream(uri)?.use{input->
                val out=java.io.ByteArrayOutputStream();val buf=ByteArray(8192)
                while(true){val n=input.read(buf);if(n<0)break;require(out.size()+n<=5_000_000);out.write(buf,0,n)}
                out.toByteArray()
            }?:error("Arquivo indisponível")
            val str=bytes.toString(Charsets.UTF_8);val es=parse(str);geometry(str,es)
            val region=NativeRegionalStore.regionFor(str)
            require(region==selectedRegion){"UF divergente"}
            stopGuidance();NativeRegionalStore.save(this,region,bytes);refreshRegions();load()
        }.onFailure{status.text="Importação recusada: confira UF, metadados, geometria e limite de 5 MB."}
    }
    private fun calculate(){
        val profile=NativeTruckProfile.load(this)?:run{status.text="Configure o perfil do caminhão primeiro.";return}
        profile.routingProblem()?.let { status.text=it;return }
        val a=origin.text.toString().trim();val b=destination.text.toString().trim()
        if(graph.isEmpty()||a==b||a.isEmpty()||b.isEmpty()||graph.none{it.from==a}||graph.none{it.to==b}){status.text="Selecione um pacote e dois nós distintos válidos.";return}
        val points=itineraryPoints()
        if(points.size>2 && (links.isEmpty() || points.any{it !in nodes})){status.text="Paradas exigem nós válidos em pacote schema 2.";return}
        if(points.zipWithNext().any { it.first==it.second }) {status.text="Revise as paradas repetidas.";return}
        val itinerary=NativeGuidance.planItinerary(points,links,profile)
        val meters=itinerary?.meters
        status.text=if(meters==null)"Nenhuma rota compatível nos dados locais. Não prossiga com base neste teste." else
            "Resultado experimental: %.1f km. Resultado experimental; não use como instrução de direção.".format(meters/1000)
        if(itinerary!=null) {
            val path=NativeGuidance.itineraryGeometry(itinerary,nodes)?.flatten()?:return
            if(path.size !in 2..150000)return
            val stops=points.map { id -> nodes.getValue(id).let { TripStop(id,RoadPoint(it.lat,it.lon)) } }
            val shape=path.map { RoadPoint(it.lat,it.lon) }
            val warning=if(CurveFilter.risk(shape,profile)!=null)"Confira as curvas fechadas." else null
            val route=NativeRoute(stops,shape,itinerary.meters,null,"Pacote offline • teste",caution=warning)
            android.app.AlertDialog.Builder(this).setTitle("Traçado experimental")
                .setMessage(listOfNotNull(route.summary(),warning,"Simulação em pacote local. Não use para dirigir.").joinToString("\n"))
                .setNegativeButton("Voltar",null)
                .setPositiveButton("Ver no mapa"){_,_->RouteResult.deliver(this,listOf(route))}.show()
        }
    }
    private fun beginGuidance(){
        stopGuidance()
        val p=NativeTruckProfile.load(this)?:run{status.text="Configure o caminhão.";return}
        p.routingProblem()?.let { status.text=it;return }
        if(TruckNavigation.active){status.text="Encerre a navegação online.";return}
        val a=origin.text.toString().trim();val b=destination.text.toString().trim()
        if(links.isEmpty()||a !in nodes||b !in nodes){status.text="Importe pacote schema 2 e selecione IDs válidos.";return}
        val points=itineraryPoints()
        if(points.any{it !in nodes} || points.zipWithNext().any{it.first==it.second}){status.text="Selecione nós válidos e consecutivos distintos.";return}
        val itinerary=NativeGuidance.planItinerary(points,links,p)?:run{status.text="Itinerário incompatível.";return}
        val shape=NativeGuidance.itineraryGeometry(itinerary,nodes)?.flatten()?.map { RoadPoint(it.lat,it.lon) }
        if(shape==null) {
            status.text="Traçado local indisponível."
            return
        }
        queue=NativeWaypointQueue(points.drop(1).dropLast(1),b)
        active=itinerary.legs.first()
        if(active==null){status.text="Não existe trajeto compatível no pacote.";return}
        target=queue?.nextTarget?:b;profile=p;status.text="Simulação GNSS iniciada. Não usar para dirigir."+if(CurveFilter.risk(shape,p)!=null)" Confira as curvas fechadas." else ""
    }
    private fun curvesAllowed(plan:NativeGuidance.Plan,truck:NativeTruckProfile):Boolean {
        val geometry=NativeGuidance.itineraryGeometry(NativeGuidance.Itinerary(listOf(target),listOf(plan)),nodes)?:return false
        return CurveFilter.risk(geometry.flatten().map { RoadPoint(it.lat,it.lon) },truck)==null
    }
    private fun skipUpcomingStop(){
        val q=queue?:return
        val p=profile?:return
        if(!q.canSkip)return
        val f=NativeGnss.currentFix()
        if(f==null || !f.hasBearing() || f.accuracy>25f || android.os.SystemClock.elapsedRealtimeNanos()-f.elapsedRealtimeNanos>5000000000L){
            status.text="Aguardando posição recente e precisa para recalcular.";return
        }
        val match=NativeGuidance.match(NativeGuidance.Fix(f.latitude,f.longitude,f.bearing.toDouble(),f.accuracy.toDouble()),links,nodes)
        val next=q.remainingStops.drop(1).firstOrNull()?:q.destination
        val replacement=match?.let{NativeGuidance.recalculate(it,next,links,p)}
        if(replacement==null){status.text="Sem recálculo compatível. Parada original mantida.";return}
        q.skipNext();target=next;active=replacement;lastCue="";lastOff="";offCount=0;lastRemainingMeters=null
        status.text="Parada ignorada • próximo ponto: $target"
    }
    private fun stopGuidance(){queue=null;lastRemainingMeters=null;etaSamples.clear();active=null;lastOff="";offCount=0;lastCue="";lastFixTime=0;speech.clear();tts?.stop()}
    private fun guide(){
        val plan=active?:return
        val p=profile?:return
        val f=NativeGnss.currentFix()
        if(f==null||!f.hasBearing()||!f.hasSpeed()||f.speed<3f||f.accuracy>25f){
            val remaining=lastRemainingMeters
            status.text=if(f!=null && f.hasSpeed() && f.accuracy<=25f && f.speed<0.8f && remaining!=null)
                "Veículo parado • instruções suspensas\nRestante: %.1f km\nPrevisão de chegada: %s".format(remaining/1000,estimateArrival(remaining))
                else "Aguardando GNSS preciso e movimento; instruções suspensas."
            offCount=0;lastOff="";return
        }
        if(f.elapsedRealtimeNanos==lastFixTime)return
        lastFixTime=f.elapsedRealtimeNanos
        val fix=NativeGuidance.Fix(f.latitude,f.longitude,f.bearing.toDouble(),f.accuracy.toDouble())
        // Match against ALL graph links, including restricted ones, to avoid false snapping.
        val match=NativeGuidance.match(fix,links,nodes)
        if(match==null){status.text="Via incerta; acompanhamento suspenso.";offCount=0;lastOff="";return}
        var current=plan
        if(plan.links.none{it.id==match.id}){
            if(lastOff!=match.id){lastOff=match.id;offCount=0}
            offCount++
            if(offCount<3){status.text="Possível desvio; confirmando posição.";return}
            current=NativeGuidance.recalculate(match,target,links,p)?:run{status.text="Sem recálculo compatível; acompanhamento suspenso.";return}
            active=current;lastCue="";offCount=0;lastOff=""
        }else{offCount=0;lastOff=""}
        val pr=NativeGuidance.progress(fix,current,match,nodes)?:return
        recordEtaSpeed(f.speed.toDouble()*3.6)
        val qRemaining=queue?.remainingStops.orEmpty()
        val futurePoints=if(qRemaining.isNotEmpty()) qRemaining+listOf(queue!!.destination) else emptyList()
        val future=if(futurePoints.size>=2) NativeGuidance.planItinerary(futurePoints,links,p)?.meters else 0.0
        val total=future?.let{pr.remaining+it}
        lastRemainingMeters=total
        val maneuverDistance=if(pr.distance>=1000) "%.1f km".format(pr.distance/1000) else "${pr.distance.toInt()} m"
        status.text="NAVEGAÇÃO EXPERIMENTAL\n${pr.instruction}\nPróxima manobra: $maneuverDistance\nAté próximo ponto: %.1f km\nParadas restantes: %d".format(pr.remaining/1000,qRemaining.size)+
            if(total!=null) "\nTotal restante: %.1f km\nChegada final: %s".format(total/1000,estimateArrival(total)) else "\nChegada final indisponível: trecho posterior incompatível."
        if(!curvesAllowed(current,p))status.append("\nConfira as curvas fechadas.")
        val band=listOf(200,500,1000,2000,5000).firstOrNull{pr.distance<=it}?:0
        val cue="${pr.instruction}:$band:${pr.maneuverId}"
        if(voiceReady&&band>0&&cue!=lastCue){
            lastCue=cue;speech.speak(tts,"Teste. ${pr.instruction} em ${pr.distance.toInt()} metros",NativeAlertSettings.load(this).highlightTurns,TextToSpeech.QUEUE_FLUSH)
        }
        if(pr.arrived){
            val q=queue
            if(q!=null && q.canSkip){
                val reached=target
                q.arriveAtNext()
                target=q.nextTarget
                active=NativeGuidance.plan(reached,target,links,p)
                lastCue="";lastOff="";offCount=0;lastRemainingMeters=null
                if(active==null){status.text="Próximo trecho indisponível; simulação suspensa.";stopGuidance()}
                else status.text="Parada alcançada • próximo ponto: $target"
            }else{status.text="Destino próximo • fim da simulação.";stopGuidance()}
        }
    }
    override fun onResume(){super.onResume();handler.removeCallbacks(tick);handler.post(tick)}
    override fun onPause(){handler.removeCallbacks(tick);speech.clear();tts?.stop();super.onPause()}
    override fun onDestroy(){handler.removeCallbacks(tick);tts?.shutdown();super.onDestroy()}
}
