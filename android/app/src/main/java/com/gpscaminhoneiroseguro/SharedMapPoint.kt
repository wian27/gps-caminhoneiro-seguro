package com.gpscaminhoneiroseguro

import java.net.URI
import java.net.URLDecoder
import javax.net.ssl.HttpsURLConnection

internal sealed interface SharedTarget {
    data class Coordinates(val point:RoadPoint):SharedTarget
    data class Address(val query:String):SharedTarget
}

/** Null origin means the device's current location. No external route geometry or vehicle settings. */
internal data class SharedMapRoute(val origin:SharedTarget?,val stops:List<SharedTarget>,val destination:SharedTarget)

/** Import only explicit locations. In particular, @lat,lng is the map camera, not a pin. */
internal object SharedMapPoint {
    private const val number = "-?[0-9]{1,3}(?:[.][0-9]+)?"
    private val pair = Regex("""($number)\s*,\s*($number)(?:\s*\([^()]*\))?""")
    private val pin = Regex("""!3d($number)!4d($number)(?=!|/|$)""")
    private val linkPattern=Regex("""(?:https://|geo:|waze://|google\.navigation:)[^\s<>"]+""",RegexOption.IGNORE_CASE)
    private val googleHosts=setOf("maps.google.com","maps.google.com.br","google.com","www.google.com","google.com.br","www.google.com.br")
    private val wazeHosts=setOf("waze.com","www.waze.com","ul.waze.com")
    private fun point(value:String):RoadPoint? {
        val m=pair.matchEntire(value.trim()) ?: return null
        val lat=m.groupValues[1].toDouble()
        val lon=m.groupValues[2].toDouble()
        return if(lat in -34.0..6.0 && lon in -74.0..-28.0) RoadPoint(lat,lon) else null
    }
    private fun target(value:String):SharedTarget? {
        val v=value.trim()
        if(pair.matches(v))return point(v)?.let { SharedTarget.Coordinates(it) }
        // Do not geocode malformed coordinates, nested URLs, camera state, or arbitrary payloads.
        if(v.length !in 2..200 || v.none { it.isLetter() } || v.any { it.isISOControl() } ||
            v.contains("://") || v.startsWith('@') || v.startsWith("data=") || v.contains('|'))return null
        return SharedTarget.Address(v)
    }
    private fun decode(s:String)=URLDecoder.decode(s,"UTF-8")
    private fun param(query:String,key:String):String? {
        val entries=query.split('&').filter { it.substringBefore('=')==key }
        if(entries.isEmpty())return null
        require(entries.size==1)
        return decode(entries.single().substringAfter('=',""))
    }
    private fun redirect(uri:URI):String? {
        val c=uri.toURL().openConnection() as HttpsURLConnection
        return try {
            c.instanceFollowRedirects=false
            c.connectTimeout=4500
            c.readTimeout=4500
            c.useCaches=false
            if(c.responseCode in 301..308)c.getHeaderField("Location") else null
        } finally { c.disconnect() }
    }
    private fun destination(value:String)=target(value)?.let { SharedMapRoute(null,emptyList(),it) }
    private fun wazeDestination(query:String):SharedMapRoute? {
        val ll=param(query,"ll")
        return if(ll!=null)point(ll)?.let { SharedMapRoute(null,emptyList(),SharedTarget.Coordinates(it)) }
        else param(query,"q")?.let(::destination)
    }
    private fun current(value:String)=value.isBlank() || NativeCityIndex.normalize(value) in
        setOf("my location","current location","minha localizacao","meu local","gps")
    private fun route(from:String?,stops:List<String>,to:String):SharedMapRoute? {
        val origin=from?.takeUnless(::current)?.let { target(it)?:return null }
        if(stops.size>TripItinerary.MAX_STOPS || stops.any { it.isBlank() })return null
        return SharedMapRoute(origin,stops.map { target(it)?:return null },target(to)?:return null)
    }
    // Keep the original coordinate-only API for existing callers and regression tests.
    fun resolve(text:String,next:(URI)->String? = ::redirect):RoadPoint? =
        (resolveRoute(text,next)?.destination as? SharedTarget.Coordinates)?.point

    fun resolveRoute(text:String,next:(URI)->String? = ::redirect):SharedMapRoute? =
        runCatching { parse(text.trim(),next) }.getOrNull()

    private fun parse(text:String,next:(URI)->String?):SharedMapRoute? {
        if(text.length>8192 || text.isBlank())return null
        val links=linkPattern.findAll(text).toList()
        if(links.isEmpty())return destination(text)
        val link=links.singleOrNull()?.value ?: return null
        if(link.startsWith("geo:",true)) {
            val geo=link.substringAfter(':')
            val q=param(geo.substringAfter('?',"") ,"q")
            return if(q!=null)destination(q) else point(geo.substringBefore('?').substringBefore(';'))?.let {
                SharedMapRoute(null,emptyList(),SharedTarget.Coordinates(it))
            }
        }
        if(link.startsWith("google.navigation:",true)) {
            return param(link.substringAfter(':'),"q")?.let(::destination)
        }
        if(link.startsWith("waze://",true)) {
            val query=link.substringAfter('?',"")
            return wazeDestination(query)
        }
        var uri=URI(link)
        repeat(5) {
            if(uri.scheme!="https" || uri.rawUserInfo!=null || uri.port != -1)return null
            val host=uri.host?.lowercase(java.util.Locale.ROOT) ?: return null
            val path=uri.path ?: return null
            val query=uri.rawQuery.orEmpty()
            if(host=="maps.app.goo.gl" || (host=="goo.gl" && path.startsWith("/maps/"))) {
                if(it==4)return null
                val location=next(uri) ?: return null
                if(location.length>16384)return null
                uri=uri.resolve(location)
            } else if(host in wazeHosts && (path=="/ul" || path.startsWith("/ul/"))) {
                if(param(query,"ll")!=null || param(query,"q")!=null)return wazeDestination(query)
                // An opaque Waze share may redirect to an explicit location. Never follow to an arbitrary host.
                if(it==4 || path=="/ul" || path=="/ul/")return null
                val location=next(uri)?:return null
                if(location.length>16384)return null
                uri=uri.resolve(location)
            } else if(host=="wian27.github.io" && path.trimEnd('/')=="/gps-caminhoneiro-seguro") {
                val to=param(query,"destino")?:return null
                return route(param(query,"origem"),emptyList(),to)
            } else {
                if(host !in googleHosts || (host !in setOf("maps.google.com","maps.google.com.br") &&
                        path!="/maps" && !path.startsWith("/maps/")))return null
                val to=param(query,"destination")?:param(query,"daddr")
                if(to!=null) {
                    val from=param(query,"origin")?:param(query,"saddr")
                    val via=param(query,"waypoints")?.split('|').orEmpty()
                    if(param(query,"origin_place_id")!=null && from.isNullOrBlank())return null
                    val viaIds=param(query,"waypoint_place_ids")?.split('|')
                    if(viaIds!=null && viaIds.size!=via.size)return null
                    return route(from,via,to)
                }
                if(param(query,"origin")!=null || param(query,"saddr")!=null || param(query,"waypoints")!=null)return null
                if(path.startsWith("/maps/dir/")) {
                    val parts=uri.rawPath.substringAfter("/maps/dir/").split('/')
                        .takeWhile { segment -> !segment.startsWith("@") && !segment.startsWith("data=") }
                        .dropLastWhile { segment -> segment.isBlank() }
                    if(parts.size<2)return null
                    return route(decode(parts.first()),parts.drop(1).dropLast(1).map(::decode),decode(parts.last()))
                }
                val pins=pin.findAll(path).toList()
                // A single explicit place pin is stronger than a textual name
                // supplied alongside it. Never interpret the camera (@) as a pin.
                if(path.startsWith("/maps/place/") && pins.size==1)
                    return destination(pins[0].groupValues[1]+","+pins[0].groupValues[2])
                for(key in listOf("query","q"))param(query,key)?.let { v->return destination(v) }
                if(pins.size==1)return destination(pins[0].groupValues[1]+","+pins[0].groupValues[2])
                if(pins.size>1)return null
                for(prefix in listOf("/maps/place/","/maps/search/")) {
                    if(path.startsWith(prefix))return destination(decode(uri.rawPath.substringAfter(prefix).substringBefore('/')))
                }
                return null
            }
        }
        return null
    }
}
