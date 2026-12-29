package com.gpscaminhoneiroseguro

import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/** Distances follow the polyline. A nearby fixed base is not a report of active policing. */
internal class TripBrief private constructor(
    private val lang:RouteLanguage,private val bases:List<Pass>,val tolls:List<Pass>,
    val tollText:String,private val hasCatalog:Boolean
) {
    data class Pass(val record:RoadRecord,val at:Double)
    fun police(progress:Double=0.0,spoken:Boolean=false):String {
        if(!hasCatalog)return lang.text("Bases policiais • dados indisponíveis","Police bases unavailable","Bases policiales no disponibles")
        val ahead=bases.filter { it.at>=progress }.distinctBy { it.record.point }
        val n=ahead.size
        val next=ahead.firstOrNull()?:return lang.text("Nenhuma base policial identificada à frente.",
            "No police bases identified ahead.","Ninguna base policial identificada por delante.")
        val meters=next.at-progress
        val measure=if(meters<1000)"${meters.roundToInt()} "+if(spoken)lang.text("metros","meters","metros") else "m"
            else "%.1f ".format(lang.locale,meters/1000)+if(spoken)lang.text("quilômetros","kilometers","kilómetros") else "km"
        val title=next.record.name.trim().take(if(spoken)50 else 90)
        val info=if(n==1)lang.text("Uma base policial","One police base","Una base policial")
            else lang.text("$n bases policiais","$n police bases","$n bases policiales")
        return info+lang.text(" perto da rota. Mais próxima • $title, a $measure.",
            " near the route. Nearest • $title, in $measure."," cerca de la ruta. Más cercana • $title, a $measure.")
    }
    internal data class BasePrompt(val point:RoadPoint,val stage:Int,val text:String)
    fun approachingBase(progress:Double,mode:PoliceBaseNotice,gate:PoliceBaseVoiceGate):BasePrompt? {
        if(!hasCatalog || mode==PoliceBaseNotice.OFF || !progress.isFinite())return null
        for(pass in bases) {
            val distance=pass.at-progress
            val stage=mode.stage(distance)?:continue
            if(!gate.allowed(pass.record.point,stage))continue
            val name=pass.record.name.trim().take(60)
            val measure=if(distance<1000)"${distance.roundToInt()} "+lang.text("metros","meters","metros")
                else "%.1f ".format(lang.locale,distance/1000)+lang.text("quilômetros","kilometers","kilómetros")
            val title=lang.text("Base policial fixa cadastrada","Registered fixed police base","Base policial fija registrada")
            return BasePrompt(pass.record.point,stage,"$title. $name. "+
                lang.text("A aproximadamente $measure.","Approximately $measure ahead.","Aproximadamente a $measure."))
        }
        return null
    }
    fun message(progress:Double=0.0)=police(progress)+"\n\n"+tollText
    fun voice(progress:Double):String?=if(hasCatalog)police(progress,true) else null

    companion object {
        fun build(route:NativeRoute,records:List<RoadRecord>,profile:NativeTruckProfile?):TripBrief {
            val lang=route.guidance?.language?:RouteLanguage.PT
            val road=RadarRoad(route)
            val police=mutableListOf<Pass>()
            val booths=mutableListOf<Pass>()
            val directions=RadarDirections(records)
            val today=LocalDate.now(ZoneId.of("America/Sao_Paulo"))
            var uncertain=false
            for(record in records) {
                val base=record.layer=="ws-police"
                if(!base && record.layer!="ws-tolls")continue
                val row=record.row
                if(row.optString("toll_mode")=="validator" || !row.optBoolean("routing_enabled",true))continue
                val hits=road.passages(record.point,if(base)120.0 else 65.0)
                if(hits.isEmpty())continue
                if(base) {
                    for(hit in hits)police.add(Pass(record,hit.meters))
                    continue
                }
                val tag=row.optString("sentido").ifBlank { row.optString("direction") }.trim().lowercase(Locale.ROOT)
                val heading=directions.heading(record)
                val both=tag in setOf("","ambos","ambos os sentidos","crescente/decrescente","bidirecional","both")
                for(hit in hits) {
                    if(heading!=null && RadarRoad.difference(heading,hit.heading)>90)continue
                    if(!both && heading==null)uncertain=true
                    if(heading!=null && RadarRoad.difference(heading,hit.heading)>55)uncertain=true
                    val effective=row.optString("tariff_effective_at")
                    if(effective.isNotBlank() && runCatching { LocalDate.parse(effective)>today }.getOrDefault(true))uncertain=true
                    booths.add(Pass(record,hit.meters))
                }
            }
            booths.sortBy { it.at }
            // Conflicting duplicates or parallel lanes must not inflate the total.
            if(booths.zipWithNext().any { (a,b)-> b.at-a.at<40 && a.record.point.metersTo(b.record.point)<50 })
                uncertain=true
            val plan=route.guidance
            if(plan!=null && plan.legs.any { leg->leg.hasToll && booths.none {
                    it.at in plan.distances[leg.from]..plan.distances[leg.to]
                } })uncertain=true
            val axles=profile?.axles
            val fees=booths.mapNotNull { it.record.tariff(axles)?.let { price->(price*100).roundToLong() } }
            val text=if(uncertain || booths.isEmpty() || fees.size!=booths.size)
                lang.text("Dados insuficientes para calcular pedágios","Insufficient data to calculate tolls",
                    "Datos insuficientes para calcular peajes")
            else {
                val money="R$ %,.2f".format(Locale.forLanguageTag("pt-BR"),fees.sum()/100.0)
                val n=booths.size
                val count=if(n==1)lang.text("1 cobrança","1 charge","1 cobro")
                    else lang.text("$n cobranças","$n charges","$n cobros")
                lang.text("Pedágios estimados","Estimated tolls","Peajes estimados")+" • $money ($count)"
            }
            return TripBrief(lang,police.sortedBy { it.at },booths,text,records.isNotEmpty())
        }
    }
}
