package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.pm.PackageManager
import android.graphics.Rect
import android.os.Build
import android.util.Rational
import android.view.View

/** Auto-enter on Android 12+, explicit Home handling on Android 8–11. */
internal class NavigationPip(private val screen:Activity,private val map:View) {
    private val supported=screen.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
    private var enabled=false
    private var hint:Rect?=null

    private fun params(auto:Boolean,rect:Rect?):PictureInPictureParams {
        val builder=PictureInPictureParams.Builder().setAspectRatio(Rational(4,3))
        if(rect!=null)builder.setSourceRectHint(rect)
        if(Build.VERSION.SDK_INT>=31)builder.setAutoEnterEnabled(auto)
        return builder.build()
    }

    private fun source():Rect? {
        val area=Rect()
        if(!map.getGlobalVisibleRect(area) || area.isEmpty)return null
        val width=minOf(area.width(),area.height()*4/3)
        val height=width*3/4
        if(height<1)return null
        val left=area.centerX()-width/2
        val top=area.centerY()-height/2
        return Rect(left,top,left+width,top+height)
    }

    fun sync(active:Boolean) {
        if(!supported || screen.isDestroyed || screen.isFinishing || Build.VERSION.SDK_INT<31)return
        val rect=if(active && !screen.isInPictureInPictureMode)source() else hint
        if(enabled==active && rect==hint)return
        try {
            screen.setPictureInPictureParams(params(active,rect))
            enabled=active
            hint=rect
        } catch(_:IllegalStateException) {
            // Some devices report support but disable the feature for this user.
            enabled=false
        } catch(_:IllegalArgumentException) { enabled=false }
    }

    fun leave(active:Boolean) {
        if(!supported || !active || screen.isFinishing || screen.isDestroyed ||
            screen.isInPictureInPictureMode || screen.isChangingConfigurations)return
        if(Build.VERSION.SDK_INT>=31 && enabled)return
        try {
            screen.enterPictureInPictureMode(params(false,source()))
        } catch(_:IllegalStateException) {
            // Keep the normal background location service when PiP is unavailable.
        } catch(_:IllegalArgumentException) { }
    }
}
