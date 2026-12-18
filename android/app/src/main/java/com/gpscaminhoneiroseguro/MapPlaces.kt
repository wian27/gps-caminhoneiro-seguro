package com.gpscaminhoneiroseguro

/** Distances are straight-line estimates from the viewport, not heavy vehicle routes. */
internal data class MapPlace(val layer:String,val point:RoadPoint,val name:String,val uf:String,
                             val details:String,val verified:Boolean=false) {
    fun km(center:RoadPoint)=NativeCommunityGeo.distanceKm(center.lat,center.lon,point.lat,point.lon)

    companion object {
        fun nearest(places:Sequence<MapPlace>,center:RoadPoint,region:String,limit:Int=50)=places
            .filter { region=="Todas as UFs" || it.uf.equals(region,true) }
            .map { it to it.km(center) }
            .sortedWith(compareBy<Pair<MapPlace,Double>> { it.second }.thenBy { it.first.name })
            .take(limit).toList()
    }
}
