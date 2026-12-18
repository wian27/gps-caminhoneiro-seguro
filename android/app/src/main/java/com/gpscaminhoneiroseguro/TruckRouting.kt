package com.gpscaminhoneiroseguro

import java.net.URL
import javax.net.ssl.HttpsURLConnection
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.*

internal data class TruckTurn(val index:Int,val instruction:String,val type:Int=0)
internal data class TruckLeg(val from:Int,val to:Int,val turns:List<TruckTurn>)
internal data class TruckPlan(
    val profile:NativeTruckProfile, val legs:List<TruckLeg>, val distances:DoubleArray,
    val created:Long, val timed:Boolean, val roads:List<String> = emptyList()
)

internal fun RoadPoint.metersTo(p:RoadPoint)=NativeCommunityGeo.distanceKm(lat,lon,p.lat,p.lon)*1000

/** The only online routing contract accepted by the native app. All sizes in m and masses in t. */
internal object TruckRouting {
    fun body(stops:List<TripStop>,truck:NativeTruckProfile,heading:Double?=null,shortest:Boolean=false):JSONObject {
        require(truck.routingProblem()==null)
        require(stops.size in 2..12 && stops.zipWithNext().none { (a,b)->a.point==b.point })
        val points=JSONArray()
        for((i,stop) in stops.withIndex()) {
            val item=JSONObject().put("lat",stop.point.lat).put("lon",stop.point.lon).put("type","break")
            if(i==0 && heading!=null) {
                require(heading in 0.0..360.0)
                item.put("heading",heading.roundToInt()%360).put("heading_tolerance",35)
            }
            points.put(item)
        }
        val request=truckOptions(truck)
        if(shortest)request.getJSONObject("costing_options").getJSONObject("truck").put("shortest",true)
        return request.put("locations",points).put("shape_format","polyline6")
            .put("alternates",if(stops.size==2 && !shortest)2 else 0)
    }

    fun truckOptions(truck:NativeTruckProfile):JSONObject {
        require(truck.routingProblem()==null)
        val options=JSONObject().put("height",truck.routingHeight).put("width",truck.width)
            .put("weight",truck.weight).put("length",truck.length).put("axle_load",truck.axleLoad)
            .put("axle_count",truck.axles).put("hazmat",truck.hazardous).put("top_speed",truck.speed)
            .put("exclude_unpaved",truck.avoidDirt).put("use_truck_route",0.8)
        return JSONObject().put("costing","truck")
            .put("costing_options",JSONObject().put("truck",options))
            .put("date_time",JSONObject().put("type",0)).put("language","pt-BR")
            .put("units","kilometers")
    }

    private fun decode(encoded:String):List<RoadPoint> {
        var offset=0
        fun delta():Long {
            var value=0L
            var shift=0
            while(true) {
                require(offset<encoded.length && shift<=30)
                val c=encoded[offset++].code-63
                require(c in 0..63)
                value=value or ((c and 31).toLong() shl shift)
                if(c<32)break
                shift+=5
            }
            return if(value and 1L==0L)value shr 1 else (value shr 1).inv()
        }
        val path=ArrayList<RoadPoint>()
        var lat=0L
        var lon=0L
        while(offset<encoded.length) {
            require(path.size<150000)
            lat+=delta()
            lon+=delta()
            path.add(RoadPoint(lat/1e6,lon/1e6))
        }
        require(path.size>=2)
        return path
    }

    fun parse(raw:String,stops:List<TripStop>,profile:NativeTruckProfile,now:Long):List<NativeRoute> {
        require(profile.routingProblem()==null && stops.size in 2..12)
        val root=JSONObject(raw)
        if(root.has("error") || (root.optJSONArray("warnings")?.length()?:0) != 0)return emptyList()
        val options=mutableListOf(root)
        root.optJSONArray("alternates")?.let { a ->
            for(i in 0 until min(2,a.length()))a.optJSONObject(i)?.let { options.add(it) }
        }
        return options.mapNotNull { option ->
            runCatching {
                require((option.optJSONArray("warnings")?.length()?:0)==0)
                val trip=option.getJSONObject("trip")
                require(trip.getInt("status")==0 && trip.getString("units")=="kilometers")
                require(trip.getString("language").startsWith("pt"))
                // Warnings can indicate clamped vehicle parameters or relaxed restrictions.
                require((trip.optJSONArray("warnings")?.length()?:0)==0)
                val summary=trip.getJSONObject("summary")
                val legs=trip.getJSONArray("legs")
                require(legs.length()==stops.size-1)
                val path=ArrayList<RoadPoint>()
                val roads=linkedMapOf<String,Double>()
                val steps=List(legs.length()) { i ->
                    val leg=legs.getJSONObject(i)
                    val shape=decode(leg.getString("shape"))
                    require(shape.first().metersTo(stops[i].point)<=300 && shape.last().metersTo(stops[i+1].point)<=300)
                    if(path.isNotEmpty())require(path.last().metersTo(shape.first())<=3)
                    val base=max(0,path.lastIndex)
                    path.addAll(if(i==0)shape else shape.drop(1))
                    require(path.size<=150000)
                    val moves=leg.getJSONArray("maneuvers")
                    require(moves.length() in 2..20000)
                    var last=0
                    val turns=List(moves.length()) { j ->
                        val move=moves.getJSONObject(j)
                        require(move.getString("travel_mode")=="drive" && move.getString("travel_type")=="truck")
                        val from=move.getInt("begin_shape_index")
                        val end=move.getInt("end_shape_index")
                        require(from==last && end in from..shape.lastIndex)
                        last=end
                        val label=move.getString("instruction").trim()
                        require(label.isNotEmpty() && label.length<=1500)
                        move.optJSONArray("street_names")?.let { names ->
                            val road=(0 until names.length()).firstNotNullOfOrNull { k ->
                                highway.find(names.optString(k))?.value
                            }
                            if(road!=null)roads[road]=(roads[road]?:0.0)+move.optDouble("length",0.0)
                        }
                        TruckTurn(base+from,label,move.optInt("type",0))
                    }
                    require(turns.last().index==path.lastIndex && turns.zipWithNext().all { (a,b)->a.index<b.index })
                    TruckLeg(base,path.lastIndex,turns)
                }
                val along=DoubleArray(path.size)
                for(i in 1 until path.size) {
                    val length=path[i-1].metersTo(path[i])
                    require(length<=10000)
                    along[i]=along[i-1]+length
                }
                require(steps.all { along[it.to]>along[it.from] })
                val meters=summary.getDouble("length")*1000
                require(along.last()>0 && abs(along.last()-meters)<max(10.0,meters*0.1))
                require(meters in 1.0..10000000.0 && summary.getDouble("time") in 0.1..2592000.0)
                val major=roads.keys.sortedByDescending { roads[it] }.take(4)
                val plan=TruckPlan(profile,steps,along,now,summary.optBoolean("has_time_restrictions"),
                    roads.keys.filter { it in major })
                NativeRoute(stops,path,meters,summary.getDouble("time"),"Valhalla • ${profile.kind}",plan)
            }.getOrNull()
        }
    }

    private val highway=Regex("""\b[A-Z]{2}[- ]\d{2,4}\b""")

    // Only the explicit trip preview compares routes. Rerouting keeps the original heading and one request.
    fun preview(endpoint:String,stops:List<TripStop>,truck:NativeTruckProfile):List<NativeRoute> =
        compare(stops.size) { shortest ->
            val raw=post(URL(endpoint),body(stops,truck,shortest=shortest))?:return@compare emptyList()
            parse(raw,stops,truck,System.currentTimeMillis())
        }

    fun compare(stopCount:Int,fetch:(Boolean)->List<NativeRoute>):List<NativeRoute> {
        val routes=mutableListOf<NativeRoute>()
        fun add(candidates:List<NativeRoute>) {
            for(route in candidates) {
                if(routes.size>=3)break
                if(routes.none { samePath(it,route) })routes.add(route)
            }
        }
        add(fetch(false))
        if(stopCount==2 && routes.size==1 && !Thread.currentThread().isInterrupted) {
            try { add(fetch(true)) }
            catch(e:InterruptedException) { throw e }
            catch(_:Exception) { /* The validated first route remains available. */ }
        }
        return routes
    }

    private fun samePath(a:NativeRoute,b:NativeRoute):Boolean {
        if(a.path==b.path)return true
        val ad=a.guidance?.distances?:return false
        val bd=b.guidance?.distances?:return false
        if(abs(ad.last()-bd.last())>max(50.0,ad.last()*0.01))return false
        // Compare positions along both shapes, independent of the number of encoded vertices.
        fun at(path:List<RoadPoint>,d:DoubleArray,fraction:Double):RoadPoint {
            val offset=d.last()*fraction
            val index=d.binarySearch(offset)
            if(index>=0)return path[index]
            val i=-index-1
            val t=(offset-d[i-1])/(d[i]-d[i-1])
            val p=path[i-1]
            val q=path[i]
            return RoadPoint(p.lat+t*(q.lat-p.lat),p.lon+t*(q.lon-p.lon))
        }
        val samples=(ad.last()/100).toInt().coerceIn(32,3000)
        return (1 until samples).all { i ->
            val f=i.toDouble()/samples
            at(a.path,ad,f).metersTo(at(b.path,bd,f))<60
        }
    }

    fun request(endpoint:String,stops:List<TripStop>,truck:NativeTruckProfile,heading:Double?=null):List<NativeRoute> {
        val raw=post(URL(endpoint),body(stops,truck,heading))?:return emptyList()
        return parse(raw,stops,truck,System.currentTimeMillis())
    }

    private var lastRequest:Long?=null
    @Synchronized fun post(url:URL,body:JSONObject):String? {
        val bytes=body.toString().toByteArray()
        require(url.protocol=="https" && url.userInfo==null)
        if(Thread.currentThread().isInterrupted)throw InterruptedException()
        lastRequest?.let {
            val remaining=1_000_000_000L-(System.nanoTime()-it)
            if(remaining>0)java.util.concurrent.TimeUnit.NANOSECONDS.sleep(remaining)
        }
        lastRequest=System.nanoTime()
        val conn=url.openConnection() as HttpsURLConnection
        return try {
            conn.requestMethod="POST"
            conn.doOutput=true
            conn.instanceFollowRedirects=false
            conn.connectTimeout=10000
            conn.readTimeout=20000
            conn.setRequestProperty("Content-Type","application/json")
            conn.setRequestProperty("User-Agent","GPS-Caminhoneiro-Seguro/1.9.1 (https://github.com/wian27/gps-caminhoneiro-seguro)")
            conn.setRequestProperty("X-Client-Id","gps-caminhoneiro-seguro-nativepreview")
            conn.setRequestProperty("Referer","https://github.com/wian27/gps-caminhoneiro-seguro")
            conn.setFixedLengthStreamingMode(bytes.size)
            conn.outputStream.use { it.write(bytes) }
            when(conn.responseCode) {
                400,404,422 -> return null
                200 -> Unit
                else -> throw java.io.IOException("Roteador indisponível")
            }
            conn.inputStream.bufferedReader().use { reader ->
                val buffer=CharArray(8192)
                val text=StringBuilder()
                while(true) {
                    val n=reader.read(buffer)
                    if(n<0)break
                    require(text.length+n<=8_000_000)
                    text.append(buffer,0,n)
                }
                text.toString()
            }
        } finally { conn.disconnect() }
    }
}
