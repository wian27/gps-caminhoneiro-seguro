package com.gpscaminhoneiroseguro

import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.InputFilter
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.widget.*
import androidx.core.view.doOnNextLayout
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

internal data class ChatMessage(val id:String,val author:String,val who:String,val road:String,
    val text:String,val audio:Boolean,val created:Long,val expires:Long,val pending:Boolean=false) {
    companion object {
        fun recent(items:List<ChatMessage>,now:Long)=items.filter { it.expires>now }
            .distinctBy { it.id }.sortedWith(compareBy({it.created},{it.id})).takeLast(100)
    }
}

/** Keep controls out of the scrollable conversation and leave space for the IME. */
internal class ChatPanel(private val screen:GpsActivity) {
    private val colors=screen.palette
    private fun dp(n:Int)=(n*screen.resources.displayMetrics.density).roundToInt()
    private fun box(vertical:Boolean=false)=LinearLayout(screen).apply {
        orientation=if(vertical)LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
    }
    private fun label(value:String,size:Int,color:Int,bold:Boolean=false)=TextView(screen).apply {
        text=value;textSize=size.toFloat();setTextColor(color)
        if(bold)setTypeface(typeface,Typeface.BOLD)
    }
    private fun round(color:Int,radius:Int)=GradientDrawable().apply {
        setColor(color);cornerRadius=dp(radius).toFloat()
    }
    private fun icon(title:String,path:String,color:Int=colors.accent)=ImageButton(screen).apply {
        contentDescription=title;tooltipText=title
        setImageDrawable(TruckIcons.Icon(path,color))
        setPadding(dp(12),dp(12),dp(12),dp(12))
        scaleType=ImageView.ScaleType.FIT_CENTER
        background=null
        layoutParams=LinearLayout.LayoutParams(dp(48),dp(48))
    }
    private fun weight()=LinearLayout.LayoutParams(0,-2,1f)
    val root=box(true)
    val status=label("",13,colors.muted)
    val scope=label("Até 15 km",13,colors.accent)
    val filters=icon("Filtrar por rodovia e distância","M3 7H7 M12 7H21 M3 17H12 M17 17H21 M8 4H11V10H8Z M13 14H16V20H13Z")
    val refresh=icon("Atualizar mensagens próximas","M20 5V11H14 M20 11A8 8 0 1 0 19 16")
    private val feed=box(true)
    private val scroll=ScrollView(screen)
    val message=EditText(screen).apply {
        hint="Mensagem"
        filters=arrayOf(InputFilter.LengthFilter(280))
        setTextColor(colors.ink);setHintTextColor(colors.muted)
        textSize=16f;maxLines=3
        setPadding(dp(16),dp(10),dp(12),dp(10))
        minHeight=dp(48);background=round(colors.canvas,22)
    }
    val send=icon("Enviar mensagem","M3 3L22 12L3 21L6 12Z M6 12H15",Color.WHITE)
    val mic=icon("Gravar áudio","",colors.accent)
    val recording=label("",15,colors.danger,true)
    val preview=label("▶  Ouvir gravação",15,colors.accent,true)
    val discard=label("Descartar",15,colors.danger,true)
    private val draft=box()
    private var displayed=listOf<ChatMessage>()
    private var atBottom=true
    private var followOnLayout=false
    private var busy=false
    private var capturing=false

    init {
        root.setBackgroundColor(colors.canvas)
        val header=box().apply {
            gravity=Gravity.CENTER_VERTICAL
            setPadding(dp(4),dp(6),dp(6),dp(6))
            setBackgroundColor(colors.surface)
            addView(icon("Voltar","M20 12H4 M11 5L4 12L11 19").apply { setOnClickListener { screen.finish() } })
            addView(box(true).apply {
                addView(label("Comunidade",20,colors.ink,true))
                scope.setSingleLine();scope.ellipsize=TextUtils.TruncateAt.END
                addView(scope)
            },weight())
            addView(filters);addView(refresh)
        }
        root.addView(header,-1,-2)
        status.gravity=Gravity.CENTER
        status.setPadding(dp(10),dp(4),dp(10),dp(4))
        status.setBackgroundColor(colors.selected)
        status.accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
        root.addView(status,-1,-2)
        feed.setPadding(dp(14),dp(6),dp(14),dp(8))
        scroll.addView(feed,-1,-2)
        scroll.setOnScrollChangeListener { _,_,y,_,_-> atBottom=feed.height-y-scroll.height<dp(72) }
        scroll.addOnLayoutChangeListener { _,_,top,_,bottom,_,oldTop,_,oldBottom->
            if(atBottom && bottom-top!=oldBottom-oldTop)scroll.post { scroll.scrollTo(0,feed.height) }
        }
        root.addView(scroll,LinearLayout.LayoutParams(-1,0,1f))
        root.addView(label("Use parado  •  Posição aproximada  •  Expira em 24 h",12,colors.muted).apply {
            gravity=Gravity.CENTER;setPadding(dp(4),dp(6),dp(4),dp(6))
        },-1,-2)
        draft.gravity=Gravity.CENTER_VERTICAL
        draft.setBackgroundColor(colors.surface)
        draft.setPadding(dp(16),0,dp(16),0)
        draft.addView(recording,weight())
        draft.addView(preview,weight())
        draft.addView(discard)
        for(item in listOf(recording,preview,discard)) {
            item.gravity=Gravity.CENTER_VERTICAL;item.minHeight=dp(48)
        }
        root.addView(draft,-1,-2)
        root.addView(box().apply {
            gravity=Gravity.CENTER_VERTICAL
            setPadding(dp(6),dp(8),dp(10),dp(8))
            setBackgroundColor(colors.surface)
            addView(mic)
            addView(message,weight().apply { marginEnd=dp(8) })
            send.background=round(ActionTone.SAVE.color,24)
            addView(send)
        },-1,-2)
        audioState(false,false)
    }
    fun sending(value:Boolean) {
        busy=value
        for(item in listOf(message,preview,discard,mic,filters))item.isEnabled=!busy
        send.isEnabled=!busy && !capturing
        send.alpha=if(send.isEnabled)1f else .45f
    }
    fun audioState(active:Boolean,ready:Boolean) {
        capturing=active
        draft.visibility=if(active || ready)View.VISIBLE else View.GONE
        recording.visibility=if(active)View.VISIBLE else View.GONE
        preview.visibility=if(ready)View.VISIBLE else View.GONE
        mic.visibility=if(ready)View.GONE else View.VISIBLE
        mic.contentDescription=if(active)"Parar gravação" else "Gravar áudio de até 20 segundos"
        mic.tooltipText=mic.contentDescription
        if(active)mic.setImageDrawable(TruckIcons.Icon("M5 5H19V19H5Z",colors.danger))
        else mic.setImageDrawable(screen.getDrawable(R.drawable.map_mic)?.mutate()?.apply { setTint(colors.accent) })
        sending(busy)
    }

    fun clear() {
        displayed=emptyList()
        feed.removeAllViews()
        atBottom=true
        followOnLayout=false
    }
    fun show(items:List<ChatMessage>,uid:String,listen:(String)->Unit,report:(ChatMessage)->Unit) {
        if(items==displayed)return
        val jump=atBottom || displayed.isEmpty() || items.lastOrNull()?.let {
            it.author==uid && it.id!=displayed.lastOrNull()?.id
        }==true
        displayed=items
        feed.removeAllViews()
        val clock=SimpleDateFormat("HH:mm",Locale.forLanguageTag("pt-BR"))
        val day=SimpleDateFormat("dd/MM/yyyy",Locale.ROOT)
        val today=day.format(Date())
        for(item in items) {
            val own=item.author==uid
            val bubble=box(true).apply {
                setPadding(dp(13),dp(9),dp(13),dp(8))
                background=round(if(own)colors.selected else colors.surface,16).apply {
                    val r=dp(16).toFloat()
                    val tail=dp(3).toFloat()
                    cornerRadii=if(own)floatArrayOf(r,r,r,r,tail,tail,r,r) else floatArrayOf(r,r,r,r,r,r,tail,tail)
                }
                val who=if(own)"Você" else item.who.ifBlank { "Motorista" }
                addView(label(listOf(who,item.road).filter { it.isNotBlank() }.joinToString("  •  "),13,if(own)colors.accent else colors.blue,true))
                if(item.text.isNotBlank())addView(label(item.text,16,colors.ink).apply { setPadding(0,dp(3),0,0) })
                if(item.audio)addView(label("▶   Ouvir áudio",15,colors.accent,true).apply {
                    minHeight=dp(48);gravity=Gravity.CENTER_VERTICAL
                    setOnClickListener { listen(item.id) }
                })
                // A wrap-content column must measure its text before it measures the timestamp.
                for(i in 0 until childCount)getChildAt(i).layoutParams.width=LinearLayout.LayoutParams.WRAP_CONTENT
                val time=Date(item.created)
                val stamp=if(item.pending)"Enviando…" else (if(day.format(time)==today)"" else "Ontem  ")+clock.format(time)
                addView(label(stamp,12,colors.muted),LinearLayout.LayoutParams(-2,-2).apply { gravity=Gravity.END })
                if(!own)setOnLongClickListener { report(item);true }
            }
            feed.addView(bubble,LinearLayout.LayoutParams(-2,-2).apply {
                gravity=if(own)Gravity.END else Gravity.START
                if(own)marginStart=dp(46) else marginEnd=dp(46)
                topMargin=dp(8)
            })
        }
        if(jump && !followOnLayout) {
            followOnLayout=true
            feed.doOnNextLayout {
                if(followOnLayout)scroll.scrollTo(0,feed.height)
                followOnLayout=false
            }
        }
    }
}
