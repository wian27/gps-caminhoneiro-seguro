package com.gpscaminhoneiroseguro

import android.location.GnssStatus
import android.location.Location
import android.os.SystemClock

/** In-memory diagnostic snapshot; no coordinates are persisted or transmitted. */
object NativeGnss {
    private data class Satellites(val total: Int, val used: Int, val groups: String, val bands: String, val at: Long)
    @Volatile private var satellites: Satellites? = null
    @Volatile private var fix: Location? = null
    @Volatile private var availability = "Aguardando satélites"
    fun reset(message: String = "Aguardando satélites") {
        satellites = null; fix = null; availability = message
    }
    fun update(status: GnssStatus) {
        val groups = sortedMapOf<Int, IntArray>()
        var used = 0
        var l1 = false; var l5 = false
        for (i in 0 until status.satelliteCount) {
            val counts = groups.getOrPut(status.getConstellationType(i)) { IntArray(2) }
            counts[0]++
            if (status.hasCarrierFrequencyHz(i)) {
                val mhz = status.getCarrierFrequencyHz(i) / 1e6
                if (mhz in 1565.0..1585.0) l1 = true
                if (mhz in 1165.0..1185.0) l5 = true
            }
            if (status.usedInFix(i)) { counts[1]++; used++ }
        }
        satellites = Satellites(status.satelliteCount, used,
            groups.entries.joinToString(" · ") { (type, counts) ->
                val name = when (type) {
                    GnssStatus.CONSTELLATION_GPS -> "GPS"
                    GnssStatus.CONSTELLATION_GLONASS -> "GLONASS"
                    GnssStatus.CONSTELLATION_GALILEO -> "Galileo"
                    GnssStatus.CONSTELLATION_BEIDOU -> "BeiDou"
                    GnssStatus.CONSTELLATION_QZSS -> "QZSS"
                    GnssStatus.CONSTELLATION_IRNSS -> "NavIC"
                    GnssStatus.CONSTELLATION_SBAS -> "SBAS"
                    else -> "Outro"
                }
                name + " " + counts[1] + "/" + counts[0]
            }, listOfNotNull(if (l1) "L1/E1/B1C" else null, if (l5) "L5/E5a/B2a" else null).joinToString(" + "), SystemClock.elapsedRealtime())
        availability = "Diagnóstico GNSS ativo"
    }
    // The location service dispatches on the main looper. The map posts its render
    // after matching and road alerts have processed this same sample.
    internal var onMapFix:(()->Unit)?=null
    fun acceptFix(location: Location) {
        fix=Location(location)
        onMapFix?.invoke()
    }
    fun positionFresh(maxAgeMillis:Long=10000L): Boolean = fix?.let {
        val age = SystemClock.elapsedRealtimeNanos() - it.elapsedRealtimeNanos
        age in 0L..maxAgeMillis*1_000_000L
    } == true
    fun currentFix(): Location? = fix?.takeIf { positionFresh() && it.hasAccuracy() && it.accuracy <= 50f }?.let { Location(it) }
    fun summary(): String {
        val now = SystemClock.elapsedRealtime()
        val s = satellites?.takeIf { now - it.at in 0L..15_000L }
        val f = fix?.takeIf { positionFresh() }
        val accuracy = f?.takeIf { it.hasAccuracy() }?.accuracy
        return buildString {
            append(when(f?.provider) {
                null -> "Sem posição recente"
                "fused" -> "Localização auxiliar do Android"
                else -> "Posição GNSS recebida"
            })
            append("\nPrecisão horizontal estimada: ")
            append(accuracy?.let { "±" + kotlin.math.round(it).toInt() + " m" } ?: "indisponível")
            append("\nSatélites usados / detectados: ")
            append(s?.let { "${it.used}/${it.total}" } ?: "indisponível")
            append("\n")
            append(s?.groups?.takeIf { it.isNotBlank() } ?: availability)
            append("\n")
            append("Bandas observadas: " + (s?.bands?.takeIf { it.isNotBlank() } ?: "indisponível"))
        }
    }
}
