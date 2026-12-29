package com.gpscaminhoneiroseguro

/** A shared or ambiguous segment cannot uniquely identify a different route. */
internal object RoutePreviewTap {
    fun pick(selected:Int,count:Int,activeHit:Boolean,indices:List<Int>):Int? {
        if(activeHit || count<2 || selected !in 0 until count)return null
        return indices.distinct().singleOrNull()?.takeIf { it in 0 until count && it!=selected }
    }
}
