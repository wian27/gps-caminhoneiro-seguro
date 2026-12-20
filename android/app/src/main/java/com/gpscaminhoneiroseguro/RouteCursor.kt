package com.gpscaminhoneiroseguro

/** Projection on the original polyline. The route and maneuver indices never change. */
internal data class RouteCursor(val segment:Int,val point:RoadPoint,val meters:Double) {
    // Keep the part which changes on each fix small, even on interstate journeys.
    fun boundary(path:List<RoadPoint>)=minOf((segment/128+1)*128,path.lastIndex)

    fun pathUntil(path:List<RoadPoint>,end:Int):List<RoadPoint> {
        if(segment>=end)return emptyList()
        return buildList(end-segment+1) {
            add(point)
            addAll(path.subList(segment+1,end+1))
        }
    }

    /** Geometry and timing used only by the restriction checks, never for addressing maneuvers. */
    fun remainingForReview(route:NativeRoute):NativeRoute {
        val total=requireNotNull(route.guidance).distances.last()
        if(meters<=0 || meters>=total || segment>=route.path.lastIndex)return route
        val ratio=(total-meters)/total
        return route.copy(path=pathUntil(route.path,route.path.lastIndex),
            meters=route.meters*ratio,seconds=route.seconds?.times(ratio))
    }

    companion object {
        fun at(route:NativeRoute,meters:Double):RouteCursor {
            val along=requireNotNull(route.guidance).distances
            val path=route.path
            if(meters>=along.last())return RouteCursor(path.lastIndex,path.last(),along.last())
            var i=along.binarySearch(meters).let { if(it<0)-it-2 else it }.coerceAtLeast(0)
            while(i<along.lastIndex && along[i+1]<=meters)i++
            val a=path[i]
            val b=path[i+1]
            val t=((meters-along[i])/(along[i+1]-along[i])).coerceIn(0.0,1.0)
            return RouteCursor(i,RoadPoint(a.lat+(b.lat-a.lat)*t,a.lon+(b.lon-a.lon)*t),meters)
        }
    }
}
