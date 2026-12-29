package com.gpscaminhoneiroseguro

import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/** Draft metadata only. The exact received points move together with their municipalities. */
internal object SharedTripDraft {
    const val ORIGIN="shared_origin_point"
    private const val STOPS="shared_waypoint_points"
    fun text(point:RoadPoint)=String.format(Locale.ROOT,"%.7f, %.7f",point.lat,point.lon)
    fun origin(prefs:SharedPreferences)=prefs.getString(ORIGIN,null)?.let { TripItinerary.parseGate(it) }
    fun stops(prefs:SharedPreferences,cities:List<NativeCityIndex.City>):List<RoadPoint?> {
        val a=runCatching { JSONArray(prefs.getString(STOPS,"[]")) }.getOrDefault(JSONArray())
        return cities.mapIndexed { i,city->
            a.optJSONObject(i)?.takeIf { it.optString("code")==city.code }?.optString("point")
                ?.let { TripItinerary.parseGate(it) }
        }
    }
    fun writeOrigin(edit:SharedPreferences.Editor,city:NativeCityIndex.City?,point:RoadPoint?) {
        if(city==null)edit.remove("origin").putString("origin_mode","gps").putString("origin_label","Minha localização")
        else edit.putString("origin",city.code).putString("origin_mode","city").putString("origin_label",city.toString())
        if(city!=null && point!=null)edit.putString(ORIGIN,text(point)) else edit.remove(ORIGIN)
        edit.remove("origin_lat").remove("origin_lon")
    }
    fun writeStops(edit:SharedPreferences.Editor,cities:List<NativeCityIndex.City>,points:List<RoadPoint?>) {
        require(cities.size==points.size)
        edit.putString("waypoints",JSONArray(cities.map { it.code }).toString())
        val exact=JSONArray()
        cities.forEachIndexed { i,city ->
            exact.put(JSONObject().put("code",city.code).apply { points[i]?.let { put("point",text(it)) } })
        }
        edit.putString(STOPS,exact.toString())
    }
}
