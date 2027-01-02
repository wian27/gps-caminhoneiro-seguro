package com.gpscaminhoneiroseguro

import android.content.Context
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.*
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.Locale
import java.util.concurrent.Executors

internal data class RoadRecord(val layer:String,val point:RoadPoint,val uf:String,val name:String,
                               val description:String,val row:JSONObject,val target:MasterTarget?=null) {
    fun tariff(axles:Int?):Double? {
        if(axles==null || axles !in 2..9)return null
        return row.optJSONObject("toll_price_by_axle")?.optDouble(axles.toString())?.takeIf { it.isFinite() && it>=0 }
    }
    fun conflict(p:NativeTruckProfile?):String? {
        if(p==null)return null
        val dimensions=listOf("altura" to p.routingHeight,"largura" to p.width,"comprimento" to p.length)
        val limits=listOf(limit("clearance_height_m","max_height_m"),limit("clearance_width_m","max_width_m"),limit("max_length_m"))
        for((i,dim) in dimensions.withIndex()) {
            val limit=limits[i]?:continue
            if(dim.second==null)return "Confira ${dim.first} • limite $limit m"
            if(dim.second!!>limit)return "Atenção à ${dim.first} • limite $limit m"
        }
        limit("max_weight_t","max_pbtc_t")?.let { if(p.weight>it)return "Limite de peso $it t" }
        limit("max_axles")?.let { if(p.axles>it)return "Limite de $it eixos" }
        limit("max_axle_load_t")?.let { if(!p.coversAxleLimit(it))return "Não foi possível confirmar o limite de $it t por eixo" }
        return null
    }
    private fun limit(vararg keys:String)=keys.firstNotNullOfOrNull { k-> row.optDouble(k).takeIf { it.isFinite() && it>0 } }
    fun details(p:NativeTruckProfile?)=listOfNotNull(description,conflict(p),
        tariff(p?.axles)?.let { "Pedágio estimado • R$ %.2f".format(Locale.forLanguageTag("pt-BR"),it) }).joinToString("\n")
}

internal object RoadCatalog {
    val sources=mapOf(
        "radar" to listOf("radares-prf","radares-der-sp"),
        "pedagio" to listOf("pedagios-antt","pedagios-sp"),
        "escape" to listOf("areas-de-escape-antt"),
        "policia" to listOf("bases-policiais-mg","bases-pmrv-mg-osm","bases-policiais-mt","bases-policiais-sp",
            "bases-pmrv-sp-osm","bases-pmrv-sp-atlas","bases-policiais-pr","bases-policiais-sul"),
        "servico" to listOf("locais-descanso-sp","locais-descanso-pr","locais-descanso-sul","bases-apoio-sul-antt",
            "oficinas-caminhoes-sul","postos-pesagem-sul-antt","locais-apoio-ms"),
        "anp" to listOf("mg","mt","sp","pr","sul","ms","br-adicionais").map { "postos-anp-$it" }
    )
    private val layers=mapOf("radar" to "radars","pedagio" to "tolls","toll" to "tolls","escape" to "escape",
        "policia" to "police","police_base" to "police","anp" to "anp","weigh_station" to "weigh",
        "road_support_base" to "rest","parking" to "rest","truck_workshop" to "services","tire_shop" to "services",
        "snack_bar" to "services","restaurant" to "services","auto_electrician" to "services","cabana" to "services",
        "truck_accessories" to "services","dealership" to "services","speed_bump" to "bumps","clearance" to "clearances",
        "segment" to "segments","truck_gate" to "gates","fuel" to "fuel")
    fun key(source:String,row:JSONObject,point:RoadPoint):String {
        val id=when(source) {
            "radar" -> "prf:${row.optString("uf")}:${row.optString("rodovia")}:${row.optString("codigo")}"
            "pedagio" -> listOf(row.optString("uf"),row.optString("rodovia"),row.optString("nome"),
                "%.6f".format(Locale.US,point.lat),"%.6f".format(Locale.US,point.lon)).joinToString("|")
            else -> row.optString("id")
        }
        return URLEncoder.encode("$source:$id","UTF-8").replace("+","%20").replace("%21","!")
            .replace("%27","'").replace("%28","(").replace("%29",")").replace("%7E","~")
    }
    fun position(row:JSONObject):RoadPoint? {
        val loc=row.optJSONObject("location")?:row.optJSONObject("coordinates")?:row
        val lat=loc.optDouble("latitude",loc.optDouble("lat",row.optDouble("latitude",row.optDouble("lat"))))
        val lon=loc.optDouble("longitude",loc.optDouble("lng",row.optDouble("longitude",row.optDouble("lng"))))
        return if(lat in -85.0..85.0 && lon in -180.0..180.0)RoadPoint(lat,lon) else null
    }
    fun remote(source:String,id:String,fields:Map<String,Any>):RoadRecord? {
        val row=JSONObject(fields).put("updated_at",fields["updated_at"]).put("id",id)
        fun location(value:Any?):JSONObject?=when(value) {
            is GeoPoint -> JSONObject().put("latitude",value.latitude).put("longitude",value.longitude)
            is Map<*,*> -> JSONObject(value)
            else -> null
        }
        location(fields["location"]?:fields["start_location"]?:fields["coordinates"])?.let { row.put("location",it) }
        location(fields["end_location"])?.let { row.put("end_location",it) }
        // Only road segments need a line. Point records use their own GPS position.
        if(source=="segment")((fields["geometry"]?:fields["path"]) as? List<*>)?.let { path ->
            val line=JSONArray()
            for(point in path)line.put(location(point)?:return null)
            row.put("geometry",line)
        }
        for(k in listOf("valid_from","valid_until"))
            (fields[k] as? com.google.firebase.Timestamp)?.let { row.put(k,it.toDate().time) }
        return record(source,row)
    }
    fun record(source:String,original:JSONObject,edits:Map<String,JSONObject> = emptyMap()):RoadRecord? {
        if(original.optString("toll_mode")=="validator")return null
        val pos=position(original)?:return null
        val importedKey=if(source in sources)key(source,original,pos) else null
        val correction=importedKey?.let { edits[it] }
        if(correction?.optBoolean("removed")==true)return null
        val patch=correction?.optJSONObject("patch")
        val row=if(patch==null)original else JSONObject(original.toString()).apply {
            for(k in patch.keys())put(k,patch.get(k))
        }
        val point=if(patch==null)pos else position(patch)?:pos
        fun field(vararg keys:String)=keys.firstNotNullOfOrNull { k ->
            row.optString(k).trim().takeIf { it.isNotEmpty() && it!="null" }
        }
        val type=if(source in listOf("servico","road")) {
            when(val kind=field("alert_type","hazard_type","record_type","kind","type")
                ?.lowercase(Locale.ROOT)?.replace('-','_')?.replace(' ','_')) {
                "radar_fixo","speed_camera","fixed_speed_camera" -> "radar"
                "speed_hump","lombada","quebra_molas" -> "speed_bump"
                else -> kind
            }
        } else source
        val layer="ws-"+(layers[type]?:"restrictions")
        val uf=field("state_code","uf").orEmpty().uppercase(Locale.ROOT)
        val title=field("name","nome")?:when(type) {
            "radar" -> "Radar "+field("codigo").orEmpty()
            "escape" -> "Área de escape"
            "clearance" -> "Viaduto"
            "speed_bump" -> "Lombada"
            "segment" -> if(field("surface")=="mountain")"Serra" else "Trecho sem pavimento"
            else -> "Restrição rodoviária"
        }
        val details=listOfNotNull(field("road_name","rodovia"),field("km")?.let { "km $it" },field("city","municipio"),uf,
            field("address"),field("sentido","direction"),field("description"),
            field("speed_limit_kmh","limite_pesado_kmh")?.let { "$it km/h" },
            field("clearance_height_m","max_height_m")?.let { "Altura $it m" },
            field("clearance_width_m","max_width_m")?.let { "Largura $it m" },
            field("max_length_m")?.let { "Comprimento $it m" },
            field("restricted_axles")?.let { "$it eixos" },
            field("restricted_pbtc_above_t")?.let { "PBTC acima de $it t" },
            field("restricted_vehicle_type")?.let { "Veículo $it" },
            field("blocked_hours_start")?.let { "$it – ${field("blocked_hours_end").orEmpty()}" },
            when {
                source=="anp" -> "Cadastro ANP. Confirme posição, acesso e combustível."
                layer=="ws-weigh" -> "Local fixo. Operação não confirmada."
                source=="policia" -> "Base fixa de referência. Operação não confirmada."
                else -> null
            }).joinToString(" • ")
        val target=MasterTarget.forRecord(source,importedKey,original.optString("id"),
            (correction?:original).opt("updated_at") as? com.google.firebase.Timestamp)
        return RoadRecord(layer,point,uf,title,details,row,target)
    }
    fun rows(source:String,raw:String):List<JSONObject> {
        val a=if(source=="escape")JSONObject(raw).getJSONArray("registros") else JSONArray(raw)
        return List(a.length()) { a.getJSONObject(it) }
    }
    fun summary(route:NativeRoute,records:List<RoadRecord>,p:NativeTruckProfile?,status:String):String =
        sections(route,records,p,status).joinToString("\n\n") { it.text }

    enum class Kind { INFO, STATUS, TOLLS, RISKS, WARNING }
    data class Section(val text:String,val kind:Kind=Kind.INFO)
    fun sections(route:NativeRoute,records:List<RoadRecord>,p:NativeTruckProfile?,status:String):List<Section> {
        val vicinity=RouteVicinity(route.path)
        val nearby=records.filter { it.layer in setOf("ws-tolls","ws-clearances","ws-restrictions","ws-segments") && vicinity.near(it.point) }
        val brief=TripBrief.build(route,records,p)
        val risks=nearby.filter { it.layer!="ws-tolls" }
        val warnings=risks.mapNotNull { r -> r.conflict(p)?.let { "${r.name} • $it" } }
        return listOfNotNull(
            Section(status,Kind.STATUS),
            if(p==null)Section("Sem perfil de caminhão salvo.",Kind.WARNING) else null,
            Section(brief.police()),
            Section(brief.tollText,Kind.TOLLS),
            Section("${risks.size} viaduto(s), restrição(ões) ou trecho(s) para conferir.",Kind.RISKS),
            if(warnings.isEmpty())null else Section(warnings.joinToString("\n"),Kind.WARNING),
            Section("Cobertura parcial. Bases fixas a até 120 m e praças a até 65 m do traçado. Vias paralelas, sentido, descontos e alterações de tarifa podem mudar a estimativa."),
            if(brief.tolls.isEmpty())null else Section(brief.tolls.joinToString("\n") { "${it.record.name} • ${it.record.details(p)}" }),
            if(risks.isEmpty())null else Section(risks.joinToString("\n") { "${it.name} • ${it.details(p)}" })
        )
    }
}

internal class NativeRoadCatalog(context:Context,private val update:(List<RoadRecord>,String)->Unit) {
    companion object {
        // Ignore stale reads that were already in flight when the Master transaction committed.
        private val removals=java.util.concurrent.ConcurrentHashMap<String,Long>()
        internal fun confirmRemoval(record:RoadRecord) {
            val target=record.target?:return
            if(target.fuel)return
            removals[target.key]=System.currentTimeMillis()
            if(record.layer in setOf("ws-radars","ws-bumps","ws-clearances","ws-restrictions"))
                NativeRadarCatalog.remove(record)
        }
        private fun visible(rows:List<RoadRecord>)=if(removals.isEmpty())rows else rows.filterNot {
            val key=it.target?.key
            key!=null && removals.containsKey(key)
        }
        // Shared by the map and location service. Retain public, verified data between partial reads.
        @Volatile private var carRecords:List<RoadRecord> = emptyList()
        @Volatile private var tripRecords:List<RoadRecord> = emptyList()
        internal fun tripPoints():List<RoadRecord> = visible(tripRecords)
        internal fun carPoints():List<RoadRecord> = visible(carRecords)
        private val carLayers=setOf("ws-radars","ws-tolls","ws-anp","ws-clearances","ws-restrictions")
        private val previousPoints=CatalogMemory<RoadRecord>()
        private val previousEdits=CatalogMemory<JSONObject>()
    }
    private val app=context.applicationContext
    private val worker=Executors.newSingleThreadExecutor()
    private val main=android.os.Handler(android.os.Looper.getMainLooper())
    @Volatile private var closed=false
    @Volatile private var loadedRevision=-1L
    private var local=emptyList<Pair<String,JSONObject>>()
    private var last=0L
    private val subscriptions=mutableListOf<ListenerRegistration>()
    private val snapshots=mutableMapOf<String,QuerySnapshot>()
    @Volatile private var generation=0
    private var pending:Runnable?=null
    private fun queries(db:FirebaseFirestore):Map<String,Query> = mapOf(
        "road" to db.collection("road_restrictions"),
        "clearance" to db.collection("road_clearances").whereIn("verification_status",listOf("official","verified")),
        "segment" to db.collection("road_segments").whereIn("verification_status",listOf("official","verified")),
        "edits" to db.collection("catalog_point_overrides"))

    // Listen to complete public queries while the map is visible. Cache events never
    // certify a route and pending local mutations never count as a published point.
    fun watch() {
        if(closed || subscriptions.isNotEmpty())return
        if(FirebaseApp.getApps(app).isEmpty()){refresh();return}
        val ticket=++generation
        val sources=queries(FirebaseFirestore.getInstance())
        val received=mutableSetOf<String>()
        val deliver=Runnable {
            if(closed || ticket!=generation)return@Runnable
            val batch=snapshots.toMap()
            val now=System.currentTimeMillis()
            worker.execute {
                if(!closed && ticket==generation)runCatching { load(false,now,batch) }
                    .onFailure { android.util.Log.w("RoadCatalog","Falha ao ler atualizações",it) }
            }
        }
        pending=deliver
        worker.execute { loadLocal() }
        WebPointCatalog.sync(app) {
            main.post {
                if(!closed && loadedRevision!=WebPointCatalog.revision.get())pending?.run()
            }
        }
        for((source,q) in sources)subscriptions+=q.addSnapshotListener(MetadataChanges.INCLUDE) { snap,error ->
            if(closed || ticket!=generation)return@addSnapshotListener
            if(snap!=null && snap.metadata.hasPendingWrites())return@addSnapshotListener
            received.add(source)
            if(error!=null || snap==null)snapshots.remove(source) else snapshots[source]=snap
            main.removeCallbacks(deliver)
            main.postDelayed(deliver,if(received.size==sources.size)120L else 800L)
        }
    }
    fun unwatch() {
        generation++
        pending?.let { main.removeCallbacks(it) }
        pending=null
        subscriptions.forEach { it.remove() }
        subscriptions.clear()
        snapshots.clear()
    }
    fun close(){closed=true;unwatch();worker.shutdownNow()}
    private fun publish(rows:List<RoadRecord>,status:String,initial:Boolean=false) {
        if(closed)return
        if(!initial || carRecords.isEmpty())carRecords=rows.filter { it.layer in carLayers }
        if(!initial || tripRecords.isEmpty())tripRecords=rows.filter { it.layer in setOf("ws-police","ws-tolls") }
        if(!initial || NativeRadarCatalog.latest==null)NativeRadarCatalog.update(visible(rows))
        main.post { if(!closed)update(visible(rows),status) }
    }
    fun refresh(force:Boolean=false,done:((String?)->Unit)?=null) {
        val now=System.currentTimeMillis()
        if(done==null && !force && now-last in 0..599999)return
        last=now
        worker.execute {
            var issue:String?=null
            try {
                if(done==null || !TruckNavigation.freshCatalog(System.currentTimeMillis()))
                    issue=load(force,System.currentTimeMillis())
            } catch(e:Exception) {
                issue="Não foi possível processar os dados do catálogo."
                android.util.Log.w("RoadCatalog","Falha ao atualizar catálogos",e)
            } finally {
                if(done!=null)main.post { if(!closed)done(issue) }
            }
        }
    }

    // A catalog fetch can have started before the insert committed. Retain the
    // confirmed point across partial refreshes until a newer server read arrives.
    fun confirmCreation(record:RoadRecord) {
        val target=record.target?:return
        val source=when(target.collection) {
            "road_restrictions"->"road"
            "road_clearances"->"clearance"
            "road_segments"->"segment"
            else->return
        }
        previousPoints.insert(source,target.id,record,System.currentTimeMillis())
        if(subscriptions.isEmpty())refresh(true)
    }
    private fun loadLocal() {
        val revision=WebPointCatalog.revision.get()
        if(local.isEmpty() || revision!=loadedRevision) {
            val initial=local.isEmpty()
            local=RoadCatalog.sources.flatMap { (source,files) ->
                files.flatMap { file ->
                    runCatching { RoadCatalog.rows(source,WebPointCatalog.read(app,source,file)).map { source to it } }.getOrDefault(emptyList())
                }
            }
            loadedRevision=revision
            if(initial)publish(local.mapNotNull { (s,r)->RoadCatalog.record(s,r) },"Catálogos locais. Restrições remotas não confirmadas.",initial=true)
        }
    }

    private fun load(force:Boolean,now:Long,live:Map<String,QuerySnapshot>?=null):String? {
        loadLocal()
        if(FirebaseApp.getApps(app).isEmpty() || closed)return null
        val queries=queries(FirebaseFirestore.getInstance())
        val tasks=if(live!=null)emptyMap() else queries.mapValues { (_,q) ->
            if(force)q.limit(CATALOG_PAGE_SIZE.toLong()).get(Source.SERVER) else q.get(Source.DEFAULT)
        }
        val edits=mutableMapOf<String,JSONObject>()
        val remote=mutableListOf<RoadRecord>()
        val issues=linkedSetOf<String>()
        val names=mapOf("road" to "Restrições", "clearance" to "Alturas livres",
            "segment" to "Trechos", "edits" to "Correções do mapa")
        for(source in queries.keys) {
            val name=names.getValue(source)
            var reason="Consulta incompleta."
            var page=tasks[source]
            val pages=CatalogPages<DocumentSnapshot>()
            while(!closed) {
                val snap=try {
                    if(live!=null)live[source]?:break
                    else Tasks.await(requireNotNull(page),25,java.util.concurrent.TimeUnit.SECONDS)
                } catch(e:Exception) {
                    val cause=e.cause?:e
                    val code=(cause as? FirebaseFirestoreException)?.code?.name
                    reason=catalogFailure(code,cause is java.util.concurrent.TimeoutException)
                    break
                }
                if(snap.metadata.isFromCache)reason="Só há dados salvos no aparelho."
                else if(snap.metadata.hasPendingWrites())reason="Há alterações aguardando sincronização."
                val confirmed=!snap.metadata.isFromCache && !snap.metadata.hasPendingWrites()
                if(!force) {
                    pages.fullSnapshot(snap.documents.filterNot { it.metadata.hasPendingWrites() },confirmed)
                    break
                }
                if(!pages.append(snap.documents.filterNot { it.metadata.hasPendingWrites() },confirmed))break
                page=queries.getValue(source).startAfter(snap.documents.last())
                    .limit(CATALOG_PAGE_SIZE.toLong()).get(Source.SERVER)
            }
            if(closed)return null
            if(!pages.complete)issues.add("$name • $reason")
            else if(removals.isNotEmpty()) {
                val prefix=when(source) {
                    "edits" -> "catalog_point_overrides/"
                    "road" -> "road_restrictions/"
                    "clearance" -> "road_clearances/"
                    else -> "road_segments/"
                }
                for((key,at) in removals)if(key.startsWith(prefix) && now>at) {
                    val doc=pages.documents.find { it.id==key.removePrefix(prefix) }
                    if(if(source=="edits")doc?.get("removed")==true else doc==null)removals.remove(key,at)
                }
            }
            val points=mutableMapOf<String,RoadRecord>()
            for(doc in pages.documents) {
                val fields=doc.data?:continue
                if(source=="edits") { edits[doc.id]=JSONObject(fields).put("updated_at",fields["updated_at"]);continue }
                val status=(fields["verification_status"] as? String)?.trim()?.lowercase(Locale.ROOT)
                if(status !in listOf("official","verified","admin_verified"))continue
                val record=runCatching { RoadCatalog.remote(source,doc.id,fields) }.getOrNull()
                if(record==null)issues.add("$name • Registro sem localização ou traçado válido.")
                else points[doc.id]=record
            }
            if(source=="edits") {
                val current=previousEdits.merge(source,edits,pages.complete,now)
                edits.clear()
                edits.putAll(current)
            }
            else remote.addAll(previousPoints.merge(source,points,pages.complete,now).values)
        }
        val fixed=local.mapNotNull { (s,r)->RoadCatalog.record(s,r,edits) }
        val result=remote+fixed.filterNot { ref ->
            val radius=when(ref.layer) { "ws-tolls"->120; "ws-police"->150;else->return@filterNot false }
            remote.any { it.layer==ref.layer && NativeCommunityGeo.distanceKm(it.point.lat,it.point.lon,ref.point.lat,ref.point.lon)*1000<=radius }
        }
        val relevant=result.filter { it.layer in setOf("ws-clearances","ws-restrictions","ws-segments") }
        val incomplete=issues.isNotEmpty()
        val problem=issues.joinToString("\n\n").ifBlank { null }
        main.post { if(!closed && (!incomplete || force || !TruckNavigation.freshCatalog(now)))
            TruckNavigation.catalog(app,relevant,now,problem) }
        val status=if(incomplete)"Dados parciais ou em cache.\n$problem"
            else "Sincronizado • ${remote.size} registros da web e ${edits.size} correções."
        publish(result,status)
        return problem
    }
}
