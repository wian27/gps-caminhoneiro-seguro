package com.gpscaminhoneiroseguro

import java.net.URI
import java.net.URLDecoder
import javax.net.ssl.HttpsURLConnection

/** Apenas coordenadas explícitas do destino. @lat,lng representa a câmera do mapa. */
internal object SharedMapPoint {
    private const val number = "-?[0-9]{1,3}(?:[.][0-9]+)?"
    private val pair = Regex("""($number)\s*,\s*($number)(?:\s*\([^()]*\))?""")
    private val pin = Regex("""!3d($number)!4d($number)(?=!|/|$)""")
    private fun point(value:String):RoadPoint? {
        val m=pair.matchEntire(value.trim()) ?: return null
        val lat=m.groupValues[1].toDouble()
        val lon=m.groupValues[2].toDouble()
        return if(lat in -34.0..6.0 && lon in -74.0..-28.0) RoadPoint(lat,lon) else null
    }
    private fun decode(s:String)=URLDecoder.decode(s,"UTF-8")
    private fun param(query:String,key:String):String? {
        val entries=query.split('&').filter { it.substringBefore('=')==key }
        if(entries.isEmpty())return null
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
    fun resolve(text:String,next:(URI)->String? = ::redirect):RoadPoint? {
        if(text.length>8192)return null
        point(text)?.let { return it }
        val links=Regex("""(?:https://|geo:)[^\s<>"]+""").findAll(text).toList()
        val link=links.singleOrNull()?.value ?: return null
        if(link.startsWith("geo:")) {
            val geo=link.removePrefix("geo:")
            return point(param(geo.substringAfter('?',""),"q") ?: geo.substringBefore('?').substringBefore(';'))
        }
        var uri=URI(link)
        repeat(4) {
            if(uri.scheme!="https" || uri.rawUserInfo!=null || uri.port != -1)return null
            val host=uri.host ?: return null
            val path=uri.path ?: return null
            if(host=="maps.app.goo.gl" || (host=="goo.gl" && path.startsWith("/maps/"))) {
                val location=next(uri) ?: return null
                if(location.length>16384)return null
                uri=uri.resolve(location)
            } else {
                if(host !in setOf("maps.google.com","maps.google.com.br") &&
                    !(host in setOf("google.com","www.google.com","google.com.br","www.google.com.br") &&
                    (path=="/maps" || path.startsWith("/maps/"))))return null
                val query=uri.rawQuery.orEmpty()
                for(key in listOf("destination","daddr","query","q")) {
                    val value=param(query,key) ?: continue
                    return point(value)
                }
                if(path.startsWith("/maps/dir/")) {
                    val last=path.substringAfter("/maps/dir/").split('/').takeWhile { !it.startsWith("@") && !it.startsWith("data=") }
                    return if(last.size>=2)point(last.last()) else null
                }
                val m=pin.findAll(path).singleOrNull()
                if(m!=null)return point(m.groupValues[1]+","+m.groupValues[2])
                for(prefix in listOf("/maps/place/","/maps/search/")) {
                    if(path.startsWith(prefix))return point(path.substringAfter(prefix).substringBefore('/').replace('+',' '))
                }
                return null
            }
        }
        return null
    }
}
