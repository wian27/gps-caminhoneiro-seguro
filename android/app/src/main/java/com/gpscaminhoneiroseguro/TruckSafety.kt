package com.gpscaminhoneiroseguro

/** Point proximity is conservative. A nearby restriction must be reviewed, even on a parallel road. */
internal object TruckSafety {
    data class Review(val conflict:String?,val unpaved:Boolean)
    fun conflict(route:NativeRoute,records:List<RoadRecord>,now:Long)=review(route,records,now).conflict

    fun review(route:NativeRoute,records:List<RoadRecord>,now:Long):Review {
        var unpaved=false
        val profile=requireNotNull(route.guidance).profile
        val index=RouteVicinity(route.path)
        val vehicle=RestrictionRules.Profile(profile.webType,profile.axles,profile.weight)
        for(record in records) {
            val row=record.row
            val end=row.optJSONObject("end_location")?.let { RoadCatalog.position(it) }
            val geometry=row.optJSONArray("geometry")
            val onPath=index.near(record.point,40.0) || (end!=null && index.near(end,40.0)) ||
                (geometry!=null && (0 until geometry.length()).any { i ->
                    geometry.optJSONObject(i)?.let { RoadCatalog.position(it) }?.let { index.near(it,40.0) }==true
                })
            if(!onPath)continue
            val until=row.optLong("valid_until",0)
            if(until>0 && until<now)continue
            record.conflict(profile)?.let { return Review("${record.name} • $it",unpaved) }
            if(record.layer=="ws-segments" && profile.avoidDirt && row.optString("surface")=="unpaved")
                unpaved=true // Proximity alone cannot distinguish a parallel dirt road. Keep checking limits.
            if(record.layer!="ws-restrictions")continue
            val type=row.optString("restricted_vehicle_type")
            val axles=row.optInt("restricted_axles").takeIf { it>0 }
            val weight=row.optDouble("restricted_pbtc_above_t").takeIf { it.isFinite() && it>0 }
            if(type.isEmpty() && axles==null && weight==null && row.optString("blocked_hours_start").isEmpty()
                && row.optString("record_type")!="restriction")continue
            if(type !in setOf("","all","rigid","articulated"))return Review("Verifique a restrição • ${record.name}",unpaved)
            // Unknown arrival times and delays at stops cannot be treated as a permit.
            val rule=RestrictionRules.Rule(type,axles,weight)
            if(RestrictionRules.matches(rule,vehicle)!=RestrictionRules.Match.NO)
                return Review("Restrição próxima • ${record.name} • ${record.description}",unpaved)
        }
        return Review(null,unpaved)
    }
}
