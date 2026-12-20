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
                                   val leftMeters:Double,val seconds:Double,val exitNumber:Int?=null) {
    val symbol get()=TruckSymbol.of(type)
    val turnDistance get()=distance(turnMeters)
    // A short maneuver name for PiP, using the same Valhalla type as the arrow.
    fun compactTurn(lang:RouteLanguage):String=when(type) {
        1,7,8,22 -> lang.text("Siga em frente","Go straight","Siga recto")
        2,9,23 -> lang.text("Mantenha à direita","Keep right","Siga a la derecha")
        3,16,24 -> lang.text("Mantenha à esquerda","Keep left","Siga a la izquierda")
        10 -> lang.text("Vire à direita","Turn right","Gire a la derecha")
        11 -> lang.text("Curva fechada à direita","Sharp right","Giro cerrado a la derecha")
        12,13 -> lang.text("Faça o retorno","Make a U-turn","Dé la vuelta")
        14 -> lang.text("Curva fechada à esquerda","Sharp left","Giro cerrado a la izquierda")
        15 -> lang.text("Vire à esquerda","Turn left","Gire a la izquierda")
        17 -> lang.text("Pegue a rampa","Take ramp","Tome la rampa")
        18 -> lang.text("Rampa à direita","Ramp right","Rampa a la derecha")
        19 -> lang.text("Rampa à esquerda","Ramp left","Rampa a la izquierda")
        20 -> lang.text("Saída à direita","Exit right","Salida a la derecha")
        21 -> lang.text("Saída à esquerda","Exit left","Salida a la izquierda")
        25 -> lang.text("Entre na via","Merge","Incorpórese")
        26 -> if(exitNumber==null)lang.text("Rotatória","Roundabout","Rotonda")
            else lang.text("Rotatória • ${exitNumber}ª saída","Roundabout • exit $exitNumber","Rotonda • salida $exitNumber")
        27 -> lang.text("Saia da rotatória","Exit roundabout","Salga de la rotonda")
        28 -> lang.text("Pegue a balsa","Take ferry","Tome el ferry")
        29 -> lang.text("Saia da balsa","Leave ferry","Salga del ferry")
        37 -> lang.text("Entre à direita","Merge right","Entre a la derecha")
        38 -> lang.text("Entre à esquerda","Merge left","Entre a la izquierda")
        else -> instruction
    }
    val remaining get()=distance(leftMeters)
    val duration get()=duration(seconds)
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
        fun duration(seconds:Double):String {
            val minutes=ceil(seconds/60).toInt()
            return when {
                minutes<60 -> "$minutes min"
                minutes%60==0 -> "${minutes/60} h"
                else -> "%dh%02d".format(br,minutes/60,minutes%60)
            }
        }
        fun distance(m:Double)=if(m<1000)"${m.roundToInt()} m" else "%.1f km".format(br,m/1000)
    }
}

/** Distinguish a live remainder from the route total before the first fix and a stale estimate. */
internal data class TripEstimate(val meters:Double,val seconds:Double?,val state:State) {
    enum class State { TOTAL, LIVE, LAST, ARRIVED }
    val distance get()=TruckPanelData.distance(meters)
    val duration get()=seconds?.let { TruckPanelData.duration(it) }?:"—"
    fun caption(lang:RouteLanguage):String?=when(state) {
        State.TOTAL -> lang.text("Total da rota","Route total","Total de la ruta")
        State.LAST -> lang.text("Última estimativa","Last estimate","Última estimación")
        State.ARRIVED -> lang.text("Destino alcançado","Destination reached","Destino alcanzado")
        State.LIVE -> null
    }
}
