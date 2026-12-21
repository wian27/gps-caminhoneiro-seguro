package com.gpscaminhoneiroseguro

import android.graphics.*
import android.graphics.drawable.Drawable
import androidx.core.graphics.PathParser
import androidx.core.graphics.createBitmap

/** All paths share a 24-unit view box. No dependency on emoji or online sprites. */
internal object TruckIcons {
    const val LOCATE="M12 2V5 M12 19V22 M2 12H5 M19 12H22 M5 12A7 7 0 1 0 19 12A7 7 0 1 0 5 12 M11 12H13"
    const val SOUND="M3 9H7L12 5V19L7 15H3Z M16 9Q19 12 16 15 M19 5Q25 12 19 19"
    const val MUTE="M3 9H7L12 5V19L7 15H3Z M16 10L21 15 M21 10L16 15"
    const val CLOSE="M6 6L18 18 M18 6L6 18"
    const val MENU="M4 6H20 M4 12H20 M4 18H15"
    const val INFO="M3 12A9 9 0 1 0 21 12A9 9 0 1 0 3 12 M12 11V16 M12 7.8V8"
    fun turn(symbol:TruckSymbol,color:Int=Color.WHITE):Drawable {
        val path=when(symbol) {
            TruckSymbol.STRAIGHT -> "M12 21V3 M5 10L12 3L19 10"
            TruckSymbol.LEFT,TruckSymbol.RIGHT -> "M6 21V12Q6 8 10 8H21 M15 2L21 8L15 14"
            TruckSymbol.SHARP_LEFT,TruckSymbol.SHARP_RIGHT -> "M5 21V7Q5 2 9 6L20 17 M12 17H20V9"
            TruckSymbol.BEAR_LEFT,TruckSymbol.BEAR_RIGHT -> "M6 21V15L18 3 M9 3H18V12"
            TruckSymbol.RETURN_LEFT,TruckSymbol.RETURN_RIGHT -> "M5 21V9A6 6 0 0 1 17 9V17 M12 12L17 17L22 12"
            TruckSymbol.ROUNDABOUT -> "M12 22V18A7 7 0 1 1 19 11 M15 8L19 12L22 7"
            TruckSymbol.FLAG -> "M5 22V3Q9 1 13 4Q17 6 21 4V14Q17 16 13 14Q9 11 5 13"
            TruckSymbol.INFO -> INFO
        }
        return Icon(path,color,flip=symbol in listOf(TruckSymbol.LEFT,TruckSymbol.SHARP_LEFT,TruckSymbol.BEAR_LEFT,TruckSymbol.RETURN_LEFT))
    }
    class Icon(data:String,color:Int=Color.WHITE,private val flip:Boolean=false):Drawable() {
        private val shape=PathParser.createPathFromPathData(data)
        private val brush=Paint(Paint.ANTI_ALIAS_FLAG).also {
            it.color=color
            it.style=Paint.Style.STROKE
            it.strokeWidth=2.3f
            it.strokeCap=Paint.Cap.ROUND
            it.strokeJoin=Paint.Join.ROUND
        }
        override fun draw(canvas:Canvas) {
            val unit=minOf(bounds.width(),bounds.height())/24f
            canvas.save()
            canvas.translate(bounds.exactCenterX(),bounds.exactCenterY())
            canvas.scale(if(flip)-unit else unit,unit)
            canvas.translate(-12f,-12f)
            canvas.drawPath(shape,brush)
            canvas.restore()
        }
        override fun setAlpha(alpha:Int){brush.alpha=alpha}
        override fun setColorFilter(colorFilter:ColorFilter?){brush.colorFilter=colorFilter}
        @Deprecated("Android legacy API")
        override fun getOpacity()=PixelFormat.TRANSLUCENT
    }

    fun position(size:Int,hasBearing:Boolean):Bitmap {
        val bitmap=createBitmap(size,size)
        val canvas=Canvas(bitmap)
        canvas.scale(size/48f,size/48f)
        val p=Paint(Paint.ANTI_ALIAS_FLAG)
        if(hasBearing) {
            val arrow=PathParser.createPathFromPathData("M24 4L41 42L24 34L7 42Z")
            p.strokeJoin=Paint.Join.ROUND
            p.style=Paint.Style.FILL_AND_STROKE
            p.strokeWidth=7f
            p.color=Color.argb(115,8,24,46)
            canvas.drawPath(arrow,p)
            p.color=Color.WHITE
            p.strokeWidth=5f
            canvas.drawPath(arrow,p)
            p.style=Paint.Style.FILL
            p.color=Color.rgb(244,93,5)
            canvas.drawPath(arrow,p)
            p.color=Color.rgb(255,144,31)
            canvas.drawPath(PathParser.createPathFromPathData("M24 4L24 34L7 42Z"),p)
            return bitmap
        }
        p.color=Color.argb(90,0,0,0)
        canvas.drawCircle(24f,25f,23f,p)
        p.color=Color.WHITE
        canvas.drawCircle(24f,24f,21f,p)
        p.color=Color.rgb(245,104,13)
        canvas.drawCircle(24f,24f,18.5f,p)
        p.color=Color.WHITE
        canvas.drawCircle(24f,24f,7f,p)
        return bitmap
    }

    fun arrival(size:Int):Bitmap {
        val bitmap=createBitmap(size,size)
        val canvas=Canvas(bitmap)
        canvas.scale(size/48f,size/48f)
        val p=Paint(Paint.ANTI_ALIAS_FLAG)
        p.color=Color.argb(110,16,27,44)
        canvas.drawOval(14f,42f,34f,48f,p)
        p.color=Color.WHITE
        canvas.drawCircle(24f,45f,3f,p)
        val pin=PathParser.createPathFromPathData("M24 40C20 34 9 26 9 17C9 -2 39 -2 39 17C39 26 28 34 24 40Z")
        p.style=Paint.Style.FILL_AND_STROKE
        p.strokeWidth=4f
        p.strokeJoin=Paint.Join.ROUND
        canvas.drawPath(pin,p)
        p.style=Paint.Style.FILL
        p.color=Color.rgb(213,39,48)
        canvas.drawPath(pin,p)
        p.color=Color.WHITE
        canvas.drawCircle(24f,17f,6f,p)
        return bitmap
    }
}
