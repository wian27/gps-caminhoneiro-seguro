package com.gpscaminhoneiroseguro

/** One start prompt per trip; after that only increasing proximity stages. */
internal data class ManeuverNotice(val point:RoadPoint,val destination:RoadPoint,val type:Int,val stage:Int,
                                   val plan:Any,val leg:Int,val index:Int)

internal class ManeuverVoiceGate {
    private var started=false
    private val spoken=mutableListOf<ManeuverNotice>()

    private fun same(a:ManeuverNotice,b:ManeuverNotice)=if(a.plan===b.plan)
        a.leg==b.leg && a.index==b.index
    else a.type==b.type && a.point.metersTo(b.point)<=30 && a.destination.metersTo(b.destination)<=150
    fun candidate(point:RoadPoint,destination:RoadPoint,type:Int,meters:Double,
                  plan:Any,leg:Int,index:Int):ManeuverNotice? {
        if(!meters.isFinite() || meters<0)return null
        val stage=when {
            meters<=100 -> 3
            meters<=500 -> 2
            meters<=1500 -> 1
            !started -> 0
            else -> return null
        }
        val notice=ManeuverNotice(point,destination,type,stage,plan,leg,index)
        return notice.takeUnless { spoken.any { old -> same(old,it) && old.stage>=it.stage } }
    }
    fun accept(notice:ManeuverNotice) {
        started=true
        spoken.removeAll { same(it,notice) && it.stage<=notice.stage }
        spoken.add(notice)
    }
}

enum class PoliceBaseNotice(val label:String) {
    OFF("Desativado"), FIVE("5 km antes"), TEN("10 km antes"), BOTH("10 e 5 km antes");
    internal fun stage(meters:Double):Int? {
        if(!meters.isFinite() || meters<=0 || this==OFF)return null
        return when {
            meters<=5000 && this in setOf(FIVE,BOTH) -> 2
            meters<=10000 && this in setOf(TEN,BOTH) -> 1
            else -> null
        }
    }
    companion object {
        fun fromStored(value:String?)=entries.firstOrNull { it.name==value }?:BOTH
    }
}

/** Fixed bases only. A catalog refresh or reroute cannot re-arm an announced approach. */
internal class PoliceBaseVoiceGate {
    private data class Heard(val point:RoadPoint,val stage:Int)
    private val heard=mutableListOf<Heard>()
    fun allowed(point:RoadPoint,stage:Int)=heard.none { it.point.metersTo(point)<=150 && it.stage>=stage }
    fun accept(point:RoadPoint,stage:Int) {
        heard.removeAll { it.point.metersTo(point)<=150 && it.stage<=stage }
        heard.add(Heard(point,stage))
    }
}
