package com.gpscaminhoneiroseguro

internal const val CATALOG_PAGE_SIZE=500

/** Partial results keep the incomplete-restrictions warning visible until the final confirmed page. */
internal class CatalogPages<T> {
    val documents=mutableListOf<T>()
    var complete=false
        private set

    fun fullSnapshot(rows:List<T>,confirmed:Boolean) {
        documents.addAll(rows)
        complete=confirmed
    }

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

/** Never let an interrupted page drop known points or an older request undo a newer edit. */
internal class CatalogMemory<T> {
    private val entries=mutableMapOf<String,Pair<Long,Map<String,T>>>()
    @Synchronized fun insert(source:String,id:String,value:T,confirmedAt:Long) {
        val previous=entries[source]
        val rows=previous?.second.orEmpty()
        // The listener may already have delivered the record with a server timestamp.
        if(id !in rows)entries[source]=maxOf(previous?.first?:0L,confirmedAt) to (rows+(id to value))
    }
    @Synchronized fun merge(source:String,rows:Map<String,T>,complete:Boolean,started:Long):Map<String,T> {
        val previous=entries[source]
        if(previous!=null && previous.first>started)return previous.second
        val result=if(complete)rows.toMap() else previous?.second.orEmpty()+rows
        entries[source]=started to result
        return result
    }
}
