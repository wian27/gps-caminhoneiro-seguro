package com.gpscaminhoneiroseguro

import kotlin.math.*

internal data class TruckFix(val point:RoadPoint,val heading:Double?,val speed:Double,
                            val accuracy:Double,val time:Long)
internal data class TruckUpdate(val text:String,val voice:String?=null,
                                val reroute:Boolean=false,val arrived:Boolean=false,val panel:TruckPanelData?=null,
                                val notice:ManeuverNotice?=null)

/** Distances refer to the continuous polyline, but matching never crosses a pending stop. */
internal class TruckNavigator(val route:NativeRoute,originTime:Long?=null,
                            private val voiceGate:ManeuverVoiceGate=ManeuverVoiceGate()) {
    private val token=Any()
    private val plan=requireNotNull(route.guidance)
    private val lang=plan.language
    private val along=plan.distances
    private var legIndex=0
    var cursor:RouteCursor?=null
        private set
    private val progress get()=cursor?.meters?:0.0
    private var lastTime=-1L
    private var matchedAt=originTime?:-1L
    private var stationaryAllowed=true
    private var anchor=route.path.first()
    var course=route.courseFrom(0)
        private set
    private var misses=0
    fun confirmVoice(update:TruckUpdate) {
        if(update.voice!=null)update.notice?.let(voiceGate::accept)
    }
    private var finished=false
    fun remaining(point:RoadPoint)=listOf(TripStop(lang.myLocation,point))+route.stops.drop(legIndex+1)

    private val leftMeters get()=max(0.0,along.last()-progress)
    private val leftSeconds get()=requireNotNull(route.seconds)*leftMeters/along.last()

    fun estimate(now:Long):TripEstimate {
        if(finished)return TripEstimate(0.0,0.0,TripEstimate.State.ARRIVED)
        if(lastTime<0 || matchedAt<0)return TripEstimate(route.meters,route.seconds,TripEstimate.State.TOTAL)
        val live=lastTime==matchedAt && now-matchedAt in 0..5000
        return TripEstimate(leftMeters,leftSeconds,if(live)TripEstimate.State.LIVE else TripEstimate.State.LAST)
    }

    private data class Match(val distance:Double,val position:Double)
    fun update(f:TruckFix,now:Long):TruckUpdate {
        if(finished)return TruckUpdate(lang.text("Destino alcançado","Destination reached","Destino alcanzado"),arrived=true)
        fun pause(text:String):TruckUpdate {
            misses=0
            return TruckUpdate(text)
        }
        if(now-f.time !in 0..5000 || f.time<=lastTime || f.accuracy !in 0.1..20.0)
            return pause(lang.text("Aguardando GPS preciso","Waiting for accurate GPS","Esperando una señal GPS precisa"))
        if(f.time-lastTime>6000)misses=0
        lastTime=f.time
        val leg=plan.legs[legIndex]
        val stopped=f.speed>=0.0 && f.speed<1.5
        // Only the first acquisition can search the entire pending leg. A reroute
        // already has a known origin and must keep the normal continuity checks.
        val joining=cursor==null && matchedAt<0
        val gap=if(matchedAt<0)0L else (f.time-matchedAt).coerceIn(0,30000)
        val ahead=progress+max(125.0,45.0*gap/1000+50)
        val end=along[leg.to]
        // Preserve arrival when the last few metres are covered at walking speed.
        val approaching=!stopped || (stationaryAllowed && progress>along[leg.from] && end-progress<=50.0)
        if(!joining && approaching && end<=ahead && route.path[leg.to].metersTo(f.point)<=20 &&
            (end-progress<=max(50.0,45.0*gap/1000+25))) {
            val name=route.stops[legIndex+1].label
            finished=legIndex==plan.legs.lastIndex
            if(!finished)legIndex++
            stationaryAllowed=true
            cursor=RouteCursor.at(route,end)
            anchor=route.path[leg.to]
            if(!finished)course=route.courseFrom(leg.to)
            misses=0
            matchedAt=f.time
            val text=if(finished)lang.text("Chegada ao ponto de destino • $name","Destination reached • $name","Ha llegado al destino • $name") else lang.text("Parada alcançada • $name","Stop reached • $name","Ha llegado a la parada • $name")
            return TruckUpdate(text,text,arrived=finished)
        }
        // Only use the known start or last matched position. A stopped fix cannot
        // advance progress, cross a turn or match a different nearby road.
        if(stopped && (!joining || !stationaryAllowed)) {
            if(!stationaryAllowed || f.point.metersTo(anchor)>max(15.0,f.accuracy))
                return pause(lang.text("Aguardando posição na rota","Waiting for location on route","Esperando ubicación en la ruta"))
            misses=0
            matchedAt=f.time
            return guidance(leg)
        }
        if(!stopped)stationaryAllowed=false
        if(!stopped && (f.speed !in 1.5..55.0 || f.heading==null || f.heading !in 0.0..360.0))
            return pause(lang.text("Aguardando movimento e direção do GPS","Waiting for GPS movement and heading","Esperando movimiento y rumbo del GPS"))
        val scale=111320*cos(f.point.lat*PI/180)
        val upper=if(joining)end else ahead
        val lower=along.binarySearch(progress-40).let { if(it<0)-it-2 else it }
        val candidates=ArrayList<Match>()
        var nearest=Double.POSITIVE_INFINITY
        for(i in max(leg.from,lower) until leg.to) {
            if(along[i]>upper)break
            val a=route.path[i];val b=route.path[i+1]
            // Skip distant segments without trigonometry or allocations during acquisition.
            if(f.point.lat !in min(a.lat,b.lat)-0.0005..max(a.lat,b.lat)+0.0005)continue
            val dx=(b.lon-a.lon)*scale;val dy=(b.lat-a.lat)*111320
            val squared=dx*dx+dy*dy
            if(squared<0.01)continue
            val x=(f.point.lon-a.lon)*scale;val y=(f.point.lat-a.lat)*111320
            val t=((x*dx+y*dy)/squared).coerceIn(0.0,1.0)
            val d=hypot(x-dx*t,y-dy*t)
            val position=along[i]+(along[i+1]-along[i])*t
            if(position in progress-40..upper)nearest=min(nearest,d)
            val tolerance=if(joining)max(12.0,f.accuracy) else max(15.0,1.5*f.accuracy)
            if(d>tolerance || position !in progress-25..upper)continue
            if(stopped || abs((atan2(dx,dy)*180/PI-requireNotNull(f.heading)+900)%360-180)<=50)
                candidates.add(Match(d,position))
        }
        val best=candidates.minByOrNull { it.distance }
        if(best==null) {
            if(stopped)return pause(lang.text("Aguardando posição na rota","Waiting for location on route","Esperando ubicación en la ruta"))
            if(nearest<=45)return pause(lang.text("Sentido ou posição incertos • orientação suspensa","Uncertain heading or location • guidance paused","Rumbo o posición inciertos • guía en pausa"))
            misses++
            return TruckUpdate(lang.text("Fora do trajeto • orientação suspensa","Off route • guidance paused","Fuera de ruta • guía en pausa"),reroute=misses>=3)
        }
        if(candidates.any { abs(it.position-best.position)>40 && it.distance<=best.distance+f.accuracy })
            return pause(lang.text("Traçados próximos • aguardando confirmação pelo GPS","Nearby roads • waiting for GPS confirmation","Vías cercanas • esperando confirmación del GPS"))
        misses=0
        // With no bearing at a junction we cannot know which turn has just been made.
        if(stopped && best.position>15 && leg.turns.dropLast(1).any { abs(along[it.index]-best.position)<=f.accuracy })
            return pause(lang.text("Aguardando direção do GPS","Waiting for GPS heading","Esperando rumbo del GPS"))
        if(cursor==null || best.position>progress)cursor=RouteCursor.at(route,best.position)
        matchedAt=f.time
        stationaryAllowed=true
        anchor=f.point
        course=if(stopped)route.courseFrom(requireNotNull(cursor).segment) else f.heading?.toFloat()
        return guidance(leg)
    }

    private fun guidance(leg:TruckLeg):TruckUpdate {
        val turn=leg.turns.firstOrNull { along[it.index]>progress+2 }?:leg.turns.last()
        val distance=max(0.0,along[turn.index]-progress)
        val notice=voiceGate.candidate(route.path[turn.index],route.stops[legIndex+1].point,turn.type,distance,token,legIndex,turn.index)
        val target=if(turn==leg.turns.last()) {
            if(legIndex==plan.legs.lastIndex)lang.text("Ponto de destino","Destination","Destino") else lang.text("Próxima parada","Next stop","Próxima parada")
        } else turn.instruction
        val prompt=if(distance<5)target else lang.prompt(distance.roundToInt(),target)
        val voice=prompt.takeIf { notice!=null }
        val left=leftMeters
        val eta=ceil(leftSeconds/60).toInt()
        val label=TruckPanelData.distance(distance)
        val panel=TruckPanelData(turn.type,distance,target,left,leftSeconds,turn.exitNumber)
        val remaining=lang.text("Restam %.1f km","%.1f km remaining","Quedan %.1f km").format(lang.locale,left/1000)
        return TruckUpdate("$label • $target\n$remaining • "+"~%dh %02dmin".format(lang.locale,eta/60,eta%60),voice,panel=panel,notice=notice)
    }
}
