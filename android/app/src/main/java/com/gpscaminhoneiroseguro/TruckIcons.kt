package com.gpscaminhoneiroseguro

import android.graphics.*
import android.graphics.drawable.Drawable
import androidx.core.graphics.PathParser

/** All paths share a 24-unit view box. No dependency on emoji or online sprites. */
internal object TruckIcons {
    const val LOCATE="M12 2V5 M12 19V22 M2 12H5 M19 12H22 M5 12A7 7 0 1 0 19 12A7 7 0 1 0 5 12 M11 12H13"
    const val SOUND="M3 9H7L12 5V19L7 15H3Z M16 9Q19 12 16 15 M19 5Q25 12 19 19"
    const val MUTE="M3 9H7L12 5V19L7 15H3Z M16 10L21 15 M21 10L16 15"
    const val CLOSE="M6 6L18 18 M18 6L6 18"
    const val MENU="M4 6H20 M4 12H20 M4 18H15"
    const val TRUCK="M2 16V6H14V16H9 M14 9H19L22 13V16H21 M14 16H16 M4 17A2 2 0 1 0 8 17A2 2 0 1 0 4 17 M16 17A2 2 0 1 0 20 17A2 2 0 1 0 16 17"
    const val INFO="M3 12A9 9 0 1 0 21 12A9 9 0 1 0 3 12 M12 11V16 M12 7.8V8"
    fun turn(symbol:TruckSymbol):Drawable {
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
        return Icon(path,flip=symbol in listOf(TruckSymbol.LEFT,TruckSymbol.SHARP_LEFT,TruckSymbol.BEAR_LEFT,TruckSymbol.RETURN_LEFT))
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
        val bitmap=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888)
        val canvas=Canvas(bitmap)
        canvas.scale(size/48f,size/48f)
        val p=Paint(Paint.ANTI_ALIAS_FLAG)
        p.color=Color.argb(90,0,0,0)
        canvas.drawCircle(24f,25f,23f,p)
        p.color=Color.WHITE
        canvas.drawCircle(24f,24f,21f,p)
        p.color=Color.rgb(245,104,13)
        canvas.drawCircle(24f,24f,18.5f,p)
        p.color=Color.WHITE
        if(hasBearing)canvas.drawPath(PathParser.createPathFromPathData("M24 10L35 34L24 29L13 34Z"),p)
        else canvas.drawCircle(24f,24f,7f,p)
        return bitmap
    }
}
