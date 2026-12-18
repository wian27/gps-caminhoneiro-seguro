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

internal fun catalogFailure(code:String?,timeout:Boolean):String = when {
    timeout || code=="DEADLINE_EXCEEDED" -> "O servidor demorou para responder."
    code=="PERMISSION_DENIED" -> "O servidor negou acesso ao catálogo."
    code=="UNAUTHENTICATED" -> "Entre na sua conta e tente novamente."
    code=="UNAVAILABLE" -> "Servidor indisponível. Verifique a conexão e tente novamente."
    code=="RESOURCE_EXHAUSTED" -> "Limite de consultas atingido. Tente mais tarde."
    code!=null -> "Falha na consulta ($code)."
    else -> "A consulta não foi concluída."
}
