package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.Button
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.roundToInt

/** Local to this installation. The Android system theme and other apps are untouched. */
internal class GpsPalette(val dark:Boolean) {
    fun pick(day:Int,night:Int)=if(dark)night else day
    val canvas=pick(0xfff4f7f6.toInt(),0xff101721.toInt())
    val surface=pick(Color.WHITE,0xff1c2835.toInt())
    val ink=pick(0xff173e34.toInt(),0xfff1f6fa.toInt())
    val muted=pick(0xff52655f.toInt(),0xffb9cad6.toInt())
    val accent=pick(0xff10543e.toInt(),0xff80e2b8.toInt())
    val selected=pick(0xffe4f4ed.toInt(),0xff143c34.toInt())
    val border=pick(0xffc9d8d2.toInt(),0xff425565.toInt())
    val blue=pick(0xff155bb3.toInt(),0xff82c6ff.toInt())
    val danger=pick(0xffac2821.toInt(),0xffff9487.toInt())
    val warning=pick(0xff874100.toInt(),0xffffd170.toInt())
    companion object {
        private fun prefs(c:Context)=c.getSharedPreferences("gps_appearance",Context.MODE_PRIVATE)
        fun load(c:Context)=GpsPalette(prefs(c).getBoolean("dark",false))
        fun save(c:Context,dark:Boolean)=prefs(c).edit().putBoolean("dark",dark).apply()
    }
}
internal val Context.gpsColors: GpsPalette get()=(this as? GpsActivity)?.palette?:GpsPalette.load(this)

abstract class GpsActivity:Activity() {
    internal val palette by lazy { GpsPalette.load(this) }
    private var foreground=false

    override fun onCreate(savedInstanceState:Bundle?) {
        setTheme(if(palette.dark)R.style.AppThemeDark else R.style.AppTheme)
        super.onCreate(savedInstanceState)
        if(Build.VERSION.SDK_INT==26)window.navigationBarColor=0xff101721.toInt()
        if(Build.VERSION.SDK_INT>=29)window.decorView.isForceDarkAllowed=false
        WindowCompat.setDecorFitsSystemWindows(window,false)
        WindowCompat.getInsetsController(window,window.decorView).apply {
            isAppearanceLightStatusBars=!palette.dark
            isAppearanceLightNavigationBars=!palette.dark
        }
    }

    // Map has its own insets for PiP. The other screens also need to clear the keyboard.
    protected fun setForm(view:View) {
        ViewCompat.setOnApplyWindowInsetsListener(view){v,insets->
            val safe=insets.getInsets(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(safe.left,safe.top,safe.right,safe.bottom)
            insets
        }
        setContentView(view)
        ViewCompat.requestApplyInsets(view)
    }

    private fun updateScreen(inPip:Boolean) {
        val keep=WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        if(foreground && !inPip)window.addFlags(keep) else window.clearFlags(keep)
    }
    override fun onResume() {
        super.onResume()
        foreground=true
        updateScreen(isInPictureInPictureMode)
    }
    override fun onPause() {
        foreground=false
        updateScreen(isInPictureInPictureMode)
        super.onPause()
    }
    override fun onPictureInPictureModeChanged(inPip:Boolean,newConfig:Configuration) {
        super.onPictureInPictureModeChanged(inPip,newConfig)
        updateScreen(inPip)
    }
    internal fun chooseAppearance() {
        var dark=palette.dark
        ActionDialog(this,positive=ActionTone.SAVE)
            .setTitle("Aparência")
            .setSingleChoiceItems(arrayOf("Modo claro","Modo escuro"),if(dark)1 else 0){_,i->dark=i==1}
            .setNegativeButton("Cancelar",null)
            .setPositiveButton("Salvar"){_,_->
                if(dark!=palette.dark) {
                    GpsPalette.save(this,dark)
                    recreate()
                }
            }.show()
    }
}

internal enum class ActionTone(val color:Int) {
    SAVE(0xff126447.toInt()), CANCEL(0xffb3262d.toInt())
}

internal fun Button.tone(tone:ActionTone) {
    fun dp(v:Int)=(v*resources.displayMetrics.density).roundToInt()
    val colors=ColorStateList(arrayOf(intArrayOf(-android.R.attr.state_enabled),intArrayOf()),
        intArrayOf(0xff59676e.toInt(),tone.color))
    val shape=GradientDrawable().apply { color=colors;cornerRadius=dp(12).toFloat() }
    backgroundTintList=null
    background=InsetDrawable(RippleDrawable(ColorStateList.valueOf(0x40ffffff),shape,null),dp(3),dp(4),dp(3),dp(4))
    setTextColor(Color.WHITE)
    isAllCaps=false
    minHeight=dp(52)
    setPadding(dp(12),dp(8),dp(12),dp(8))
}

/** Only use on dialogs with explicit action roles. Button position alone is ambiguous. */
internal class ActionDialog(context:Context,private val positive:ActionTone?=null,
    private val negative:ActionTone?=ActionTone.CANCEL,private val neutral:ActionTone?=null):AlertDialog.Builder(context) {
    override fun show():AlertDialog=super.show().also { dialog ->
        positive?.let { dialog.getButton(AlertDialog.BUTTON_POSITIVE)?.tone(it) }
        negative?.let { dialog.getButton(AlertDialog.BUTTON_NEGATIVE)?.tone(it) }
        neutral?.let { dialog.getButton(AlertDialog.BUTTON_NEUTRAL)?.tone(it) }
    }
}
