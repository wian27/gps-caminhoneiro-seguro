package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.Dialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.Window
import android.widget.*
import kotlin.math.ceil
import kotlin.math.roundToInt

/** A whole card is one tap target and one TalkBack choice. */
internal class RouteChoices(private val screen:Activity) {
    private val palette=screen.gpsColors
    private val ink=palette.ink
    private val green=palette.accent
    private val muted=palette.muted
    private val border=palette.border
    private var current:Dialog?=null
    private fun dp(n:Int)=(n*screen.resources.displayMetrics.density).roundToInt()
    private fun shape(color:Int,r:Int)=GradientDrawable().apply {
        setColor(color)
        cornerRadius=dp(r).toFloat()
    }
    private fun column()=LinearLayout(screen).apply { orientation=LinearLayout.VERTICAL }
    private fun label(value:String,size:Int,color:Int,bold:Boolean=false)=TextView(screen).apply {
        text=value
        textSize=size.toFloat()
        setTextColor(color)
        if(bold)setTypeface(Typeface.DEFAULT,Typeface.BOLD)
        includeFontPadding=false
    }
    private fun View.clickableSurface(base:GradientDrawable,onTap:()->Unit) {
        background=RippleDrawable(ColorStateList.valueOf(0x18105D43),base,null)
        isFocusable=true
        setOnClickListener {onTap()}
    }

    private fun card(route:NativeRoute,index:Int,selected:Boolean,shortest:Boolean,lang:RouteLanguage,choose:()->Unit):View {
        val name=lang.text("Rota","Route","Ruta")+" ${index+1}"
        val tag=lang.text("Mais curta","Shortest","Más corta")
        val distance="%.1f km".format(lang.locale,route.meters/1000)
        val minutes=route.seconds?.let { ceil(it/60).toInt() }
        val duration=when {
            minutes==null -> ""
            minutes<60 -> "$minutes min"
            minutes%60==0 -> "${minutes/60} h"
            else -> "${minutes/60} h ${minutes%60} min"
        }
        val roads=route.guidance?.roads.orEmpty().joinToString("  ·  ")
        val stats=listOf(distance,duration).filter { it.isNotBlank() }.joinToString("    •    ")
        val row=LinearLayout(screen).apply { gravity=Gravity.CENTER_VERTICAL }
        row.addView(label(name,19,if(selected)green else ink,true),LinearLayout.LayoutParams(0,-2,1f))
        if(shortest)row.addView(label(tag,12,green,true).apply {
            background=shape(palette.pick(Color.rgb(207,239,221),Color.rgb(30,81,65)),10)
            setPadding(dp(9),dp(5),dp(9),dp(5))
        })
        row.addView(RadioButton(screen).apply {
            buttonTintList=ColorStateList.valueOf(if(selected)green else muted)
            isChecked=selected
            isClickable=false
            isFocusable=false
            importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
            minHeight=0
            minWidth=0
        },LinearLayout.LayoutParams(-2,-2).apply { marginStart=dp(6) })
        return column().apply {
            clickableSurface(shape(if(selected)palette.selected else palette.surface,16).apply {
                setStroke(dp(if(selected)2 else 1),if(selected)green else border)
            },choose)
            setPadding(dp(14),dp(10),dp(12),dp(13))
            addView(row)
            addView(label(stats,16,ink,true).apply { setPadding(0,dp(5),0,0) })
            if(roads.isNotBlank())addView(label(roads,14,muted).apply { setPadding(0,dp(6),0,0) })
            route.caution?.let { addView(label("⚠ $it",14,palette.warning,true).apply { setPadding(0,dp(6),0,0) }) }
            isSelected=selected
            contentDescription=listOf(name,if(shortest)tag else "",stats,roads,route.caution.orEmpty()).filter { it.isNotEmpty() }.joinToString(", ")
        }
    }

    fun close(){ current?.dismiss();current=null }

    fun open(routes:List<NativeRoute>,selected:Int,lang:RouteLanguage,actions:Map<String,()->Unit>,
             saveLabel:String?=null,onMap:()->Unit={},onChoice:(Int)->Unit) {
        close()
        val dialog=Dialog(screen)
        current=dialog
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val comparing=actions.isEmpty()
        val route=routes[selected]
        val body=column().apply { setPadding(dp(16),dp(18),dp(16),dp(6)) }
        val title=if(comparing)lang.text("Escolha a rota","Choose a route","Elige una ruta")
            else lang.text("Opções da rota","Route options","Opciones de ruta")
        body.addView(label(title,22,ink,true))
        body.addView(label(route.title,15,muted).apply {
            setPadding(0,dp(5),0,dp(6))
            maxLines=3
            ellipsize=TextUtils.TruncateAt.END
        })
        if(routes.size>1 && comparing)body.addView(label(
            lang.text("Compare os cartões ou abra o mapa, amplie e toque na linha de outra rota.",
                "Compare the cards or open the map, zoom in and tap another route.",
                "Compara las tarjetas o abre el mapa, amplía y toca otra ruta."),14,muted).apply {
            setPadding(0,dp(5),0,dp(6))
        })
        if(routes.size>1)routes.forEachIndexed { index,item ->
            val choice=card(item,index,index==selected,index==0,lang){
                dialog.dismiss()
                onChoice(index)
            }
            body.addView(choice,LinearLayout.LayoutParams(-1,-2).apply { topMargin=dp(10) })
        }
        if(actions.isNotEmpty()) {
            val group=column().apply { background=shape(palette.canvas,14) }
            actions.entries.forEachIndexed { i,entry ->
                if(i>0)group.addView(View(screen).apply {setBackgroundColor(border)},-1,dp(1))
                val item=LinearLayout(screen).apply {
                    clickableSurface(shape(Color.TRANSPARENT,12)) {dialog.dismiss();entry.value()}
                    gravity=Gravity.CENTER_VERTICAL
                    minimumHeight=dp(52)
                    contentDescription=entry.key
                    setPadding(dp(12),dp(10),dp(14),dp(10))
                    addView(label(entry.key,16,if(entry.key==saveLabel)green else ink,entry.key==saveLabel),LinearLayout.LayoutParams(0,-2,1f))
                    addView(label("›",22,green,true).apply {importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO})
                }
                group.addView(item)
            }
            body.addView(group,LinearLayout.LayoutParams(-1,-2).apply {topMargin=dp(14)})
        }
        val scroll=ScrollView(screen).apply { addView(body) }
        val content=column().apply {
            background=shape(palette.surface,22)
            clipToOutline=true
            addView(scroll,LinearLayout.LayoutParams(-1,-2,1f))
            addView(Button(screen,null,android.R.attr.borderlessButtonStyle).apply {
                isAllCaps=false
                text=if(comparing)lang.text("Comparar rotas no mapa","Compare routes on map","Comparar rutas en el mapa") else lang.text("Voltar","Back","Volver")
                setTextColor(green)
                textSize=16f
                setOnClickListener { dialog.dismiss();if(comparing)onMap() }
            },-1,dp(56))
        }
        dialog.setContentView(content)
        dialog.window?.apply {
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            setDimAmount(0.46f)
            val width=minOf(dp(480),dp(screen.resources.configuration.screenWidthDp)-dp(28))
            val maxHeight=(dp(screen.resources.configuration.screenHeightDp)*0.86f).toInt()
            content.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(maxHeight,View.MeasureSpec.AT_MOST))
            setLayout(width,minOf(content.measuredHeight,maxHeight))
        }
        dialog.setOnDismissListener { if(current===dialog)current=null }
        dialog.show()
    }
}
