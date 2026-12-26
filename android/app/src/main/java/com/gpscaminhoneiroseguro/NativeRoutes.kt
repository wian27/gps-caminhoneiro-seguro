package com.gpscaminhoneiroseguro

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.*

internal data class RoadPoint(val lat:Double,val lon:Double) {
    init { require(lat in -85.0..85.0 && lon in -180.0..180.0) }
    fun pair()=JSONArray().put(lon).put(lat)
    companion object {
        fun from(pair:JSONArray)=RoadPoint(pair.getDouble(1),pair.getDouble(0))
    }
}
internal data class TripStop(val label:String,val point:RoadPoint)
internal data class NativeRoute(val stops:List<TripStop>,val path:List<RoadPoint>,
                                val meters:Double,val seconds:Double?,val source:String,
                                val guidance:TruckPlan?=null,val caution:String?=null,
                                val curvePenalty:Int=0,val routerWarning:Boolean=false,
                                val bends:List<CurveFilter.Finding> = emptyList()) {
    init {
        require(stops.size in 2..12 && path.size in 2..150000 && meters.isFinite() && meters>0)
        require(seconds==null || (seconds.isFinite() && seconds>0))
    }
    // Planned course for a stopped vehicle. It is never used as a GPS heading for matching.
    fun courseFrom(index:Int):Float? {
        val a=path[index]
        for(i in index+1..path.lastIndex) {
            val b=path[i]
            val dx=(b.lon-a.lon)*cos(Math.toRadians(a.lat))
            val dy=b.lat-a.lat
            if(hypot(dx,dy)>0.000001)return ((Math.toDegrees(atan2(dx,dy))+360)%360).toFloat()
        }
        return null
    }
    val title get()=stops.first().label+" → "+stops.last().label
    fun summary():String {
        val minutes=seconds?.let { ceil(it/60).toInt() }
        val lang=guidance?.language?:RouteLanguage.PT
        val count=stops.size-2
        val stopText=when(count) {
            0 -> ""
            1 -> lang.text(" • 1 parada"," • 1 stop"," • 1 parada")
            else -> lang.text(" • $count paradas"," • $count stops"," • $count paradas")
        }
        val duration=when {
            minutes==null -> ""
            minutes<60 -> " • $minutes min"
            else -> " • ${minutes/60} h ${minutes%60} min"
        }
        return "%.1f km".format(lang.locale,meters/1000)+duration+stopText
    }
    fun encode():String=JSONObject().put("stops",JSONArray(stops.map {
        JSONObject().put("name",it.label).put("point",it.point.pair())
    })).put("path",JSONArray(path.map { it.pair() })).put("m",meters).put("s",seconds)
        .put("source",source).toString()

    companion object {
        fun decode(raw:String):NativeRoute {
            val json=JSONObject(raw)
            val rows=json.getJSONArray("stops")
            val stops=List(rows.length()) { i ->
                val row=rows.getJSONObject(i)
                TripStop(row.getString("name"),RoadPoint.from(row.getJSONArray("point")))
            }
            return NativeRoute(stops,geometry(json.getJSONArray("path")),json.getDouble("m"),
                if(json.has("s"))json.getDouble("s") else null,json.getString("source"))
        }
        private fun geometry(coords:JSONArray):List<RoadPoint> {
            require(coords.length() in 2..150000)
            return List(coords.length()) { RoadPoint.from(coords.getJSONArray(it)) }
        }
    }
}

/** Index of short route segments for approximate roadside matches, never a clearance guarantee. */
internal class RouteVicinity(path:List<RoadPoint>) {
    private val cells=HashMap<Long,MutableList<Int>>()
    private val points=path
    private fun key(x:Int,y:Int)=(x.toLong() shl 32) xor (y.toLong() and 0xffffffffL)
    private fun cell(n:Double)=floor(n*100).toInt()
    init {
        for(i in 1 until path.size) {
            val a=path[i-1];val b=path[i]
            val steps=max(abs(cell(a.lat)-cell(b.lat)),abs(cell(a.lon)-cell(b.lon))).coerceIn(1,1000)
            for(j in 0..steps) {
                val x=cell(a.lon+(b.lon-a.lon)*j/steps)
                val y=cell(a.lat+(b.lat-a.lat)*j/steps)
                val list=cells.getOrPut(key(x,y)) { mutableListOf() }
                if(list.lastOrNull()!=i)list.add(i)
            }
        }
    }
    fun forNearbySegments(p:RoadPoint,visit:(Int)->Unit) {
        for(x in cell(p.lon)-1..cell(p.lon)+1) for(y in cell(p.lat)-1..cell(p.lat)+1) {
            for(i in cells[key(x,y)]?:continue)visit(i-1)
        }
    }
    fun near(p:RoadPoint,meters:Double=120.0):Boolean {
        val scale=111320*cos(p.lat*PI/180)
        for(x in cell(p.lon)-1..cell(p.lon)+1) for(y in cell(p.lat)-1..cell(p.lat)+1) {
            for(i in cells[key(x,y)]?:continue) {
                val a=points[i-1];val b=points[i]
                val ax=(a.lon-p.lon)*scale;val ay=(a.lat-p.lat)*111320
                val dx=(b.lon-a.lon)*scale;val dy=(b.lat-a.lat)*111320
                val t=(-(ax*dx+ay*dy)/(dx*dx+dy*dy).coerceAtLeast(0.0001)).coerceIn(0.0,1.0)
                if(hypot(ax+dx*t,ay+dy*t)<=meters)return true
            }
        }
        return false
    }
}
