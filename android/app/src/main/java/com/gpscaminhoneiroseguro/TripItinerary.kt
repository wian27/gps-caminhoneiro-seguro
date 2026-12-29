package com.gpscaminhoneiroseguro

/** Only an explicit GPS choice may omit the first municipality. */
internal data class TripItinerary(
    val gps:Boolean,
    val origin:NativeCityIndex.City?,
    val stops:List<NativeCityIndex.City>,
    val destination:NativeCityIndex.City?,
    val gate:RoadPoint?=null,
    val shared:Boolean=false,
    val originPoint:RoadPoint?=null,
    val stopPoints:List<RoadPoint?> = emptyList()
) {
    val municipalities=listOfNotNull(origin)+stops+listOfNotNull(destination)
    val labels=(if(gps)listOf("Meu local") else emptyList())+municipalities.map { it.toString() }

    // Keep exact imported coordinates on their original leg, without adding coordinates to history labels.
    private val overrides:List<RoadPoint?> get()=buildList {
        if(origin!=null)add(originPoint)
        stops.indices.forEach { add(stopPoints.getOrNull(it)) }
        if(destination!=null)add(gate)
    }
    fun routeStops(byCode:Map<String,RoadPoint>)=municipalities.mapIndexed { i,city ->
        val exact=overrides.getOrNull(i)
        val label=if(exact==null)city.toString() else if(i==municipalities.lastIndex && !shared)"Portaria • $city" else "Ponto recebido • $city"
        TripStop(label,exact?:byCode.getValue(city.code))
    }

    fun problem():String?=when {
        (gps && (origin!=null || originPoint!=null)) || (!gps && origin==null) || destination==null -> "Selecione origem e destino."
        stops.size>MAX_STOPS -> "Selecione até 10 paradas."
        municipalities.zipWithNext().withIndex().any { (i,pair)->
            pair.first.code==pair.second.code &&
                (overrides[i]==overrides[i+1])
        } ->
            "Remova os municípios repetidos em sequência."
        else -> null
    }

    companion object {
        const val MAX_STOPS=10
        // Manual decimal degrees for Brazilian destinations. Never interpret a URL as a point.
        fun parseGate(text:String):RoadPoint? {
            val parts=text.trim().split(',')
            if(parts.size!=2)return null
            val decimal=Regex("-?[0-9]{1,3}[.][0-9]+")
            if(!parts.all { decimal.matches(it.trim()) })return null
            val lat=parts[0].trim().toDoubleOrNull()?:return null
            val lon=parts[1].trim().toDoubleOrNull()?:return null
            if(lat !in -34.0..6.0 || lon !in -74.0..-28.0)return null
            return RoadPoint(lat,lon)
        }
    }
}

