package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.widget.*
import com.google.firebase.Timestamp
import com.google.firebase.firestore.*
import org.json.JSONObject
import java.util.Date

internal data class RoadReport(val id:String,val kind:String,val point:RoadPoint,val time:Long,val limit:Int?) {
    companion object {
        val types=linkedMapOf("acidente" to "Acidente", "interdicao" to "Interdição", "buraco" to "Buraco",
            "objeto" to "Objeto na pista", "obra" to "Obras", "congestionamento" to "Congestionamento",
            "veiculo_parado" to "Veículo parado", "alagamento" to "Alagamento", "deslizamento" to "Deslizamento",
            "pista_escorregadia" to "Pista escorregadia", "neblina" to "Neblina", "animal" to "Animal na pista",
            "vento_forte" to "Vento forte", "outro" to "Outro risco", "policia" to "Fiscalização", "radar" to "Radar",
            "balanca_fixa" to "Balança fixa", "balanca_movel" to "Balança móvel", "balanca_encerrada" to "Pesagem encerrada")
        fun active(rows:List<RoadReport>,now:Long):List<RoadReport> {
            val stations=mutableListOf<RoadPoint>()
            return rows.sortedWith(compareByDescending<RoadReport>{it.time}.thenByDescending{it.id}).filter { r ->
                val ttl=if(r.kind=="balanca_movel")1800000L else 3600000L
                if(r.kind !in types || now-r.time !in -120000L until ttl)return@filter false
                if(!r.kind.startsWith("balanca_"))return@filter true
                if(stations.any { NativeCommunityGeo.distanceKm(it.lat,it.lon,r.point.lat,r.point.lon)<=0.08 })return@filter false
                stations.add(r.point)
                r.kind!="balanca_encerrada"
            }
        }
    }
}

internal class NativeRoadReports(private val screen:Activity,private val display:(List<RoadRecord>)->Unit) {
    private var listener:ListenerRegistration?=null
    private var generation=0
    private var reports=emptyList<RoadReport>()
    private var displayed=emptyList<String>()
    fun stop() {
        generation++
        listener?.remove()
        listener=null
        reports=emptyList()
        refresh()
    }
    fun start() {
        stop()
        val uid=NativeTruckProfile.uid(screen)?:return
        val ticket=generation
        listener=FirebaseFirestore.getInstance().collection("gps_road_reports")
            .whereGreaterThanOrEqualTo("created_at",Timestamp(Date(System.currentTimeMillis()-3600000)))
            .orderBy("created_at",Query.Direction.DESCENDING).limit(250)
            .addSnapshotListener(MetadataChanges.INCLUDE) { snap,error ->
                if(ticket!=generation || uid!=NativeTruckProfile.uid(screen))return@addSnapshotListener
                if(error!=null || snap==null || snap.metadata.isFromCache) {
                    reports=emptyList()
                    refresh()
                    return@addSnapshotListener
                }
                reports=snap.documents.mapNotNull { doc ->
                    val p=doc.get("location") as? GeoPoint?:return@mapNotNull null
                    if(p.latitude !in -85.0..85.0)return@mapNotNull null
                    val at=(doc.get("observed_at")?:doc.get("created_at")) as? Timestamp?:return@mapNotNull null
                    RoadReport(doc.id,doc.get("kind") as? String?:return@mapNotNull null,
                        RoadPoint(p.latitude,p.longitude),at.toDate().time,(doc.get("speed_limit_kmh") as? Number)?.toInt())
                }
                refresh()
            }
    }
    fun refresh() {
        val active=RoadReport.active(reports,System.currentTimeMillis())
        val ids=active.map { it.id }
        if(displayed==ids)return
        displayed=ids
        display(active.map { r ->
            val time=android.text.format.DateFormat.format("HH:mm",Date(r.time))
            val limit=r.limit?.let { " • $it km/h" }.orEmpty()
            RoadRecord("ws-reports",r.point,"",RoadReport.types.getValue(r.kind),
                "Relato comunitário às $time$limit. Informação não verificada.",JSONObject())
        })
    }
    private fun toast(text:String)=Toast.makeText(screen,text,Toast.LENGTH_LONG).show()
    fun choose(point:RoadPoint,proposed:String?=null,suggestedSpeed:Int?=null) {
        val uid=NativeTruckProfile.uid(screen)?:return toast("Entre em Meu perfil para publicar um alerta.")
        fun review(kind:String) {
                if(uid!=NativeTruckProfile.uid(screen))return
                val at=System.currentTimeMillis()
                val dialog=AlertDialog.Builder(screen).setTitle(RoadReport.types.getValue(kind))
                    .setMessage("Compartilhar o ponto %.5f, %.5f com os usuários da comunidade? O registro identifica sua conta. Envie apenas o que observou e com o veículo parado.".format(point.lat,point.lon))
                    .setNegativeButton("Cancelar",null)
                val speed=if(kind=="radar")EditText(screen).apply {
                    hint="Limite em km/h (opcional)"
                    if(suggestedSpeed!=null)setText(suggestedSpeed.toString())
                    inputType=android.text.InputType.TYPE_CLASS_NUMBER
                    dialog.setView(this)
                } else null
                dialog.setPositiveButton("Publicar"){_,_->
                    if(uid!=NativeTruckProfile.uid(screen))return@setPositiveButton
                    val value=speed?.text?.toString().orEmpty()
                    val limit=value.toIntOrNull()
                    if(value.isNotBlank() && (limit==null || limit !in 1..200)){
                        toast("Limite inválido. Informe de 1 a 200 km/h.");return@setPositiveButton
                    }
                    val data=mutableMapOf<String,Any>("kind" to kind,"user_id" to uid,
                        "location" to GeoPoint(point.lat,point.lon),"created_at" to FieldValue.serverTimestamp())
                    if(kind.startsWith("balanca_"))data["observed_at"]=Timestamp(Date(at))
                    if(limit!=null)data["speed_limit_kmh"]=limit
                    val db=FirebaseFirestore.getInstance()
                    val ref=db.collection("gps_road_reports").document()
                    // Transactions require a connection. A delayed send would give stale hazards a fresh timestamp.
                    db.runTransaction { tx ->
                        check(System.currentTimeMillis()-at in 0L..120000L)
                        tx.set(ref,data)
                        true
                    }.addOnCompleteListener(screen) {
                        toast(if(it.isSuccessful)"Alerta publicado." else "Falha ao publicar. Confira a conexão.")
                    }
                }.show()
        }
        if(proposed!=null && proposed in RoadReport.types)return review(proposed)
        AlertDialog.Builder(screen).setTitle("Relatar condição na via")
            .setItems(RoadReport.types.values.toTypedArray()){_,i->review(RoadReport.types.keys.elementAt(i))}
            .setNegativeButton("Cancelar",null).show()
    }
}
