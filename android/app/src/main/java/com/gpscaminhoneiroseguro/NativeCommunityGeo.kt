package com.gpscaminhoneiroseguro

import kotlin.math.*

/** Standard geohash, compatible with web community. Prefix grid covers a bounded radius. */
object NativeCommunityGeo {
    private const val alphabet = "0123456789bcdefghjkmnpqrstuvwxyz"
    fun hash(lat:Double, lon:Double, length:Int=10):String {
        require(lat in -90.0..90.0 && lon in -180.0..180.0 && length in 1..12)
        var a=-90.0; var b=90.0; var c=-180.0; var d=180.0
        var even=true; var bits=0; var value=0
        val out=StringBuilder()
        while(out.length<length) {
            value=value shl 1
            if(even) { val mid=(c+d)/2; if(lon>=mid){value=value or 1;c=mid}else d=mid }
            else {val mid=(a+b)/2;if(lat>=mid){value=value or 1;a=mid}else b=mid}
            even=!even;bits++
            if(bits==5){out.append(alphabet[value]);bits=0;value=0}
        }
        return out.toString()
    }
    fun prefixes(lat:Double,lon:Double,km:Int):Set<String> {
        require(lat in -35.0..6.0 && lon in -75.0..-28.0 && km in 5..50)
        val dy=km/110.0;val dx=km/(110.0*cos(Math.toRadians(abs(lat)+dy)))
        val h=180.0/1024; val w=360.0/1024
        val ys=floor((lat-dy+90)/h).toInt()..floor((lat+dy+90)/h).toInt()
        val xs=floor((lon-dx+180)/w).toInt()..floor((lon+dx+180)/w).toInt()
        return ys.flatMap { y -> xs.map { x -> hash(-90+(y+0.5)*h,-180+(x+0.5)*w,4) } }.toSet()
    }
    fun distanceKm(a:Double,b:Double,c:Double,d:Double):Double {
        val x=sin(Math.toRadians(c-a)/2).pow(2)+cos(Math.toRadians(a))*cos(Math.toRadians(c))*sin(Math.toRadians(d-b)/2).pow(2)
        return 12742*asin(sqrt(x.coerceIn(0.0,1.0)))
    }
}
