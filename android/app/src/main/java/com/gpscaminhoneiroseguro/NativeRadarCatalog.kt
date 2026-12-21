package com.gpscaminhoneiroseguro

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Only public fixed records. Community observations are not verified road data. */
object NativeRadarCatalog {
    internal data class Snapshot(val alerts:JSONArray,val restrictions:JSONArray)
    @Volatile internal var latest:Snapshot?=null
        private set

    internal fun id(record:RoadRecord):String {
        record.target?.takeIf { it.imported && record.layer=="ws-radars" }?.let { return record.layer+"-"+it.key }
        val r=record.row
        val p=record.point
        return record.layer+"-"+r.optString("id",r.optString("codigo","${p.lat},${p.lon}"))
    }
    internal fun snapshot(records:List<RoadRecord>):Snapshot {
        val directions=RadarDirections(records)
        val alerts=JSONArray()
        val restrictions=JSONArray()
        val seen=mutableSetOf<String>()
        for(record in records) {
            val r=record.row
            val p=record.point
            val id=id(record)
            if(!seen.add(id))continue
            when(record.layer) {
                "ws-radars","ws-bumps" -> {
                    val alert=JSONObject().put("id",id)
                        .put("type",if(record.layer=="ws-radars")"radar" else "speed_bump")
                        .put("latitude",p.lat).put("longitude",p.lon)
                    val limit=r.optInt("speed_limit_kmh",r.optInt("limite_pesado_kmh",0))
                    if(record.layer=="ws-radars")directions.heading(record)?.let { alert.put("travelHeading",it) }
                    if(limit in 1..200)alert.put("speedLimitKmh",limit)
                    r.optLong("valid_until").takeIf { it>0L }?.let { alert.put("validUntil",it) }
                    alerts.put(alert)
                }
                "ws-restrictions","ws-clearances" -> {
                    val points=JSONArray().put(JSONObject().put("lat",p.lat).put("lng",p.lon))
                    r.optJSONObject("end_location")?.let { end ->
                        points.put(JSONObject().put("lat",end.getDouble("latitude")).put("lng",end.getDouble("longitude")))
                    }
                    val item=JSONObject().put("id",id).put("name",record.name)
                        .put("points",points).put("criteria",record.description.take(300))
                    for((src,dest) in mapOf("restricted_vehicle_type" to "vehicleType","restricted_axles" to "axles",
                        "restricted_pbtc_above_t" to "pbtcAbove","blocked_hours_start" to "start","blocked_hours_end" to "end",
                        "valid_from" to "validFrom","valid_until" to "validUntil","km" to "km","end_km" to "endKm")) {
                        if(!r.isNull(src))item.put(dest,r.get(src))
                    }
                    restrictions.put(item)
                }
            }
        }
        return Snapshot(alerts,restrictions)
    }
    @Synchronized internal fun remove(record:RoadRecord) {
        val data=latest?:return
        val key=id(record)
        fun without(list:JSONArray)=JSONArray().apply {
            for(i in 0 until list.length()) {
                val entry=list.getJSONObject(i)
                if(entry.optString("id")!=key)put(entry)
            }
        }
        latest=Snapshot(without(data.alerts),without(data.restrictions))
    }
    @Synchronized internal fun update(records:List<RoadRecord>){
        val data=snapshot(records)
        if(data.alerts.length()>0)latest=data
    }
    internal fun current(context:Context):Snapshot=latest?:snapshot(
        RoadCatalog.sources.getValue("radar").flatMap { name ->
            val raw=context.assets.open("$name.json").bufferedReader().use { it.readText() }
            RoadCatalog.rows("radar",raw).mapNotNull { RoadCatalog.record("radar",it) }
        }
    )
    internal fun payload(context:Context,data:Snapshot,settings:NativeAlertSettings=NativeAlertSettings.load(context)):String {
        val truck=NativeTruckProfile.load(context)
        val profile=JSONObject().put("vehicleType",truck?.webType).put("axles",truck?.axles).put("pbtc",truck?.weight)
        return JSONObject().put("safetyOnly",true).put("audioEnabled",settings.sound)
            .put("voiceEnabled",settings.voice).put("warningDistanceM",settings.distance)
            .put("preferences",settings.preferences()).put("truckSpeedLimitKmh",truck?.speed)
            .put("restrictionProfile",profile).put("restrictionAlerts",data.restrictions)
            .put("alerts",data.alerts).toString()
    }
}
