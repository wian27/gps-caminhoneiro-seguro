package com.gpscaminhoneiroseguro

import java.util.Locale
import kotlin.math.*

/** CRESCENTE is the direction of increasing kilometre posts, not a compass bearing. */
internal class RadarDirections(records:List<RoadRecord>) {
    private fun road(r:RoadRecord)=r.row.optString("rodovia").ifBlank { r.row.optString("road_name") }
        .uppercase(Locale.ROOT).replace(Regex("[^A-Z0-9]"),"")
    private val references=records.filter { it.layer=="ws-radars" && it.uf.isNotBlank() &&
        it.row.optDouble("km").isFinite() && road(it).isNotBlank() }.groupBy { it.uf to road(it) }

    fun heading(record:RoadRecord):Double? {
        val row=record.row
        val tag=row.optString("sentido").ifBlank { row.optString("direction") }.trim().uppercase(Locale.ROOT)
        for(value in listOf(row.optDouble("travel_heading"),row.optDouble("heading"),tag.toDoubleOrNull())) {
            if(value!=null && value in 0.0..360.0)return value%360
        }
        val compass=when(tag) {
            "N","NORTE"->0.0
            "NE","NORDESTE"->45.0
            "L","E","LESTE"->90.0
            "SE","SUDESTE"->135.0
            "S","SUL"->180.0
            "SO","SW","SUDOESTE"->225.0
            "O","W","OESTE"->270.0
            "NO","NW","NOROESTE"->315.0
            else->null
        }
        if(tag!="CRESCENTE" && tag!="DECRESCENTE")return compass
        val km=row.optDouble("km")
        if(!km.isFinite())return null
        val p=record.point
        val scale=cos(Math.toRadians(p.lat))
        val bearings=references[record.uf to road(record)].orEmpty().mapNotNull { other ->
            val delta=other.row.optDouble("km")-km
            if(abs(delta) !in 0.15..12.0)return@mapNotNull null
            val q=other.point
            val stretch=p.metersTo(q)/(abs(delta)*1000)
            if(stretch !in 0.75..1.2)return@mapNotNull null
            val sign=if((delta>0)==(tag=="CRESCENTE"))1 else -1
            val angle=Math.toDegrees(atan2(sign*(q.lon-p.lon)*scale,sign*(q.lat-p.lat)))
            abs(delta) to ((angle+360)%360)
        }.sortedBy { it.first }
        val best=bearings.firstOrNull()?:return null
        if(bearings.any { it.first<=best.first*2 && RadarRoad.difference(it.second,best.second)>60 })return null
        return best.second
    }
}
