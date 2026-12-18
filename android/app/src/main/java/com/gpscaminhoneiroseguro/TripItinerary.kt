package com.gpscaminhoneiroseguro

/** Only an explicit GPS choice may omit the first municipality. */
internal data class TripItinerary(
    val gps:Boolean,
    val origin:NativeCityIndex.City?,
    val stops:List<NativeCityIndex.City>,
    val destination:NativeCityIndex.City?
) {
    val municipalities=listOfNotNull(origin)+stops+listOfNotNull(destination)
    val labels=(if(gps)listOf("Meu local") else emptyList())+municipalities.map { it.toString() }

    fun problem():String?=when {
        (gps && origin!=null) || (!gps && origin==null) || destination==null -> "Selecione origem e destino."
        stops.size>MAX_STOPS -> "Selecione até 10 paradas."
        municipalities.zipWithNext().any { it.first.code==it.second.code } ->
            "Remova os municípios repetidos em sequência."
        else -> null
    }

    companion object { const val MAX_STOPS=10 }
}
