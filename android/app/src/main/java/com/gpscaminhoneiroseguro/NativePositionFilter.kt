package com.gpscaminhoneiroseguro

import kotlin.math.*

/** Experimental two-axis Kalman filter in local metres. Never used for safety alerts. */
class NativePositionFilter {
    data class Estimate(val lat: Double,val lon: Double,val uncertainty: Double)
    private var originLat = 0.0
    private var originLon = 0.0
    private var x = 0.0
    private var y = 0.0
    private var variance = 0.0
    private var last = -1L
    fun reset() { last = -1L }
    fun update(lat: Double, lon: Double, accuracy: Double, timeMs: Long, speed: Double?, bearing: Double?): Estimate? {
        if (lat !in -85.0..85.0 || lon !in -180.0..180.0 || accuracy !in 0.1..50.0 || timeMs<0) return null
        if (last>=0 && timeMs<=last) return null
        val r = max(accuracy*accuracy,4.0)
        if(last<0 || timeMs-last>10000 || abs(lat-originLat)>0.2 || abs(lon-originLon)>0.2) {
            originLat=lat; originLon=lon; x=0.0; y=0.0; variance=r; last=timeMs
            return Estimate(lat,lon,sqrt(r))
        }
        val dt=(timeMs-last)/1000.0
        val scale=111320*cos(originLat*PI/180)
        val zx=(lon-originLon)*scale; val zy=(lat-originLat)*111320
        if(speed!=null && bearing!=null && speed in 0.0..50.0 && bearing in 0.0..360.0) {
            x+=speed*dt*sin(bearing*PI/180); y+=speed*dt*cos(bearing*PI/180)
        }
        variance += 16.0*dt*dt
        val gain=variance/(variance+r)
        x+=gain*(zx-x); y+=gain*(zy-y); variance*=1-gain
        last=timeMs
        return Estimate(originLat+y/111320,originLon+x/scale,sqrt(variance))
    }
}
