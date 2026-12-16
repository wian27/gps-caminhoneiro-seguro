package com.gpscaminhoneiroseguro

import org.json.JSONArray
import org.json.JSONObject
import java.time.*
import kotlin.math.*

/** Mirrors restricoes-sp.js. Geometries and passage times are approximate. */
internal class NativeSaoPaulo(json:JSONObject) {
    private data class Edge(val a:RoadPoint,val b:RoadPoint) {
        val dx=(b.lon-a.lon)*102100
        val dy=(b.lat-a.lat)*111320
        val length=hypot(dx,dy)
        fun near(p:RoadPoint):Boolean {
            if(p.lon<min(a.lon,b.lon)-0.0005 || p.lon>max(a.lon,b.lon)+0.0005 ||
                p.lat<min(a.lat,b.lat)-0.0005 || p.lat>max(a.lat,b.lat)+0.0005)return false
            val x=(p.lon-a.lon)*102100
            val y=(p.lat-a.lat)*111320
            val t=if(length==0.0)0.0 else ((x*dx+y*dy)/(length*length)).coerceIn(0.0,1.0)
            return hypot(x-dx*t,y-dy*t)<=35
        }
    }
    private fun edges(lines:JSONArray)=buildList {
        for(i in 0 until lines.length()) {
            val line=lines.getJSONArray(i)
            for(j in 1 until line.length())add(Edge(RoadPoint.from(line.getJSONArray(j-1)),RoadPoint.from(line.getJSONArray(j))))
        }
    }
    private val perimeter=edges(json.getJSONObject("zone").getJSONArray("coordinates"))
    private val roads=json.getJSONArray("roads").let { rows ->
        List(rows.length()) { i -> rows.getJSONObject(i).let { it.getString("name") to edges(it.getJSONArray("lines")) } }
    }
    fun inside(p:RoadPoint):Boolean {
        var inside=false
        for(edge in perimeter) {
            val a=edge.a;val b=edge.b
            if(edge.near(p))return false
            if((a.lat>p.lat)!=(b.lat>p.lat) && p.lon<(b.lon-a.lon)*(p.lat-a.lat)/(b.lat-a.lat)+a.lon)inside=!inside
        }
        return inside
    }
    fun warnings(route:NativeRoute,start:Long):List<String> {
        val seconds=route.seconds?:return emptyList()
        val points=route.path
        val lengths=DoubleArray(points.lastIndex) { i-> NativeCommunityGeo.distanceKm(points[i].lat,points[i].lon,points[i+1].lat,points[i+1].lon)*1000 }
        val total=lengths.sum()
        if(total<=0)return emptyList()
        var along=0.0
        val distances=mutableMapOf<String,Double>()
        val hits=linkedSetOf<String>()
        val minutes=mutableMapOf<Long,Boolean>()
        for(i in lengths.indices) {
            val e=Edge(points[i],points[i+1])
            val len=lengths[i]
            val base=along
            along+=len
            if(e.length==0.0 || max(e.a.lon,e.b.lon)<-47.0 || min(e.a.lon,e.b.lon)>-46.3 ||
                max(e.a.lat,e.b.lat)<-24.0 || min(e.a.lat,e.b.lat)>-23.2)continue
            val steps=ceil(len/20).toInt().coerceAtLeast(1)
            for(j in 0 until steps) {
                val t=(j+0.5)/steps
                val at=start+(seconds*1000*(base+t*len)/total).toLong()
                if(!minutes.getOrPut(at/60000) { active(at) })continue
                val point=RoadPoint(e.a.lat+t*(e.b.lat-e.a.lat),e.a.lon+t*(e.b.lon-e.a.lon))
                if("ZMRC de São Paulo" !in hits && inside(point))hits.add("ZMRC de São Paulo")
                for((name,edges) in roads) {
                    if(name in hits)continue
                    if(edges.any { it.length>0 && it.near(point) && abs(e.dx*it.dx+e.dy*it.dy)>=0.82*e.length*it.length }) {
                        val d=(distances[name]?:0.0)+len/steps
                        distances[name]=d
                        if(d>=30)hits.add(name)
                    }
                }
            }
        }
        return hits.toList()
    }
    companion object {
        private val zone=ZoneId.of("America/Sao_Paulo")
        private val holidays=setOf(101,125,421,501,709,907,1012,1102,1115,1120,1225)
        private fun easter(year:Int):LocalDate {
            val a=year%19;val b=year/100;val c=year%100
            val f=(b+8)/25;val g=(b-f+1)/3
            val h=(19*a+b-b/4-g+15)%30
            val l=(32+2*(b%4)+2*(c/4)-h-c%4)%7
            val n=h+l-7*((a+11*h+22*l)/451)+114
            return LocalDate.of(year,n/31,n%31+1)
        }
        fun active(at:Long):Boolean {
            val time=Instant.ofEpochMilli(at).atZone(zone)
            val day=time.toLocalDate()
            if(day.monthValue*100+day.dayOfMonth in holidays)return false
            val sunday=easter(day.year)
            if(day==sunday.minusDays(2) || day==sunday.plusDays(60))return false
            return when(time.dayOfWeek) {
                DayOfWeek.SUNDAY -> false
                DayOfWeek.SATURDAY -> time.hour in 10..13
                else -> time.hour in 5..20
            }
        }
    }
}
