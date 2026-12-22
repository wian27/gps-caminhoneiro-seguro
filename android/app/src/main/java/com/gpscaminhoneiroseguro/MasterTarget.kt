package com.gpscaminhoneiroseguro

import com.google.firebase.Timestamp
import com.google.firebase.firestore.GeoPoint
import java.util.Locale

internal fun RoadPoint.pretty()="%.6f, %.6f".format(Locale.US,lat,lon)

/** The identity of an imported point is computed BEFORE applying any correction. */
@ConsistentCopyVisibility
internal data class MasterTarget private constructor(val collection:String,val id:String,val version:Timestamp?) {
    val imported get()=collection=="catalog_point_overrides"
    val fuel get()=collection=="fuel_stations"
    val segment get()=collection=="road_segments"
    val key get()="$collection/$id"
    fun current(exists:Boolean,updated:Timestamp?)=if(imported && version==null)!exists else exists && version==updated

    fun failure(deleting:Boolean,code:String?,stage:String?=null):String {
        val verb=if(deleting)"excluir" else "salvar"
        val reason=when(code) {
            "PERMISSION_DENIED" -> when(stage) {
                "PERFIL" -> "O Firebase impediu a consulta do perfil administrativo."
                "SEM_MASTER" -> "A conta conectada não tem a função Master no servidor."
                "LEITURA" -> "Perfil Master confirmado. O Firebase negou a leitura de $collection."
                "GRAVACAO" -> "Perfil Master confirmado. O Firebase recusou a gravação em $collection ou em admin_audit_logs. Nenhuma alteração foi aplicada."
                else -> "O Firebase negou acesso a $collection ou à auditoria. Verifique o perfil Master."
            }
            "UNAUTHENTICATED" -> "Entre de novo na conta Master."
            "UNAVAILABLE","DEADLINE_EXCEEDED" -> "Sem confirmação do servidor. Confira a conexão e atualize o mapa antes de tentar novamente."
            "ABORTED","FAILED_PRECONDITION","NOT_FOUND" -> "O ponto pode ter mudado. Atualize o mapa e confira o cadastro."
            "RESOURCE_EXHAUSTED" -> "O limite de uso do Firebase foi atingido. Tente mais tarde."
            else -> "Atualize o mapa e tente novamente. Se persistir, envie este aviso em Reportar problema."
        }
        return "Não foi possível $verb o ponto. $reason"+(code?.let { "\n\nCódigo • $it" }?:"")
    }

    companion object {
        fun forRecord(source:String,importedKey:String?,id:String,version:Timestamp?):MasterTarget? {
            val collection=when(source) {
                "road"->"road_restrictions"
                "clearance"->"road_clearances"
                "segment"->"road_segments"
                "fuel"->"fuel_stations"
                in RoadCatalog.sources->"catalog_point_overrides"
                else->return null
            }
            val document=if(collection=="catalog_point_overrides")importedKey?:return null else id
            if(document.isBlank() || document=="null" || '/' in document || document=="." || document=="..")return null
            return MasterTarget(collection,document,version)
        }
    }
}

internal class MasterChange(val record:RoadRecord) {
    val target=requireNotNull(record.target)
    private val row=record.row
    private fun text(vararg keys:String)=keys.firstNotNullOfOrNull {
        row.optString(it).takeUnless { v->v.isBlank() || v=="null" }
    }.orEmpty()
    val fields=linkedMapOf<String,String>().apply {
        put("name",record.name)
        if(!target.fuel)put("road_name",text("road_name","rodovia"))
        if(!target.fuel && !target.imported)put("km",text("km"))
        put("city",text("city","municipio"))
        put("state_code",record.uf)
        put("latitude",record.point.lat.toString())
        put("longitude",record.point.lon.toString())
        if(record.layer in setOf("ws-radars","ws-bumps"))put("speed_limit_kmh",text("speed_limit_kmh","limite_pesado_kmh"))
        if(record.layer=="ws-clearances") {
            put("clearance_height_m",text("clearance_height_m"))
            put("clearance_width_m",text("clearance_width_m"))
        }
        if(record.layer=="ws-restrictions")for(k in AdminPoint.specific("restriction"))put(k,text(k))
        if(!target.fuel)put("description",text("description","observacao"))
    }
    fun point(values:Map<String,String>):RoadPoint {
        fun number(k:String)=values[k]?.replace(',','.')?.toDoubleOrNull()?:Double.NaN
        val lat=number("latitude")
        val lon=number("longitude")
        require(lat in -85.0..85.0 && lon in -180.0..180.0){"Confira latitude e longitude."}
        return RoadPoint(lat,lon)
    }

    fun update(values:Map<String,String>,stamp:Any,original:Map<String,Any>? = null):Map<String,Any> {
        require(values.keys==fields.keys)
        val p=point(values)
        val patch=mutableMapOf<String,Any>()
        for((k,v) in values) {
            if(k=="latitude" || k=="longitude")continue
            when(k) {
                "speed_limit_kmh","restricted_axles","restricted_pbtc_above_t","clearance_height_m",
                "clearance_width_m","max_height_m","max_width_m","max_length_m" -> {
                    if(v.isBlank() && fields[k].isNullOrBlank() && k!="clearance_height_m")continue
                    val n=v.replace(',','.').toDoubleOrNull()
                    require(n!=null && n.isFinite() && n>0 &&
                        (k!="speed_limit_kmh" || n<=200 && n%1.0==0.0) &&
                        (k!="restricted_axles" || n in 2.0..20.0 && n%1.0==0.0)){"Confira ${AdminPoint.labels[k]}."}
                    patch[k]=if(k=="speed_limit_kmh" || k=="restricted_axles")n.toInt() else n
                }
                "state_code" -> {
                    val uf=v.uppercase(Locale.ROOT)
                    require(uf.isBlank() || uf in AdminPoint.states){"Confira a UF."}
                    patch[k]=uf
                }
                "restricted_vehicle_type" -> {
                    require(v in AdminPoint.vehicles || v==fields[k]){"Confira o tipo de veículo."}
                    if(v!=fields[k])patch[k]=v
                }
                "blocked_hours_start","blocked_hours_end" -> {
                    if(values["blocked_hours_start"].isNullOrBlank() && values["blocked_hours_end"].isNullOrBlank() && fields[k].isNullOrBlank())continue
                    require(v.matches(Regex("""(?:[01]\d|2[0-3]):[0-5]\d"""))){"Confira os horários (HH:mm)."}
                    patch[k]=v
                }
                else -> {
                    val max=AdminPoint.sizes[k]?:if(target.imported)160 else 120
                    require(v.length<=max && (k!="name" || v.isNotBlank())){"Confira ${AdminPoint.labels[k]} (até $max caracteres)."}
                    patch[k]=v
                }
            }
        }
        if(target.imported) {
            patch["latitude"]=p.lat
            patch["longitude"]=p.lon
            return mapOf("removed" to false,"patch" to patch,"updated_at" to stamp)
        }
        val pos=GeoPoint(p.lat,p.lon)
        if(target.segment) {
            patch["start_location"]=pos
            if(original!=null && p!=record.point) {
                val geometry=original["geometry"] as? List<*> ?: error("Trecho sem geometria.")
                require(geometry.size>=2 && pos!=original["end_location"]){"Confira os extremos do trecho."}
                patch["geometry"]=listOf(pos)+geometry.drop(1)
            }
        } else patch["location"]=pos
        patch["verification_status"]="verified"
        patch["updated_at"]=stamp
        return patch
    }

    fun removal(stamp:Any)=mapOf("removed" to true,"patch" to emptyMap<String,Any>(),"updated_at" to stamp)

    fun audit(values:Map<String,String>?,uid:String,actor:String,email:String,stamp:Any):Map<String,Any> {
        val p=values?.let(::point)?:record.point
        return mapOf("actor_uid" to uid,"actor_name" to actor.take(120),"actor_email" to email.take(254),
            "action" to if(values==null)"delete" else "update","entity_collection" to target.collection,
            "record_id" to target.id.take(128),"record_name" to (values?.get("name")?:record.name).take(160),
            "record_type" to text("alert_type","record_type").ifBlank { if(record.layer=="ws-radars")"radar" else record.layer.removePrefix("ws-") }.take(80),
            "location" to GeoPoint(p.lat,p.lon),"created_at" to stamp)
    }
}
