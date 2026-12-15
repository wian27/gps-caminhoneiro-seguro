package com.gpscaminhoneiroseguro

import kotlin.math.*

/** Experimental route-corridor matching. Requires trusted road geometries and heading. */
object NativeRouteMatcher {
    data class Point(val lat: Double, val lon: Double) {
        fun valid() = lat in -90.0..90.0 && lon in -180.0..180.0
    }
    data class Segment(val id: String, val a: Point, val b: Point, val oneWay: Boolean = false)
    data class Match(val id: String, val distanceMeters: Double, val headingError: Double)
    private fun angle(a: Double,b: Double) = abs(((a-b+540)%360)-180)
    fun match(position: Point, heading: Double, accuracy: Double, segments: List<Segment>): Match? {
        if (!position.valid() || heading !in 0.0..360.0 || accuracy !in 0.0..25.0) return null
        val scale = 111320.0*cos(position.lat*PI/180)
        if (scale < 1000) return null
        val scored = segments.mapNotNull { s ->
            if (!s.a.valid() || !s.b.valid() || s.id.isBlank()) return@mapNotNull null
            if (abs(s.a.lon-s.b.lon)>180) return@mapNotNull null
            val ax=(s.a.lon-position.lon)*scale; val ay=(s.a.lat-position.lat)*111320
            val bx=(s.b.lon-position.lon)*scale; val by=(s.b.lat-position.lat)*111320
            val dx=bx-ax; val dy=by-ay; val denom=dx*dx+dy*dy
            if (denom<1) return@mapNotNull null
            val t=(-(ax*dx+ay*dy)/denom).coerceIn(0.0,1.0)
            val d=hypot(ax+t*dx,ay+t*dy)
            val bearing=(atan2(dx,dy)*180/PI+360)%360
            val error=if(s.oneWay) angle(heading,bearing) else min(angle(heading,bearing),angle(heading,(bearing+180)%360))
            if(d>max(15.0,accuracy*1.5)||error>35) null
            else Match(s.id,d,error)
        }.groupBy { it.id }.values.map { group -> group.minBy { it.distanceMeters+it.headingError*0.4 } }
            .sortedBy { it.distanceMeters+it.headingError*0.4 }
        val first=scored.firstOrNull() ?: return null
        val second=scored.getOrNull(1)
        if(second!=null && second.distanceMeters+second.headingError*0.4-first.distanceMeters-first.headingError*0.4<max(8.0,accuracy)) return null
        return first
    }
}
