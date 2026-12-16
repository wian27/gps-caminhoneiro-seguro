package com.gpscaminhoneiroseguro

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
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
                                val meters:Double,val seconds:Double?,val source:String) {
    init {
        require(stops.size in 2..12 && path.size in 2..150000 && meters.isFinite() && meters>0)
        require(seconds==null || (seconds.isFinite() && seconds>0))
    }
    val title get()=stops.first().label+" → "+stops.last().label
    fun summary():String {
        val minutes=seconds?.let { ceil(it/60).toInt() }
        return "%.1f km".format(Locale.forLanguageTag("pt-BR"),meters/1000)+
            (if(minutes==null) "" else " • ${minutes/60}h ${minutes%60}min")+
            " • ${stops.size-2} parada(s)"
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
        fun parseOsrm(raw:String,stops:List<TripStop>):List<NativeRoute> {
            val data=JSONObject(raw)
            if(data.optString("code")!="Ok")return emptyList()
            val options=data.getJSONArray("routes")
            return (0 until min(3,options.length())).mapNotNull { i ->
                runCatching {
                    val row=options.getJSONObject(i)
                    require(row.getJSONArray("legs").length()==stops.size-1)
                    val line=row.getJSONObject("geometry")
                    require(line.getString("type")=="LineString")
                    NativeRoute(stops,geometry(line.getJSONArray("coordinates")),row.getDouble("distance"),
                        row.getDouble("duration"),"OSRM • automóvel")
                }.getOrNull()
            }
        }
        fun routeUrl(stops:List<TripStop>):String {
            require(stops.size in 2..12 && stops.zipWithNext().none { (a,b)->a.point==b.point })
            val coords=stops.joinToString(";") { "%.6f,%.6f".format(Locale.US,it.point.lon,it.point.lat) }
            return "https://router.project-osrm.org/route/v1/driving/$coords"+
                "?overview=full&geometries=geojson&alternatives=2&continue_straight=false"
        }
        fun request(stops:List<TripStop>):List<NativeRoute> {
            val request=URL(routeUrl(stops)).openConnection() as HttpURLConnection
            return try {
                request.connectTimeout=10000
                request.readTimeout=20000
                request.instanceFollowRedirects=false
                request.setRequestProperty("User-Agent","GPS-Caminhoneiro-Seguro/Android (github.com/wian27/gps-caminhoneiro-seguro)")
                if(request.responseCode==400) return emptyList()
                check(request.responseCode==200)
                val raw=request.inputStream.bufferedReader().use { reader ->
                    val buf=CharArray(8192)
                    val text=StringBuilder()
                    while(true) {
                        val n=reader.read(buf)
                        if(n<0)break
                        require(text.length+n<=6_000_000)
                        text.append(buf,0,n)
                    }
                    text.toString()
                }
                parseOsrm(raw,stops)
            } finally { request.disconnect() }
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
