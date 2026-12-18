package com.gpscaminhoneiroseguro

import java.net.URL
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

/** The straight-line radius only limits candidates for the server. Displayed distances always come from routing. */
internal object FuelRoads {
    const val LIMIT_KM=100.0
    private fun location(p:RoadPoint)=JSONObject().put("lat",p.lat).put("lon",p.lon)

    fun targets(origin:RoadPoint,places:List<MapPlace>,region:String="Todas as UFs")=
        MapPlace.nearest(places.asSequence(),origin,region,maxKm=LIMIT_KM).map { it.first }

    fun body(origin:RoadPoint,places:List<MapPlace>,truck:NativeTruckProfile):JSONObject {
        require(places.size in 1..50 && places.all { it.km(origin)<=LIMIT_KM })
        return TruckRouting.truckOptions(truck)
            .put("sources",JSONArray().put(location(origin)))
            .put("targets",JSONArray(places.map { location(it.point) }))
    }

    fun lookup(endpoint:String,origin:RoadPoint,places:List<MapPlace>,truck:NativeTruckProfile):Map<MapPlace,Double> {
        val batch=targets(origin,places)
        if(batch.isEmpty())return emptyMap()
        val url=URL(URL(endpoint),"sources_to_targets")
        val raw=TruckRouting.post(url,body(origin,batch,truck))?:return emptyMap()
        return parse(raw,origin,batch)
    }

    fun parse(raw:String,origin:RoadPoint,batch:List<MapPlace>):Map<MapPlace,Double> {
        val data=JSONObject(raw)
        if(data.has("error") || data.optString("units")!="kilometers")return emptyMap()
        val excluded=mutableSetOf<Int>()
        val warnings=data.optJSONArray("warnings")?:JSONArray()
        for(i in 0 until warnings.length()) {
            // A second pass can relax destination-only access. Never display those pairs.
            val warning=warnings.getJSONObject(i)
            val prefix="CostMatrix turned off destination-only on a second pass for connections: "
            val message=warning.optString("text")
            if(warning.optInt("code")!=400 || !message.startsWith(prefix))return emptyMap()
            for(token in message.removePrefix(prefix).split(',')) {
                val index=token.trim().toIntOrNull()?:return emptyMap()
                if(index !in batch.indices)return emptyMap()
                excluded.add(index)
            }
        }
        val matrix=data.getJSONArray("sources_to_targets")
        if(matrix.length()!=1)return emptyMap()
        val row=matrix.getJSONArray(0)
        if(row.length()!=batch.size)return emptyMap()
        return buildMap {
            for(i in batch.indices) {
                if(i in excluded)continue
                val pair=row.optJSONObject(i)?:continue
                if(pair.optInt("from_index",-1)!=0 || pair.optInt("to_index",-1)!=i)continue
                val km=pair.optDouble("distance",Double.NaN)
                val seconds=pair.optDouble("time",Double.NaN)
                if(km !in 0.0..10000.0 || seconds !in 0.0..2592000.0)continue
                val from=runCatching { RoadPoint(pair.getDouble("begin_lat"),pair.getDouble("begin_lon")) }.getOrNull()?:continue
                val to=runCatching { RoadPoint(pair.getDouble("end_lat"),pair.getDouble("end_lon")) }.getOrNull()?:continue
                if(from.metersTo(origin)>300 || to.metersTo(batch[i].point)>300)continue
                if(km*1000+maxOf(10.0,km*10)<from.metersTo(to))continue
                put(batch[i],km)
            }
        }
    }

    fun ordered(places:List<MapPlace>,distances:Map<MapPlace,Double>)=
        places.filter { withinLimit(distances[it]) }.sortedBy { distances.getValue(it) }

    fun withinLimit(km:Double?)=km!=null && km in 0.0..LIMIT_KM

    fun label(place:MapPlace,km:Double?):String {
        require(km==null || withinLimit(km))
        val source=if(place.verified)"Verificado" else "Ref. ANP"
        val locale=Locale.forLanguageTag("pt-BR")
        val distance=when {
            km==null -> "Consultar por rodovia"
            km<1 -> "%.0f m por rodovia".format(locale,km*1000)
            else -> "%.1f km por rodovia".format(locale,km)
        }
        return "${place.name}\n$source • $distance"
    }
}
