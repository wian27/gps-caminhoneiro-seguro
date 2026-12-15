package com.gpscaminhoneiroseguro

import java.text.NumberFormat
import java.util.Locale
import kotlin.math.roundToInt

internal object WeighStationAlertPolicy {
    private val thresholds = intArrayOf(10000, 5000, 2000, 500)

    fun nextStage(distanceMeters: Int, previousStage: Int = -1): Int? {
        if (distanceMeters < 50) return null
        var stage = -1
        for (i in thresholds.indices) if (distanceMeters <= thresholds[i]) stage = i
        return stage.takeIf { it > previousStage }
    }

    fun distanceText(distanceMeters: Int): String {
        if (distanceMeters >= 1000) {
            val km = (distanceMeters / 100.0).roundToInt() / 10.0
            val format = NumberFormat.getNumberInstance(Locale("pt", "BR")).apply { maximumFractionDigits = 1 }
            return "aproximadamente ${format.format(km)} " + if (km == 1.0) "quilômetro" else "quilômetros"
        }
        return "aproximadamente ${maxOf(100, (distanceMeters / 100.0).roundToInt() * 100)} metros"
    }
}
