package com.gpscaminhoneiroseguro

import kotlin.math.*

/** Fixed cameras are compared to the local direction at the camera, including on bends. */
internal class RadarRoad(val route:NativeRoute) {
    private val path=route.path
    private val along=route.guidance?.distances?:DoubleArray(path.size).also { a ->
        for(i in 1..path.lastIndex)a[i]=a[i-1]+path[i-1].metersTo(path[i])
    }
    private val vicinity by lazy { RouteVicinity(path) }
    data class Match(val lateral:Double,val meters:Double,val heading:Double)

    private fun project(point:RoadPoint,index:Int,scale:Double,maxGap:Double=12.0):Match? {
        val a=path[index]
        val b=path[index+1]
        val dx=(b.lon-a.lon)*scale
        val dy=(b.lat-a.lat)*111320
        val squared=dx*dx+dy*dy
        if(squared<0.01)return null
        val x=(point.lon-a.lon)*scale
        val y=(point.lat-a.lat)*111320
        val projection=(x*dx+y*dy)/squared
        // For the route summary exclude points beyond the start or destination.
        if(maxGap>12 && ((index==0 && projection<0) ||
            (index==path.lastIndex-1 && projection>1)))return null
        val t=projection.coerceIn(0.0,1.0)
        val gap=hypot(x-t*dx,y-t*dy)
        if(gap>maxGap)return null
        return Match(gap,along[index]+(along[index+1]-along[index])*t,Math.toDegrees(atan2(dx,dy)))
    }

    /** A second visit after leaving the area is another passage, not another POI. */
    fun passages(point:RoadPoint,range:Double):List<Match> {
        val scale=111320*cos(Math.toRadians(point.lat))
        val indices=mutableSetOf<Int>()
        vicinity.forNearbySegments(point) { indices.add(it) }
        val hits=mutableListOf<Match>()
        var previous=-1
        for(i in indices.sorted()) {
            val hit=project(point,i,scale,range)?:continue
            if(hits.isEmpty() || i>previous+1 || point.metersTo(path[i])>range)hits.add(hit)
            else if(hit.lateral<hits.last().lateral)hits[hits.lastIndex]=hit
            previous=i
        }
        return hits
    }

    /** Also works for a map-only trip with no live maneuver cursor. */
    fun locate(point:RoadPoint,heading:Double,progress:Double?):Double? {
        val scale=111320*cos(Math.toRadians(point.lat))
        val found=mutableListOf<Match>()
        fun consider(i:Int) {
            val hit=project(point,i,scale)?:return
            if(hit.lateral>10 || difference(heading,hit.heading)>50)return
            if(progress!=null && abs(hit.meters-progress)>35)return
            found.add(hit)
        }
        if(progress==null)vicinity.forNearbySegments(point,::consider)
        else {
            for(i in segmentAt(progress-40) until path.lastIndex) {
                if(along[i]>progress+40)break
                consider(i)
            }
        }
        val best=found.minByOrNull { it.lateral }?:return null
        if(found.any { abs(it.meters-best.meters)>35 && it.lateral<=best.lateral+5 })return null
        return best.meters
    }

    private fun segmentAt(m:Double)=along.binarySearch(m).let { if(it<0)max(0,-it-2) else it }

    fun ahead(origin:Double,camera:RoadPoint,direction:Double?,radius:Int):Float? {
        val scale=111320*cos(Math.toRadians(camera.lat))
        var nearest:Match?=null
        for(i in segmentAt(origin-12) until path.lastIndex) {
            if(along[i]>origin+radius+12)break
            val hit=project(camera,i,scale)?:continue
            if(hit.meters<origin-12 || hit.meters>origin+radius+12)continue
            if(nearest==null || hit.lateral<nearest.lateral)nearest=hit
        }
        val hit=nearest?:return null
        if(hit.lateral>width(direction) || !compatible(direction,hit.heading))return null
        return (hit.meters-origin).takeIf { it>0 && it<=radius }?.toFloat()
    }

    companion object {
        private fun width(direction:Double?)=if(direction==null)6.0 else 8.0
        fun difference(a:Double,b:Double)=abs((a-b+900)%360-180)
        private fun compatible(direction:Double?,heading:Double)=direction==null || difference(direction,heading)<=55
        // Without a route use only the narrow forward projection of actual movement.
        fun straight(distance:Float,angle:Float,heading:Double,direction:Double?):Float? {
            if(angle>=90 || !compatible(direction,heading))return null
            val rad=Math.toRadians(angle.toDouble())
            if(distance*sin(rad)>width(direction))return null
            return (distance*cos(rad)).toFloat()
        }
    }
}
