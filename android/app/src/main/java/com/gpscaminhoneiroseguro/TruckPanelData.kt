package com.gpscaminhoneiroseguro

import java.util.Locale
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.ceil
import kotlin.math.roundToInt

/** Direction comes from Valhalla's maneuver enum, never by guessing from translated street names. */
internal enum class TruckSymbol {
    STRAIGHT, LEFT, RIGHT, BEAR_LEFT, BEAR_RIGHT, SHARP_LEFT, SHARP_RIGHT,
    RETURN_LEFT, RETURN_RIGHT, ROUNDABOUT, FLAG, INFO;

    companion object {
        fun of(type:Int)=when(type) {
            1,7,8,17,22 -> STRAIGHT
            2,9,18,20,23,37 -> BEAR_RIGHT
            3,16,19,21,24,38 -> BEAR_LEFT
            4,5,6 -> FLAG
            10 -> RIGHT
            11 -> SHARP_RIGHT
            12 -> RETURN_RIGHT
            13 -> RETURN_LEFT
            14 -> SHARP_LEFT
            15 -> LEFT
            26,27 -> ROUNDABOUT
            else -> INFO
        }
    }
}

internal data class TruckPanelData(val type:Int,val turnMeters:Double,val instruction:String,
                                   val leftMeters:Double,val seconds:Double) {
    val symbol get()=TruckSymbol.of(type)
    val turnDistance get()=distance(turnMeters)
    val remaining get()=distance(leftMeters)
    val duration:String get() {
        val minutes=ceil(seconds/60).toInt()
        return when {
            minutes<60 -> "$minutes min"
            minutes%60==0 -> "${minutes/60} h"
            else -> "%dh%02d".format(br,minutes/60,minutes%60)
        }
    }
    fun arrival(now:Long,zone:ZoneId=ZoneId.systemDefault()):String {
        val local=Instant.ofEpochMilli(now).atZone(zone)
        val eta=local.plusSeconds(ceil(seconds).toLong())
        val fmt=if(eta.toLocalDate()==local.toLocalDate())clock else withDate
        return eta.format(fmt)
    }
    companion object {
        private val br=Locale.forLanguageTag("pt-BR")
        private val clock=DateTimeFormatter.ofPattern("HH:mm",br)
        private val withDate=DateTimeFormatter.ofPattern("dd/MM HH:mm",br)
        fun distance(m:Double)=if(m<1000)"${m.roundToInt()} m" else "%.1f km".format(br,m/1000)
        fun height(m:Double)="%.2f".format(br,m).let { if(it.endsWith("0"))it.dropLast(1) else it }+" m"
        fun mass(t:Double)=java.math.BigDecimal.valueOf(t).stripTrailingZeros().toPlainString().replace('.',',')+" t"
    }
}
