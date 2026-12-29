package com.gpscaminhoneiroseguro

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.view.Surface
import androidx.car.app.CarContext
import androidx.car.app.SurfaceCallback
import androidx.car.app.SurfaceContainer
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Experimental north-up route diagram, NOT a road basemap.
 * Render only the existing route geometry and catalog point coordinates; don't synthesize streets.
 */
internal class TruckCarSurface(private val context:CarContext):SurfaceCallback {
    private var surface:Surface?=null
    private var visible=Rect()
    private var stable=Rect()
    private var density=1f
    private val paint=Paint(Paint.ANTI_ALIAS_FLAG)
    private var route:NativeRoute?=null
    private var mode=CarTripMode.IDLE
    private var panel:TruckPanelData?=null

    override fun onSurfaceAvailable(container:SurfaceContainer) {
        val next=container.surface
        if(surface!==next)surface?.release()
        surface=next
        density=(container.dpi/160f).coerceIn(0.75f,4f)
        visible=Rect()
        stable=Rect()
        redraw()
    }
    override fun onSurfaceDestroyed(container:SurfaceContainer) {
        val gone=container.surface
        val stored=surface
        surface=null
        stored?.release()
        if(gone!==stored)gone?.release()
    }
    override fun onVisibleAreaChanged(area:Rect) { visible=Rect(area);redraw() }
    override fun onStableAreaChanged(area:Rect) { stable=Rect(area);redraw() }

    fun release() { surface?.release();surface=null }
    fun render(r:NativeRoute?,m:CarTripMode,p:TruckPanelData?) {
        route=r;mode=m;panel=p
        redraw()
    }
    private fun dp(n:Float)=n*density
    private fun redraw() {
        val target=surface?.takeIf { it.isValid }?:return
        var canvas:Canvas?=null
        try {
            val frame=target.lockCanvas(null)
            canvas=frame
            draw(frame)
        } catch(e:RuntimeException) {
            android.util.Log.w("TruckCarSurface","Superfície temporariamente indisponível",e)
        } finally {
            canvas?.let { runCatching { target.unlockCanvasAndPost(it) } }
        }
    }
    private fun fill(c:Canvas,color:Int) {
        paint.style=Paint.Style.FILL
        paint.color=color
        c.drawPaint(paint)
    }
    private fun text(c:Canvas,value:String,x:Float,y:Float,size:Float,color:Int,bold:Boolean=false) {
        paint.style=Paint.Style.FILL
        paint.color=color
        paint.textSize=dp(size)
        paint.typeface=if(bold)Typeface.DEFAULT_BOLD else Typeface.DEFAULT
        paint.textAlign=Paint.Align.LEFT
        c.drawText(value,x,y,paint)
    }
    private fun circle(c:Canvas,x:Float,y:Float,r:Float,color:Int) {
        paint.style=Paint.Style.FILL;paint.color=color
        c.drawCircle(x,y,r,paint)
    }
    private fun draw(c:Canvas) {
        val dark=context.isDarkMode
        val background=if(dark)Color.rgb(19,28,34) else Color.rgb(235,241,238)
        val fg=if(dark)Color.WHITE else Color.rgb(22,41,36)
        val muted=if(dark)Color.rgb(192,206,204) else Color.rgb(65,87,83)
        fill(c,background)
        val area=RectF(when {
            !visible.isEmpty -> visible
            !stable.isEmpty -> stable
            else -> Rect(0,0,c.width,c.height)
        })
        area.inset(dp(14f),dp(12f))
        if(area.width()<dp(120f) || area.height()<dp(94f))return
        c.save()
        c.clipRect(area)
        val r=route
        val fix=if(mode!=CarTripMode.IDLE && NavigationLocationService.nativeMonitoringActive &&
            NativeGnss.positionFresh(5000L))NativeGnss.currentFix()?.takeIf {
                it.accuracy in 0.1f..20f && it.latitude in -85.0..85.0 && it.longitude in -180.0..180.0
            } else null
        val raw=fix?.let { RoadPoint(it.latitude,it.longitude) }
        val vehicle=fix?.let { TruckNavigation.mapPoint(it) }?:raw
        val cursor=TruckNavigation.cursor.takeIf { mode==CarTripMode.LIVE }
        val anchor=vehicle?:r?.path?.firstOrNull()
        val mapArea=RectF(area.left,area.top+dp(46f),area.right,area.bottom-dp(52f))
        if(anchor!=null && r!=null && mapArea.height()>dp(40f)) {
            // Define a local metric chart with true north up. Scale adapts to next confirmed turn.
            val range=(panel?.turnMeters?.times(1.5)?:2000.0).coerceIn(850.0,8000.0)
            val scale=min(mapArea.width(),mapArea.height()).toDouble()/(range*1.8)
            val lngMeters=111320.0*cos(Math.toRadians(anchor.lat))
            fun x(p:RoadPoint)=(mapArea.centerX()+(p.lon-anchor.lon)*lngMeters*scale).toFloat()
            fun y(p:RoadPoint)=(mapArea.centerY()-(p.lat-anchor.lat)*111320*scale).toFloat()
            c.save()
            c.clipRect(mapArea)
            // Limit work on long trips; no simplification across distant branches of the road.
            val start=(cursor?.segment?.minus(120)?:0).coerceAtLeast(0)
            val maxSegments=if(cursor==null)2500 else 5000
            val end=min(r.path.lastIndex,start+maxSegments)
            val path=Path()
            for(i in start..end) {
                val p=r.path[i]
                if(i==start)path.moveTo(x(p),y(p)) else path.lineTo(x(p),y(p))
            }
            paint.style=Paint.Style.STROKE;paint.strokeWidth=dp(9f)
            paint.strokeCap=Paint.Cap.ROUND;paint.strokeJoin=Paint.Join.ROUND
            paint.color=if(dark)Color.rgb(65,76,77) else Color.WHITE
            c.drawPath(path,paint)
            paint.strokeWidth=dp(5f)
            paint.color=if(mode==CarTripMode.LIVE)Color.rgb(23,147,102) else muted
            c.drawPath(path,paint)
            // Show nearby points as coordinates, not as verified on-route events.
            if(vehicle!=null) {
                val selected=NativeRoadCatalog.carPoints().asSequence().filter {
                    abs(it.point.lat-anchor.lat)<range*1.5/111320 &&
                        abs(it.point.lon-anchor.lon)<range*1.5/max(1.0,lngMeters)
                }.map { it to anchor.metersTo(it.point) }
                    .sortedBy { it.second }.take(8).map { it.first }.toList()
                for(record in selected) {
                    val p=record.point; val px=x(p); val py=y(p)
                    if(!mapArea.contains(px,py))continue
                    val (label,color)=when(record.layer) {
                        "ws-radars" -> "R" to Color.rgb(180,59,40)
                        "ws-tolls" -> "P" to Color.rgb(51,94,160)
                        "ws-anp" -> "C" to Color.rgb(19,105,80)
                        else -> "!" to Color.rgb(157,94,23)
                    }
                    circle(c,px,py,dp(10f),background)
                    circle(c,px,py,dp(8f),color)
                    text(c,label,px-dp(4f),py+dp(4f),11f,Color.WHITE,true)
                }
                circle(c,x(vehicle),y(vehicle),dp(12f),background)
                circle(c,x(vehicle),y(vehicle),dp(8f),Color.rgb(32,112,219))
            }
            val goal=r.stops.last().point
            if(mapArea.contains(x(goal),y(goal)))circle(c,x(goal),y(goal),dp(7f),Color.rgb(19,105,80))
            c.restore()
            text(c,"N ↑",mapArea.left+dp(5f),mapArea.top+dp(16f),13f,fg,true)
            val bar=dp(44f)
            paint.style=Paint.Style.STROKE;paint.strokeWidth=dp(2f);paint.color=muted
            val base=mapArea.bottom-dp(12f)
            c.drawLine(mapArea.left+dp(5f),base,mapArea.left+dp(5f)+bar,base,paint)
            val meters=(bar/scale).roundToInt()
            text(c,TruckPanelData.distance(meters.toDouble()),mapArea.left+dp(5f),base-dp(4f),11f,muted)
        }
        text(c,"GPS Caminhoneiro Seguro",area.left,area.top+dp(17f),15f,fg,true)
        text(c,"Traçado da rota • sem mapa-base",area.left,area.top+dp(36f),12f,muted)
        val speed=fix?.takeIf { it.hasSpeed() && it.speed.isFinite() && it.speed>=0 }
            ?.let { (it.speed*3.6).roundToInt() }
        val radar=fix?.let { f ->
            NavigationLocationService.nativeRadarLimit?.takeIf { it.fixTimeNanos==f.elapsedRealtimeNanos }?.kmh
        }
        val roadStatus=when {
            mode==CarTripMode.IDLE -> "Teste com o veículo parado"
            mode==CarTripMode.ARRIVED -> "Destino alcançado"
            fix==null -> "GPS indisponível • não siga o traçado"
            else -> listOfNotNull(speed?.let { "$it km/h" },radar?.let { "Radar ref. $it km/h" },
                if(mode==CarTripMode.PAUSED)"Orientação suspensa" else null).joinToString("  •  ")
        }
        text(c,roadStatus,area.left,area.bottom-dp(33f),13f,fg,true)
        val warning=if(TruckNavigation.conflict!=null)"Restrição no trajeto • confira a sinalização"
            else if(TruckNavigation.warning!=null)"Cobertura parcial • confira a sinalização"
            else "R radar · P pedágio · C posto · ! restrição"
        text(c,warning,area.left,area.bottom-dp(10f),11f,muted)
        c.restore()
    }
}
