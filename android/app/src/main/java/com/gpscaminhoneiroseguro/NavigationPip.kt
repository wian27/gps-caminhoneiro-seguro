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
          catch(_:SecurityException) { enabled=false }
    }

    fun leave(active:Boolean) {
        if(Build.VERSION.SDK_INT>=31 && enabled)return
        enter(active)
    }

    fun enter(active:Boolean):Boolean {
        if(!supported || !active || screen.isFinishing || screen.isDestroyed ||
            screen.isChangingConfigurations)return false
        if(screen.isInPictureInPictureMode)return true
        return try {
            screen.enterPictureInPictureMode(params(true,source()))
        } catch(_:IllegalStateException) { false }
          catch(_:IllegalArgumentException) { false }
          catch(_:SecurityException) { false }
    }

    fun open(active:Boolean) {
        if(!active || enter(active))return
        val dialog=android.app.AlertDialog.Builder(screen).setTitle("Janela flutuante")
            .setNegativeButton("Voltar",null)
        if(!supported)dialog.setMessage("Este aparelho não oferece o modo Imagem em imagem.")
        else {
            val uri=android.net.Uri.parse("package:"+screen.packageName)
            val settings=android.content.Intent("android.settings.PICTURE_IN_PICTURE_SETTINGS",uri)
                .addFlags(android.content.Intent.FLAG_ACTIVITY_NO_USER_ACTION)
            dialog.setMessage("O Android não abriu a janela. Confira se Imagem em imagem está permitida para GPS Seguro Nativo (Teste).")
                .setPositiveButton("Configurações"){_,_->
                    runCatching { screen.startActivity(settings) }.onFailure {
                        android.widget.Toast.makeText(screen,"Procure Imagem em imagem nas configurações do Android.",android.widget.Toast.LENGTH_LONG).show()
                    }
                }
        }
        dialog.show()
    }
}
