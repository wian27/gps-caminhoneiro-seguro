package com.gpscaminhoneiroseguro

/** Aviso transitório para a interface: não é uma nova decisão de navegação. */
data class NativeRoadAlertCard(val id:String,val title:String,val detail:String,val shownAtMs:Long,val critical:Boolean=false) {
    fun activeAt(nowMs:Long):Boolean = nowMs-shownAtMs in 0L until 10000L

    companion object {
        fun choose(current:NativeRoadAlertCard?,next:NativeRoadAlertCard,nowMs:Long):NativeRoadAlertCard {
            if(current!=null && current.activeAt(nowMs)) {
                if(current.id==next.id && current.detail==next.detail) return current
                if(current.critical&&!next.critical) return current
            }
            return next
        }
    }
}
