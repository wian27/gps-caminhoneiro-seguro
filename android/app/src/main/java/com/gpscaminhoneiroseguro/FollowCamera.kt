package com.gpscaminhoneiroseguro

import android.animation.ValueAnimator
import android.view.Gravity
import android.view.View
import android.view.animation.LinearInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.geometry.LatLng

/** Interpolate only between measured fixes. The display never feeds GPS, speed or alerts. */
internal data class FollowSample(val point:RoadPoint,val bearing:Double,val cursor:RouteCursor?) {
    fun between(end:FollowSample,fraction:Double,route:NativeRoute?):FollowSample {
        val t=fraction.coerceIn(0.0,1.0)
        if(t==0.0)return this
        if(t==1.0)return end
        val delta=(end.bearing-bearing+540.0)%360.0-180.0
        val along=if(cursor!=null && end.cursor!=null && route?.guidance!=null &&
            end.cursor.meters-cursor.meters in 0.0..120.0)
            RouteCursor.at(route,cursor.meters+(end.cursor.meters-cursor.meters)*t) else null
        val pos=along?.point?:RoadPoint(point.lat+(end.point.lat-point.lat)*t,point.lon+(end.point.lon-point.lon)*t)
        return FollowSample(pos,(bearing+t*delta+360.0)%360.0,along)
    }
}

/** Screen-space marker. Camera padding and marker share the same anchor, including PiP. */
internal class FollowCamera(frame:FrameLayout,private val trip:NativeRouteMap,private val move:(CameraPosition)->Unit) {
    private val size=(48*frame.resources.displayMetrics.density).toInt()
    private val arrow=TruckIcons.position(size,true)
    private val dot=TruckIcons.position(size,false)
    private val marker=ImageView(frame.context).apply {
        visibility=View.GONE
        importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
        frame.addView(this,FrameLayout.LayoutParams(size,size,Gravity.CENTER))
    }
    private var animator:ValueAnimator?=null
    private var displayed:FollowSample?=null
    private var stamp=-1L
    private var path:NativeRoute?=null
    private var height=0
    private var tilted=false
    private var pip=false
    val active get()=marker.visibility==View.VISIBLE
    fun stop() {
        animator?.cancel()
        animator=null
        stamp=-1L
        displayed=null
        path=null
        marker.visibility=View.GONE
    }
    fun update(camera:CameraPosition,point:RoadPoint,course:Float?,time:Long,matched:Boolean,
               mapHeight:Int,perspective:Boolean,small:Boolean,reset:Boolean) {
        val route=TruckNavigation.route
        val before=displayed
        val snap=reset || before==null || path!==route || height!=mapHeight ||
            tilted!=perspective || pip!=small || time-stamp !in 0L..2200L || before.point.metersTo(point)>110
        if(!snap && stamp==time)return
        animator?.cancel()
        path=route
        height=mapHeight
        tilted=perspective
        pip=small
        val interval=(time-stamp).coerceIn(250L,1000L)
        stamp=time
        val top=if(small)0.0 else 0.21*height
        marker.translationY=(top/2).toFloat()
        marker.scaleX=if(small)0.65f else 1f
        marker.scaleY=marker.scaleX
        marker.setImageBitmap(if(course==null)dot else arrow)
        marker.visibility=View.VISIBLE
        val zoom=when { small->15.8;reset->16.8;else->camera.zoom }
        val end=FollowSample(point,course?.toDouble()?:before?.bearing?:camera.bearing,
            if(matched)TruckNavigation.cursor else null)
        var lastPaint=-1L
        fun paint(sample:FollowSample,finish:Boolean) {
            displayed=sample
            marker.rotation=if(tilted)0f else sample.bearing.toFloat()
            move(CameraPosition.Builder(camera)
                .target(LatLng(sample.point.lat,sample.point.lon)).padding(0.0,top,0.0,0.0)
                .zoom(zoom).tilt(if(tilted)45.0 else 0.0).bearing(if(tilted)sample.bearing else 0.0).build())
            val now=android.os.SystemClock.uptimeMillis()
            if(route!=null && (finish || now-lastPaint>=80)) {
                trip.paintProgress(route,sample.cursor?:TruckNavigation.cursor)
                lastPaint=now
            }
        }
        if(snap || before==end)paint(end,true)
        else animator=ValueAnimator.ofFloat(0f,1f).apply {
            duration=interval
            interpolator=LinearInterpolator()
            addUpdateListener {
                val t=it.animatedFraction.toDouble()
                paint(before.between(end,t,route),t>=1)
            }
            start()
        }
    }
}
