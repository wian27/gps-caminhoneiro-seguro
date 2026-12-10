package com.gpscaminhoneiroseguro

import java.util.Calendar
import java.util.TimeZone

/** Independent of Android APIs so vehicle and time logic can be unit tested. */
internal object RestrictionRules {
    enum class Match { YES, NO, UNKNOWN }
    data class Profile(val type: String = "", val axles: Int? = null, val pbtc: Double? = null)
    data class Rule(val type: String = "", val axles: Int? = null, val pbtcAbove: Double? = null,
                    val start: String = "", val end: String = "", val validFrom: Long = 0, val validUntil: Long = 0)

    fun matches(rule: Rule, profile: Profile): Match {
        val checks = mutableListOf<Boolean?>()
        if (rule.type.isNotBlank() && rule.type != "all")
            checks.add(if (profile.type.isBlank()) null else profile.type == rule.type)
        rule.axles?.let { n -> checks.add(profile.axles?.let { it == n }) }
        rule.pbtcAbove?.let { n -> checks.add(profile.pbtc?.let { it > n }) }
        return when {
            checks.contains(false) -> Match.NO
            checks.contains(null) -> Match.UNKNOWN
            else -> Match.YES
        }
    }

    private fun minutes(text: String): Int? {
        val parts = text.split(':')
        if (parts.size != 2) return null
        val h = parts[0].toIntOrNull() ?: return null
        val m = parts[1].toIntOrNull() ?: return null
        return if (h in 0..23 && m in 0..59) h*60+m else null
    }

    fun active(rule: Rule, instant: Long, zone: TimeZone = TimeZone.getDefault()): Boolean {
        if (rule.validFrom > 0 && instant < rule.validFrom || rule.validUntil > 0 && instant > rule.validUntil) return false
        if (rule.start.isBlank() && rule.end.isBlank()) return true
        val start = minutes(rule.start) ?: return false
        val end = minutes(rule.end) ?: return false
        val cal = Calendar.getInstance(zone).apply { timeInMillis = instant }
        val now = cal.get(Calendar.HOUR_OF_DAY)*60+cal.get(Calendar.MINUTE)
        return if (start <= end) now in start..end else now >= start || now <= end
    }

    fun arrival(now: Long, meters: Double, speedMps: Double?): Long {
        val speed = speedMps?.takeIf { it.isFinite() && it >= 2.2 } ?: (60.0/3.6)
        return now + (meters.coerceAtLeast(0.0)/speed*1000).toLong()
    }
}
