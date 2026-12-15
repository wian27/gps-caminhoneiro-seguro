package com.gpscaminhoneiroseguro

import java.text.Normalizer
import java.util.Locale

object NativeCityIndex {
    data class City(val code:String,val name:String,val uf:String) {
        override fun toString() = "$name - $uf"
    }
    fun normalize(value:String):String = Normalizer.normalize(value,Normalizer.Form.NFD)
        .replace(Regex("\\p{M}+"),"").lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]+")," ").trim()
    fun search(cities:List<City>,query:String,limit:Int=25):List<City> {
        val q=normalize(query)
        if(q.length<2) return emptyList()
        return cities.mapNotNull { c ->
            val name=normalize(c.name); val full=normalize(c.toString())
            val rank=when {
                q==name||q==full -> 0
                full.startsWith(q) -> 1
                q.split(" ").all { token -> full.split(" ").any { it.startsWith(token) } } -> 2
                else -> return@mapNotNull null
            }
            c to rank
        }.sortedWith(compareBy<Pair<City,Int>> { it.second }.thenBy { normalize(it.first.name) }.thenBy { it.first.uf })
            .take(limit.coerceIn(1,100)).map { it.first }
    }
}
