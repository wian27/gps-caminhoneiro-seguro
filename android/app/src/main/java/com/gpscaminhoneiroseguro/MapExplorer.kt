package com.gpscaminhoneiroseguro

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.*
import kotlin.math.roundToInt

/** Non-clickable overlay. Only the controls consume touches, leaving map gestures available. */
internal class MapExplorer(context:Context, private val action:(Action,View)->Unit):FrameLayout(context) {
    enum class Action { SEARCH, VOICE, SETTINGS, MENU, IN, OUT, TILT, LAYERS, REPORT, SHARE, LOCATE,
        COMMUNITY, EXPLORE, SAVED, FUEL, POLICE, TRUCK }
    private val green=Color.rgb(16,78,57)
    private val ink=Color.rgb(26,65,54)
    private val grey=Color.rgb(89,104,99)
    private val blue=Color.rgb(25,103,210)
    private val white=Color.WHITE
    private fun dp(v:Int)=(v*resources.displayMetrics.density).roundToInt()
    private fun shape(color:Int,r:Int)=GradientDrawable().apply {
        setColor(color)
        cornerRadius=dp(r).toFloat()
    }
    private fun View.surface(color:Int,radius:Int,shadow:Int=4) {
        background=shape(color,radius)
        elevation=dp(shadow).toFloat()
    }
    private fun View.link(task:Action,label:String) {
        contentDescription=label
        isFocusable=true
        foreground=RippleDrawable(ColorStateList.valueOf(0x240c6348),null,shape(white,16))
        setOnClickListener { action(task,it) }
    }
    private fun icon(id:Int,task:Action,label:String,tint:Int=ink,size:Int=48,pad:Int=12)=ImageButton(context).apply {
        setImageResource(id)
        setColorFilter(tint)
        scaleType=ImageView.ScaleType.FIT_CENTER
        setPadding(dp(pad),dp(pad),dp(pad),dp(pad))
        layoutParams=LinearLayout.LayoutParams(dp(size),dp(size))
        surface(white,size/2)
        link(task,label)
    }
    private fun row()=LinearLayout(context).apply { gravity=Gravity.CENTER_VERTICAL }
    private fun label(value:String,color:Int,min:Int,max:Int)=TextView(context).apply {
        text=value
        setTextColor(color)
        maxLines=1
        textSize=max.toFloat()
        ellipsize=TextUtils.TruncateAt.END
        includeFontPadding=false
        gravity=Gravity.CENTER
        setAutoSizeTextTypeUniformWithConfiguration(min,max,1,TypedValue.COMPLEX_UNIT_SP)
    }
    private val header=row().apply {
        val search=row().apply {
            surface(white,21)
            addView(label("Pesquisar destino",grey,12,16).apply {
                setPadding(dp(15),0,0,0)
                gravity=Gravity.START or Gravity.CENTER_VERTICAL
                link(Action.SEARCH,"Pesquisar destino e planejar viagem")
            },LinearLayout.LayoutParams(0,-1,1f))
            addView(icon(R.drawable.map_mic,Action.VOICE,"Assistente de pontos").apply {
                background=null
                elevation=0f
            })
        }
        addView(search,LinearLayout.LayoutParams(0,dp(48),1f))
        addView(icon(R.drawable.map_settings,Action.SETTINGS,"Configurações").apply {
            (layoutParams as LinearLayout.LayoutParams).marginStart=dp(5)
        })
        addView(icon(R.drawable.map_menu,Action.MENU,"Abrir menu do GPS").apply {
            (layoutParams as LinearLayout.LayoutParams).marginStart=dp(4)
        })
        clipChildren=false
    }
    private val zoom=row().apply {
        surface(white,9)
        for((id,task,name) in listOf(Triple(R.drawable.map_add,Action.IN,"Aproximar"),
            Triple(R.drawable.map_remove,Action.OUT,"Afastar"))) {
            addView(icon(id,task,name,Color.rgb(32,40,37)).apply { background=null;elevation=0f })
        }
        dividerDrawable=GradientDrawable().apply { setColor(0xffe2e7e5.toInt());setSize(dp(1),dp(1)) }
        showDividers=LinearLayout.SHOW_DIVIDER_MIDDLE
    }
    private val orientationButton=icon(R.drawable.map_explore,Action.TILT,"Alternar entre 2D e 3D",ink)
        .apply { scaleType=ImageView.ScaleType.MATRIX }
    private val layers=icon(R.drawable.map_layers,Action.LAYERS,"Camadas e filtros",grey,48,10)
    private val report=icon(R.drawable.map_add_alert,Action.REPORT,"Adicionar alerta na rodovia",white,56,14)
    private val share=icon(R.drawable.map_share,Action.SHARE,"Compartilhar rota")
    private val locate=icon(R.drawable.map_my_location,Action.LOCATE,"Minha localização",blue)
    val community=row().apply {
        surface(green,25)
        link(Action.COMMUNITY,"Comunidade da estrada")
        gravity=Gravity.CENTER
        addView(ImageView(context).apply { setImageResource(R.drawable.map_chat) },dp(16),dp(16))
        addView(label("Comunidade",white,10,13).apply {
            typeface=Typeface.DEFAULT_BOLD
        },dp(82),dp(32))
    }
    private val status=label("",ink,11,13).apply {
        surface(white,16,2)
        typeface=Typeface.DEFAULT_BOLD
        visibility=GONE
    }
    fun updateStatus(gps:String,summary:String,tilted:Boolean,bearing:Float) {
        locate.contentDescription="Minha localização. $gps"
        status.visibility=if(summary.isEmpty())GONE else VISIBLE
        if(status.text.toString()!=summary)status.text=summary
        orientationButton.contentDescription=if(tilted)"Voltar a 2D, norte para cima" else "Inclinar mapa em 3D"
        orientationButton.imageMatrix=Matrix().apply {
            val image=orientationButton.drawable
            setRotate(-bearing,image.intrinsicWidth/2f,image.intrinsicHeight/2f)
        }
        orientationButton.setColorFilter(if(tilted)blue else ink)
    }
    val tabs=row().apply {
        val compact=resources.configuration.screenHeightDp<500
        setBackgroundColor(white)
        elevation=dp(6).toFloat()
        setPadding(dp(6),dp(if(compact)2 else 7),dp(6),dp(if(compact)2 else 7))
        val items=listOf(Triple("Explorar",R.drawable.map_explore,Action.EXPLORE),
            Triple("Salvos",R.drawable.map_bookmark,Action.SAVED),
            Triple("Postos",R.drawable.map_local_gas_station,Action.FUEL),
            Triple("Polícia",R.drawable.map_local_police,Action.POLICE),
            Triple("Caminhão",R.drawable.map_local_shipping,Action.TRUCK))
        for((title,id,task) in items) {
            val color=when(task){Action.EXPLORE->green;Action.POLICE->blue;else->grey}
            val item=LinearLayout(context).apply {
                orientation=LinearLayout.VERTICAL
                gravity=Gravity.CENTER
                if(task==Action.EXPLORE) {
                    surface(0xffe8f4ee.toInt(),16,0)
                    isSelected=true
                }
                link(task,title)
                addView(ImageView(context).apply {setImageResource(id);setColorFilter(color)},dp(23),dp(23))
                addView(label(title,color,9,11).apply {
                    typeface=Typeface.create("sans-serif-medium",Typeface.NORMAL)
                    importantForAccessibility=IMPORTANT_FOR_ACCESSIBILITY_NO
                },LinearLayout.LayoutParams(-1,dp(17)).apply { topMargin=dp(2) })
            }
            addView(item,LinearLayout.LayoutParams(0,dp(if(compact)48 else 56),1f))
        }
    }
    init {
        clipChildren=false
        report.surface(Color.rgb(213,43,34),29,6)
        share.surface(white,16)
        layers.surface(white,9)
        orientationButton.surface(white,10)
        listOf(header,zoom,orientationButton,layers,report,share,locate,status).forEach {
            addView(it,LayoutParams(-2,-2))
        }
    }

    // Measure the space actually left after alerts, route previews and the system insets.
    override fun onMeasure(widthMeasureSpec:Int,heightMeasureSpec:Int) {
        val h=MeasureSpec.getSize(heightMeasureSpec)
        val w=MeasureSpec.getSize(widthMeasureSpec)
        val short=h<dp(386)
        val wide=w>=dp(500)
        fun place(v:View,x:Int,y:Int,width:Int,height:Int) {
            val p=v.layoutParams as LayoutParams
            p.width=width;p.height=height;p.leftMargin=x;p.topMargin=y
            p.gravity=Gravity.LEFT or Gravity.TOP
        }
        val gap=dp(10)
        val unit=dp(48)
        val top=dp(if(short)4 else 10)
        val railY=(h*0.21f).toInt().coerceAtLeast(dp(96))
        val headerWidth=(w-2*gap).coerceAtMost(dp(620))
        place(header,(w-headerWidth)/2,top,headerWidth,unit)
        place(status,(w-dp(174))/2,top+dp(54),dp(174),dp(28))
        zoom.orientation=if(short)LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        if(short) {
            val y=dp(60)
            place(zoom,gap,y,dp(97),unit)
            place(orientationButton,dp(115),y,unit,unit)
            place(layers,dp(171),y,unit,unit)
            place(status,dp(227),y,(w-dp(236)).coerceIn(0,dp(164)),dp(34))
        } else {
            place(zoom,gap,railY,unit,dp(97))
            place(orientationButton,gap,railY+dp(107),unit,unit)
            place(layers,w-gap-unit,railY,unit,unit)
        }
        val right=w-dp(16)
        val bottom=h-dp(if(short)34 else if(h<dp(500))48 else 94)
        if(short && (wide || h<dp(306))) {
            place(locate,right-unit,bottom-unit,unit,unit)
            place(share,right-dp(106),bottom-unit,unit,unit)
            place(report,right-dp(170),bottom-dp(52),dp(56),dp(56))
        } else {
            place(locate,right-unit,bottom-unit,unit,unit)
            place(share,right-unit,bottom-dp(108),unit,unit)
            place(report,right-dp(52),bottom-dp(176),dp(56),dp(56))
        }
        super.onMeasure(widthMeasureSpec,heightMeasureSpec)
    }
}
