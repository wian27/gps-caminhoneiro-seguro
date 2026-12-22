package com.gpscaminhoneiroseguro

import android.app.Activity
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.*
import kotlin.math.roundToInt

/** The map remains interactive between the two rails. In landscape the rails run horizontally. */
internal class TruckDashboard(
    private val screen:Activity, private val options:()->Unit, private val close:()->Unit,
    private val menu:(View)->Unit, private val center:()->Unit, private val tilt:()->Unit,
    private val toggleSound:()->Unit
) {
    private val config=screen.resources.configuration
    val compact=config.screenHeightDp<510 && config.screenWidthDp>=480
    private val palette=screen.gpsColors
    private val foreground=palette.ink
    private val sky=palette.blue
    private val navy=palette.surface
    private val blue=Color.rgb(10,102,211)
    private val base=palette.canvas
    private fun dp(n:Int)=(n*screen.resources.displayMetrics.density).roundToInt()
    private fun box(color:Int,radius:Int=16)=GradientDrawable().apply {
        setColor(color)
        cornerRadius=dp(radius).toFloat()
    }
    private fun View.action(label:String,color:Int,radius:Int=30,run:(View)->Unit) {
        background=RippleDrawable(ColorStateList.valueOf(0x40ffffff),box(color,radius),null)
        contentDescription=label
        setOnClickListener(run)
    }
    private fun row(vertical:Boolean=false)=LinearLayout(screen).apply {
        orientation=if(vertical)LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
        gravity=Gravity.CENTER
    }
    private fun label(size:Int,color:Int=foreground,minimum:Int=12,lines:Int=1)=TextView(screen).apply {
        gravity=Gravity.CENTER
        setTextColor(color)
        typeface=Typeface.create("sans-serif-medium",Typeface.BOLD)
        includeFontPadding=false
        maxLines=lines
        ellipsize=TextUtils.TruncateAt.END
        setAutoSizeTextTypeUniformWithConfiguration(minimum,size,1,TypedValue.COMPLEX_UNIT_SP)
    }
    private fun icon(path:String,title:String,color:Int=foreground,click:(View)->Unit)=ImageButton(screen).apply {
        setPadding(dp(12),dp(12),dp(12),dp(12))
        scaleType=ImageView.ScaleType.FIT_XY
        setImageDrawable(TruckIcons.Icon(path,color))
        action(title,navy,30,click)
    }
    private val amber=palette.warning
    private val miniTurn=row().apply {
        setBackgroundColor(navy)
        setPadding(dp(4),0,dp(4),0)
        visibility=View.GONE
    }
    private val miniArrow=ImageView(screen)
    private val miniTurnDistance=label(16,minimum=9)
    private val miniAction=label(15,minimum=9,lines=2)
    private val mini=row(true).apply { setBackgroundColor(navy) }
    private val miniDistance=label(18,minimum=9)
    private val miniTime=label(18,sky,9)
    private val miniCaption=label(12,amber,9).apply { visibility=View.GONE }
    private val miniWarning=ImageView(screen).apply {
        setImageDrawable(TruckIcons.Icon("M12 3L22 21H2Z M12 10V14 M12 17V17.2",amber))
        visibility=View.GONE
    }
    private val warning=label(14,Color.rgb(58,35,2),10).apply {
        setBackgroundColor(Color.rgb(255,212,118))
        visibility=View.GONE
        setOnClickListener { options() }
    }
    private val head=row()
    private val bottom=row()
    private val metrics=row(!compact)
    private val actions=row(!compact)
    private val shortcuts=row(!compact)
    private val arrow=ImageView(screen).apply { scaleType=ImageView.ScaleType.FIT_XY }
    private val distance=label(18,Color.WHITE,minimum=11)
    private val instruction=label(23,Color.WHITE,minimum=14,lines=if(compact)2 else 3)
    private val speed=label(33,minimum=16)
    private val radar=row(true)
    private val limit=label(23,Color.rgb(15,19,30))
    private val sound=icon(TruckIcons.SOUND,"Voz das manobras"){toggleSound()}
    private val viewMode=label(16)
    private val remaining=label(24,sky,14)
    private val arrival=label(15,palette.muted,11)
    private val turn=row(true)
    private val details=row(true)
    private var symbol:TruckSymbol?=null
    private var previousSound:Boolean?=null
    private val widgets=listOf(head,bottom,metrics,actions,shortcuts)
    private var regular=emptyList<View>()
    private lateinit var root:LinearLayout
    private var originalBackground:android.graphics.drawable.Drawable?=null
    private val pad=if(compact)6 else 12

    fun attach(container:LinearLayout,mapFrame:FrameLayout,alert:View,normal:List<View>,microphone:View?=null) {
        root=container
        originalBackground=root.background
        regular=normal
        head.setPadding(dp(pad),dp(pad),dp(pad),dp(if(compact)4 else 8))
        val bar=row().apply { action("Ver opções do trajeto",blue,15){ options() } }
        turn.background=box(Color.rgb(7,78,179),14)
        turn.addView(arrow,dp(if(compact)27 else 37),dp(if(compact)27 else 37))
        turn.addView(distance,dp(64),dp(21))
        bar.addView(turn,dp(if(compact)68 else 76),-1)
        instruction.gravity=Gravity.START or Gravity.CENTER_VERTICAL
        instruction.setPadding(dp(14),dp(3),dp(10),dp(3))
        bar.addView(instruction,LinearLayout.LayoutParams(0,-1,1f))
        head.addView(bar,LinearLayout.LayoutParams(-1,dp(if(compact)56 else 80)))
        root.addView(head,root.indexOfChild(alert),LinearLayout.LayoutParams(-1,-2))
        fun rail(parent:LinearLayout,v:View,w:Int,h:Int) {
            parent.addView(v,LinearLayout.LayoutParams(dp(w),dp(h)).apply {
                if(parent.childCount>0) {
                    if(compact)marginStart=dp(6) else topMargin=dp(10)
                }
            })
        }
        val gauge=row(true).apply { background=box(navy,45) }
        gauge.addView(speed,dp(56),dp(if(compact)30 else 38))
        gauge.addView(label(12,minimum=10).apply { text=screen.getString(R.string.truck_speed_unit) },dp(48),dp(15))
        val diameter=if(compact)58 else 74
        rail(metrics,gauge,diameter,diameter)
        val sign=if(compact)41 else 54
        limit.background=box(Color.WHITE,40).apply { setStroke(dp(5),Color.rgb(231,39,41)) }
        limit.setPadding(dp(6),dp(5),dp(6),dp(5))
        radar.background=box(navy,18)
        radar.addView(limit,dp(sign),dp(sign))
        radar.addView(label(12,minimum=10).apply { text=screen.getString(R.string.truck_radar) },dp(48),dp(16))
        rail(metrics,radar,sign+4,sign+21)
        microphone?.let { rail(shortcuts,it,48,48) }
        val recenter=icon(TruckIcons.LOCATE,"Recentralizar no caminhão",Color.WHITE){center()}
        recenter.background=RippleDrawable(ColorStateList.valueOf(0x40ffffff),box(blue,30),null)
        rail(shortcuts,recenter,52,52)
        mapFrame.addView(shortcuts,FrameLayout.LayoutParams(-2,-2,Gravity.BOTTOM or Gravity.END).apply {
            marginEnd=dp(12)
            bottomMargin=dp(if(compact)34 else 42)
        })
        rail(actions,sound,48,48)
        viewMode.action("Alternar entre 2D e 3D",navy){tilt()}
        rail(actions,viewMode,48,48)
        for((rail,edge) in listOf(metrics to Gravity.START,actions to Gravity.END)) {
            mapFrame.addView(rail,FrameLayout.LayoutParams(-2,-2,Gravity.TOP or edge).apply {
                setMargins(dp(pad),dp(if(compact)5 else 20),dp(pad),0)
            })
        }
        bottom.setBackgroundColor(navy)
        bottom.setPadding(dp(pad),dp(4),dp(pad),dp(4))
        bottom.addView(icon(TruckIcons.CLOSE,"Encerrar navegação",palette.danger){close()},dp(48),dp(48))
        details.action("Ver opções de viagem",navy,10){options()}
        details.addView(remaining,-1,dp(if(compact)26 else 32))
        details.addView(arrival,-1,dp(20))
        bottom.addView(details,LinearLayout.LayoutParams(0,-1,1f))
        bottom.addView(icon(TruckIcons.MENU,"Abrir menu",click=menu),dp(48),dp(48))
        root.addView(bottom,LinearLayout.LayoutParams(-1,dp(if(compact)56 else 76)))
        val summary=row().apply {
            setPadding(dp(5),0,dp(5),0)
            addView(miniWarning,dp(16),dp(16))
            addView(miniDistance,LinearLayout.LayoutParams(0,-1,1.25f))
            addView(View(screen).apply { setBackgroundColor(palette.border) },dp(1),dp(17))
            addView(miniTime,LinearLayout.LayoutParams(0,-1,1f))
        }
        mini.addView(summary,-1,dp(32))
        mini.addView(miniCaption,-1,dp(16))
        root.addView(mini,LinearLayout.LayoutParams(-1,-2))
        miniTurn.addView(miniArrow,dp(20),dp(20))
        miniTurn.addView(miniTurnDistance,LinearLayout.LayoutParams(0,-1,1f))
        miniTurn.addView(View(screen).apply { setBackgroundColor(palette.border) },dp(1),dp(15))
        miniTurn.addView(miniAction,LinearLayout.LayoutParams(0,-1,1.85f))
        root.addView(miniTurn,root.indexOfChild(alert),LinearLayout.LayoutParams(-1,dp(28)))
        root.addView(warning,root.indexOfChild(alert),LinearLayout.LayoutParams(-1,dp(26)))
        mini.visibility=View.GONE
        widgets.forEach { it.visibility=View.GONE }
    }

    fun detach() {
        shortcuts.removeAllViews()
        (widgets+mini+miniTurn+warning).forEach { (it.parent as? android.view.ViewGroup)?.removeView(it) }
        root.background=originalBackground
    }

    fun visible(show:Boolean,small:Boolean=false) {
        if(!show)warning.visibility=View.GONE
        if(!show || !small)miniTurn.visibility=View.GONE
        warning.layoutParams=warning.layoutParams.apply { height=dp(if(small)20 else 26) }
        mini.visibility=if(show && small)View.VISIBLE else View.GONE
        widgets.forEach { it.visibility=if(show && !small)View.VISIBLE else View.GONE }
        regular.forEach { it.visibility=if(show)View.GONE else View.VISIBLE }
        root.background=if(show)android.graphics.drawable.ColorDrawable(base) else originalBackground
    }

    fun render(data:TruckPanelData?,status:String,speedKmh:Int?,radarKmh:Int?,
               muted:Boolean,perspective:Boolean,now:Long) {
        val notice=TruckNavigation.warning
        val small=mini.visibility==View.VISIBLE
        warning.visibility=if(notice==null)View.GONE else View.VISIBLE
        warning.text=if(small)notice?.substringBefore(" •") else notice
        val lang=TruckNavigation.route?.guidance?.language?:RouteLanguage.PT
        miniTurn.visibility=if(small && data!=null)View.VISIBLE else View.GONE
        val estimate=data?.let { TripEstimate(it.leftMeters,it.seconds,TripEstimate.State.LIVE) }
            ?:TruckNavigation.estimate(android.os.SystemClock.elapsedRealtime())
        if(small) {
            if(data!=null) {
                miniTurnDistance.text=data.turnDistance
                miniAction.text=data.compactTurn(lang)
                miniTurn.contentDescription="${data.turnDistance}. ${data.instruction}"
            }
            val blocked=TruckNavigation.guidanceBlocked
            val caption=estimate?.caption(lang)
            miniDistance.text=estimate?.distance?:"—"
            miniTime.text=estimate?.duration?:"—"
            miniCaption.text=caption
            miniCaption.visibility=if(caption==null)View.GONE else View.VISIBLE
            miniWarning.visibility=if(blocked)View.VISIBLE else View.GONE
            miniWarning.contentDescription=if(blocked)TruckNavigation.message else null
        }
        val direction=data?.symbol?:TruckSymbol.INFO
        if(symbol!=direction) {
            symbol=direction
            arrow.setImageDrawable(TruckIcons.turn(direction))
            miniArrow.setImageDrawable(TruckIcons.turn(direction,foreground))
        }
        distance.text=data?.turnDistance?:screen.getString(R.string.truck_gps)
        instruction.text=data?.instruction?:status
        (instruction.parent as View).contentDescription=screen.getString(R.string.truck_turn_action,distance.text,instruction.text)
        speed.text=speedKmh?.toString()?:"—"
        radar.visibility=if(radarKmh==null)View.GONE else View.VISIBLE
        limit.text=radarKmh?.toString()
        if(previousSound!=muted) {
            previousSound=muted
            sound.setImageDrawable(TruckIcons.Icon(if(muted)TruckIcons.MUTE else TruckIcons.SOUND,foreground))
            sound.contentDescription=screen.getString(if(muted)R.string.truck_unmute else R.string.truck_mute)
        }
        viewMode.text=screen.getString(if(perspective)R.string.truck_2d else R.string.truck_3d)
        remaining.text=if(estimate!=null)screen.getString(R.string.truck_left,estimate.duration,estimate.distance) else ""
        arrival.text=if(data!=null)lang.text("Chegada","Arrival","Llegada")+" "+data.arrival(now)+
            lang.text("  •  Piloto","  •  Test","  •  Prueba") else estimate?.caption(lang)?:lang.text("Navegação em teste","Navigation test","Navegación de prueba")
    }
}
