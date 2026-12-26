package com.gpscaminhoneiroseguro

import java.text.Normalizer
import java.util.Locale

/** A recognized sentence proposes a draft. It never grants access or publishes anything. */
internal data class PointCommand(val type:String,val speed:Int?=null,val height:Double?=null,
                                val details:Map<String,String> = emptyMap(),val reportOnly:Boolean=false) {
    val communityKind get()=when(type) {
        "weigh_station" -> "balanca_fixa"
        in RoadReport.types -> type
        else -> null
    }
    companion object {
        fun currentPoint():RoadPoint?=currentFix()?.let { RoadPoint(it.latitude,it.longitude) }
        fun currentFix():android.location.Location? {
            val fix=NativeGnss.currentFix()?:return null
            if(!NavigationLocationService.nativeMonitoringActive || fix.accuracy !in 0.1f..20f ||
                android.os.SystemClock.elapsedRealtimeNanos()-fix.elapsedRealtimeNanos !in 0..5_000_000_000L ||
                fix.latitude !in -85.0..85.0 || fix.longitude !in -180.0..180.0)return null
            return fix
        }
        private fun normalized(input:String)=Normalizer.normalize(input.lowercase(Locale.ROOT),Normalizer.Form.NFD)
            .replace(Regex("""\p{M}+"""),"").replace(Regex("""(?<=\d),(?=\d)"""),".")
            .replace(Regex("""[^a-z0-9.]+""")," ").trim(' ','.')
        fun validName(name:String)=name.trim().matches(Regex("""[\p{L}]{2,18}( [\p{L}]{2,18})?""")) &&
            normalized(name) !in setOf("ok","okay","cancelar","parar","salvar","publicar")
        // Keep the original spelling and punctuation of the request for privacy checks and quoted fields.
        fun rawAfterWake(phrase:String,name:String):String? {
            val recognized=afterWake(phrase,name)?:return null
            if(recognized.isEmpty())return ""
            val words=Regex("""[\p{L}\p{M}\d]+""").findAll(phrase).take(4).toList()
            val wakeWords=if(words.firstOrNull()?.value.equals("o",true))2 else 1
            val lastName=words.getOrNull(wakeWords+name.trim().split(" ").size-1)?:return null
            return phrase.substring(lastName.range.last+1).trimStart(' ',',',':','!','?','.')
        }
        fun afterWake(phrase:String,name:String):String? {
            if(!validName(name))return null
            val words=normalized(phrase).replace(Regex("""^o k """),"ok ").replace(Regex("""^okay """),"ok ")
            val prefix="ok "+normalized(name)
            return when {
                words==prefix -> ""
                words.startsWith("$prefix ") -> words.removePrefix("$prefix ")
                else -> null
            }
        }
        private val aliases=mapOf("quebra molas" to "speed_bump","quebra mola" to "speed_bump",
            "posto de combustiveis" to "fuel","posto de gasolina" to "fuel","posto de diesel" to "fuel",
            "portaria de descarga" to "truck_gate","portaria de carga" to "truck_gate",
            "posto de pesagem" to "weigh_station","pesagem de caminhoes" to "weigh_station",
            "posto policial" to "police_base","policia rodoviaria" to "police_base","base da prf" to "police_base",
            "posto da prf" to "police_base","prf" to "police_base","autoeletrica" to "auto_electrician",
            "apoio rodoviario" to "road_support_base","patio para caminhao" to "parking",
            "parada para caminhao" to "parking","estrada de chao" to "dirt","sem pavimento" to "dirt",
            "ponte baixa" to "viaduto","passarela" to "viaduto",
            "balanca" to "weigh_station","oficina" to "truck_workshop","restricao" to "restriction",
            "serra" to "mountain_pass","estrada de terra" to "dirt","radar" to "radar",
            "auto eletrico" to "auto_electrician","obra" to "obra","animal" to "animal")
        private val speeds=listOf("dez","vinte","trinta","quarenta","cinquenta","sessenta","setenta","oitenta","noventa","cem")
        private val truck="""(?:carretas?|caminhao|caminhoes|(?:veiculos? )?pesados?|bitrem|rodotrem)"""
        private val number="""(?:\d{1,3}|${speeds.joinToString("|")})"""
        private val unit="""(?: (?:km h|kmh|km|quilometros?(?: por hora)?))?"""
        private val forTruck=Regex("""\b($number)\b$unit (?:para |pra |por |p )?(?:os? |as? )?$truck\b""")
        private val afterTruck=Regex("""\b$truck (?:com |a |de |limite |velocidade |e de |permitida |aqui |eh )*($number)\b""")
        private val generic=Regex("""\b(?:radar(?: fixo)?|limite|velocidade) (?:com |a |de |limite |velocidade |permitida )*($number)\b""")
        private fun truckSpeed(text:String):Int? {
            val clean=text.replace(Regex("""\b(?:br|${AdminPoint.states.joinToString("|").lowercase(Locale.ROOT)}) ?\d{1,4}\b""")," ")
                .replace(Regex("""\b(?:km|quilometro) \d+(?:\.\d+)?\b""")," ")
                .replace(Regex("""\b\d+\.\d+\b""")," ")
                .replace(Regex("""\s+""")," ")
            // Do not truncate a compound number or guess between conflicting limits.
            if(Regex("""\b(?:${speeds.joinToString("|")}) e (?:um|dois|tres|quatro|cinco|seis|sete|oito|nove)\b""").containsMatchIn(clean))return null
            if(Regex("""\b$number e $number\b""").containsMatchIn(clean))return null
            val explicit=(forTruck.findAll(clean)+afterTruck.findAll(clean)).toList()
            val candidates=when {
                explicit.isNotEmpty() -> explicit
                Regex("""\b(?:leves?|carros?|automoveis|$truck)\b""").containsMatchIn(clean) -> return null
                else -> generic.findAll(clean).toList()
            }
            return candidates.map { m ->
                val token=m.groupValues[1]
                token.toIntOrNull()?:((speeds.indexOf(token)+1)*10)
            }.distinct().singleOrNull()?.takeIf { it in 1..200 }
        }
        private val stopWords=Regex("""\b(nao|nunca|negativo|cancela|cancelar|cancele|apague|apagar|remover|excluir|desfazer|pare)\b""")
        fun cancelled(input:String)=stopWords.containsMatchIn(normalized(input))
        fun reportRequested(input:String)=Regex("""\b(relato|relate|relatar|avisar|avisem|avise|alertar|alerta|comunidade)\b""")
            .containsMatchIn(normalized(input))
        private fun matches(s:String):List<Pair<String,String>> {
            val names=AdminPoint.types.map { normalized(it.value) to it.key }+
                RoadReport.types.map { normalized(it.value) to it.key }+aliases.toList()
            return names.sortedByDescending { it.first.length }.filter { (alias,_)->" $s ".contains(" $alias ") }
        }
        fun ambiguous(input:String)=ambiguous(matches(normalized(input)))
        private fun ambiguous(hits:List<Pair<String,String>>):Boolean {
            val first=hits.firstOrNull()?:return false
            return hits.any { it.second!=first.second && !first.first.contains(it.first) }
        }
        private val road=Regex("""\b(BR|${AdminPoint.states.joinToString("|")})[ -]*(\d{1,4})\b""",RegexOption.IGNORE_CASE)
        private val kilometer=Regex("""\b(?:km|quil[oô]metro)\s*(\d{1,4}(?:[.,]\d{1,3})?)\b""",RegexOption.IGNORE_CASE)
        private val name=Regex("""\b(?:chamad[oa]|denominad[oa]|com o nome(?: de)?|nome)\s+([^,;.!?]+?)(?=\s+(?:na |no |rodovia |km |altura |limite )|[,;.!?]|$)""",RegexOption.IGNORE_CASE)
        private fun fields(input:String)=buildMap<String,String> {
            road.findAll(input).map { "${it.groupValues[1].uppercase(Locale.ROOT)}-${it.groupValues[2]}" }
                .distinct().singleOrNull()?.let { put("road_name",it) }
            kilometer.findAll(input).map { it.groupValues[1] }.distinct().singleOrNull()?.let { put("km",it) }
            name.find(input)?.groupValues?.get(1)?.trim()?.takeIf { it.length in 1..120 }?.let { put("name",it) }
        }
        fun parse(input:String):PointCommand? {
            val s=normalized(input)
            if(cancelled(input))return null
            val hits=matches(s)
            val type=hits.firstOrNull()?.second?:return null
            if(ambiguous(hits))return null
            val text=s.substringAfter(hits.first().first).trim()
            val speed=if(type=="radar")truckSpeed(s) else if(type=="speed_bump"){
                val token=Regex("""^(?:(?:de|a|limite|velocidade|fixo|para caminhoes) )*(\d{1,3}|[a-z]+)(?: |$)""")
                    .find(text)?.groupValues?.get(1)
                val candidate=token?.toIntOrNull()?:((speeds.indexOf(token)+1)*10)
                candidate.takeIf { it in 1..200 && !Regex("""\b(br|km da|quilometro|rodovia|e [a-z]+)\b""").containsMatchIn(text) }
            } else null
            val height=if(type=="viaduto")Regex("""^(?:(?:de|com|altura|livre) )*(\d{1,2}\.\d{1,2})(?: |m|$)""")
                .find(text)?.groupValues?.get(1)?.toDoubleOrNull()?.takeIf { it>0 } else null
            return PointCommand(type,speed,height,fields(input),reportOnly=reportRequested(input) && type in AdminPoint.types)
        }
    }
}
