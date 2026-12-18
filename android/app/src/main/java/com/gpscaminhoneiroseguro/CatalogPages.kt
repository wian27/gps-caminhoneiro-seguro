package com.gpscaminhoneiroseguro

internal const val CATALOG_PAGE_SIZE=500

/** Keep partial results for map display, but only a confirmed final page permits guidance. */
internal class CatalogPages<T> {
    val documents=mutableListOf<T>()
    var complete=false
        private set

    fun append(rows:List<T>,confirmed:Boolean):Boolean {
        documents.addAll(rows)
        complete=confirmed && rows.size<CATALOG_PAGE_SIZE
        return confirmed && !complete
    }
}
