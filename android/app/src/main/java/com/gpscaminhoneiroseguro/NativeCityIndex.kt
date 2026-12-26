package com.gpscaminhoneiroseguro

import java.text.Normalizer
import java.util.Locale

object NativeCityIndex {
    data class City(val code:String,val name:String,val uf:String) {
        val normalizedName by lazy(LazyThreadSafetyMode.NONE) { normalize(name) }
        val normalizedLabel by lazy(LazyThreadSafetyMode.NONE) { normalize(toString()) }
        override fun toString() = "$name - $uf"
    }
    fun normalize(value:String):String = Normalizer.normalize(value,Normalizer.Form.NFD)
        .replace(Regex("\\p{M}+"),"").lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]+")," ").trim()
    // A completed local search is required. Never query Google while typing or on a local failure.
    fun shouldConsultPlaces(submitted:Boolean,query:String,localCount:Int,enabled:Boolean)=
        submitted && enabled && localCount==0 && normalize(query).length>=3 && query.trim().length<=200

    fun matchesPoint(tokens:List<String>,text:String):Boolean {
        val words=normalize(text).split(" ")
        return tokens.isNotEmpty() && tokens.all { token -> words.any { it.startsWith(token) } }
    }

    fun search(cities:List<City>,query:String,limit:Int=25):List<City> {
        val q=normalize(query)
        if(q.length<2) return emptyList()
        return cities.mapNotNull { c ->
            val name=c.normalizedName; val full=c.normalizedLabel
            val rank=when {
                q==name||q==full -> 0
                full.startsWith(q) -> 1
                q.split(" ").all { token -> full.split(" ").any { it.startsWith(token) } } -> 2
                else -> return@mapNotNull null
            }
            c to rank
        }.sortedWith(compareBy<Pair<City,Int>> { it.second }.thenBy { it.first.normalizedName }.thenBy { it.first.uf })
            .take(limit.coerceIn(1,100)).map { it.first }
    }
}
