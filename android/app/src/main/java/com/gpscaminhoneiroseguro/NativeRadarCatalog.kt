package com.gpscaminhoneiroseguro

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Adapter for the versioned official fixed radar catalog, with no network reads. */
object NativeRadarCatalog {
    fun payload(context: Context): String {
        val input = context.assets.open("radares-prf.json").bufferedReader().use { JSONArray(it.readText()) }
        val alerts = JSONArray()
        val seen = mutableSetOf<String>()
        for (i in 0 until input.length()) {
            val row = input.optJSONObject(i) ?: continue
            val id = row.optString("codigo").trim()
            val lat = row.optDouble("latitude", Double.NaN)
            val lon = row.optDouble("longitude", Double.NaN)
            if (id.isBlank() || lat !in -90.0..90.0 || lon !in -180.0..180.0 || !seen.add(id)) continue
            val alert = JSONObject().put("id", "prf-" + id).put("type", "radar")
                .put("latitude", lat).put("longitude", lon)
            val limit = row.optInt("limite_pesado_kmh", 0)
            if (limit in 1..200) alert.put("speedLimitKmh", limit)
            alerts.put(alert)
        }
        check(alerts.length() > 0) { "Catálogo PRF vazio" }
        return JSONObject().put("safetyOnly", true).put("audioEnabled", true)
            .put("voiceEnabled", true).put("warningDistanceM", 1500)
            .put("preferences", JSONObject().put("enabled", true).put("background", true)
                .put("radar", true).put("speed_bump", false).put("policia", false)
                .put("restriction", false).put("balanca", false))
            .put("alerts", alerts).toString()
    }
}
