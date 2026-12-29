package com.gpscaminhoneiroseguro

import java.net.URL
import javax.net.ssl.HttpsURLConnection
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.*

internal data class TruckTurn(val index:Int,val instruction:String,val type:Int=0,val exitNumber:Int?=null,
    val roadRefs:Set<String> = emptySet(), val namedRoad:Boolean=false)
internal data class TruckLeg(val from:Int,val to:Int,val turns:List<TruckTurn>,val hasToll:Boolean=false)
internal data class TruckPlan(
    val profile:NativeTruckProfile, val legs:List<TruckLeg>, val distances:DoubleArray,
    val created:Long, val timed:Boolean, val roads:List<String> = emptyList(),
    val language:RouteLanguage=RouteLanguage.PT, val shortestQuery:Boolean=false
)

internal fun RoadPoint.metersTo(p:RoadPoint)=NativeCommunityGeo.distanceKm(lat,lon,p.lat,p.lon)*1000

/** The only online routing contract accepted by the native app. All sizes in m and masses in t. */
internal object TruckRouting {
    fun body(stops:List<TripStop>,truck:NativeTruckProfile,heading:Double?=null,shortest:Boolean=false,
             language:RouteLanguage=RouteLanguage.PT):JSONObject {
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
        val request=truckOptions(truck).put("language",language.tag)
        if(shortest)request.getJSONObject("costing_options").getJSONObject("truck").put("shortest",true)
        return request.put("locations",points).put("shape_format","polyline6")
            .put("alternates",if(stops.size==2)2 else 0)
    }

    fun truckOptions(truck:NativeTruckProfile):JSONObject {
        require(truck.routingProblem()==null)
        val options=JSONObject().put("height",truck.routingHeight).put("width",truck.width)
            .put("weight",truck.weight).put("length",truck.length)
            .put("axle_count",truck.axles).put("hazmat",truck.hazardous).put("top_speed",truck.speed)
            .put("exclude_unpaved",truck.avoidDirt).put("use_truck_route",0.8)
            .put("low_class_factor",2.0).put("use_living_streets",0.0).put("use_tracks",0.0)
            .put("hgv_no_access_penalty",43200)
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

    fun parse(raw:String,stops:List<TripStop>,profile:NativeTruckProfile,now:Long,
              language:RouteLanguage=RouteLanguage.PT,shortestQuery:Boolean=false):List<NativeRoute> {
        require(profile.routingProblem()==null && stops.size in 2..12)
        val root=JSONObject(raw)
        if(root.has("error"))return emptyList()
        val options=mutableListOf(root)
        root.optJSONArray("alternates")?.let { a ->
            for(i in 0 until a.length())a.optJSONObject(i)?.let { options.add(it) }
        }
        return options.mapNotNull { option ->
            runCatching {
                val trip=option.getJSONObject("trip")
                require(trip.getInt("status")==0 && trip.getString("units")=="kilometers")
                require(trip.getString("language").substringBefore("-")==language.locale.language)
                // Warnings can indicate clamped vehicle parameters or relaxed restrictions.
                val caution=if(listOf(root,option,trip).any { (it.optJSONArray("warnings")?.length()?:0)>0 })
                    "Aviso do roteador. Confira os limites da via e as medidas do caminhão." else null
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
                        val label=ManeuverText.read(move,language)
                        val names=move.optJSONArray("street_names")?.let { rows ->
                            List(rows.length()) { rows.optString(it) }.filter { it.isNotBlank() }
                        }.orEmpty()
                        val refs=roadRefs(names)
                        refs.firstOrNull()?.let { road ->
                            roads[road]=(roads[road]?:0.0)+move.optDouble("length",0.0)
                        }
                        TruckTurn(base+from,label,move.optInt("type",0),
                            move.optInt("roundabout_exit_count").takeIf { it>0 },refs,names.isNotEmpty())
                    }
                    require(turns.last().index==path.lastIndex && turns.zipWithNext().all { (a,b)->a.index<b.index })
                    TruckLeg(base,path.lastIndex,turns,leg.optJSONObject("summary")?.optBoolean("has_toll")==true)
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
                    roads.keys.filter { it in major },language,shortestQuery)
                NativeRoute(stops,path,meters,summary.getDouble("time"),"Valhalla • ${profile.kind}",plan,caution)
            }.getOrNull()
        }
    }

    // Normalize aliases such as SP-320, SP 320 and sp320, retaining only Brazilian road refs.
    private val highway=Regex("""\b(BR|AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)[ -]*(\d{2,4})\b""",RegexOption.IGNORE_CASE)
    internal fun roadRefs(names:List<String>):Set<String> = names.flatMap { name ->
        highway.findAll(name).map { match ->
            match.groupValues[1].uppercase(java.util.Locale.ROOT)+"-"+match.groupValues[2]
        }.toList()
    }.toSet()

    // Only the explicit trip preview compares routes. Rerouting keeps the original heading and one request.
    fun preview(endpoint:String,stops:List<TripStop>,truck:NativeTruckProfile,language:RouteLanguage):List<NativeRoute> =
        CurveFilter.advise(compare { shortest ->
            val raw=post(URL(endpoint),body(stops,truck,shortest=shortest,language=language))?:return@compare emptyList()
            parse(raw,stops,truck,System.currentTimeMillis(),language,shortestQuery=shortest)
        })

    // Always ask for both costs, including trips with intermediate stops. Preserve every
    // distinct validated geometry, even if two adjacent roads have the same distance.
    fun compare(fetch:(Boolean)->List<NativeRoute>):List<NativeRoute> {
        val candidates=mutableListOf<NativeRoute>()
        var failure:Exception?=null
        for(shortest in listOf(false,true)) {
            if(Thread.currentThread().isInterrupted)throw InterruptedException()
            try {
                candidates.addAll(fetch(shortest))
            } catch(e:InterruptedException) {
                throw e
            } catch(e:java.util.concurrent.CancellationException) {
                throw e
            } catch(e:Exception) {
                failure=e
                if(e is RateLimited)break
            }
        }
        if(candidates.isEmpty())failure?.let { throw it }
        return rank(candidates)
    }

    private fun rank(routes:List<NativeRoute>)=routes
        .sortedWith(compareBy<NativeRoute> { it.meters }.thenBy { it.seconds?:Double.POSITIVE_INFINITY })
        .distinctBy { it.path }

    private class RateLimited:java.io.IOException("Limite de consultas atingido")

    fun request(endpoint:String,stops:List<TripStop>,truck:NativeTruckProfile,heading:Double?=null,
                language:RouteLanguage=RouteLanguage.PT):List<NativeRoute> {
        val raw=post(URL(endpoint),body(stops,truck,heading,language=language))?:return emptyList()
        return CurveFilter.advise(rank(parse(raw,stops,truck,System.currentTimeMillis(),language)))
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
            conn.setRequestProperty("User-Agent","GPS-Caminhoneiro-Seguro/1.12.0 (https://github.com/wian27/gps-caminhoneiro-seguro)")
            conn.setRequestProperty("X-Client-Id","gps-caminhoneiro-seguro-nativepreview")
            conn.setRequestProperty("Referer","https://github.com/wian27/gps-caminhoneiro-seguro")
            conn.setFixedLengthStreamingMode(bytes.size)
            conn.outputStream.use { it.write(bytes) }
            when(conn.responseCode) {
                400,404,422 -> return null
                429 -> throw RateLimited()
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
