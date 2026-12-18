package com.gpscaminhoneiroseguro

import kotlin.math.*

/** Local experimental guidance over a directed, explicitly reviewed graph. */
object NativeGuidance {
    data class Node(val id:String,val lat:Double,val lon:Double)
    data class Link(val id:String,val edge:NativeOfflineRouter.Edge,val maxAxles:Int,val unrestrictedHours:Boolean,
                    val maxLengthM:Double?,val maxAxleLoadT:Double?,val hazmatAllowed:Boolean?,
                    val vehicleType:String,val unrestrictedAxleLoad:Boolean=false)
    data class Plan(val links:List<Link>,val meters:Double)
    data class Fix(val lat:Double,val lon:Double,val heading:Double,val accuracy:Double)
    data class Progress(val distance:Double,val remaining:Double,val instruction:String,val arrived:Boolean,val maneuverId:String)
    private fun angle(a:Double,b:Double)=((b-a+540)%360)-180
    fun distance(a:Node,b:Node):Double {
        val x=sin((b.lat-a.lat)*PI/360).pow(2)+cos(a.lat*PI/180)*cos(b.lat*PI/180)*sin((b.lon-a.lon)*PI/360).pow(2)
        return 12742000*asin(sqrt(x.coerceIn(0.0,1.0)))
    }
    private fun bearing(a:Node,b:Node):Double {
        val d=(b.lon-a.lon)*PI/180;val p=a.lat*PI/180;val q=b.lat*PI/180
        return (atan2(sin(d)*cos(q),cos(p)*sin(q)-sin(p)*cos(q)*cos(d))*180/PI+360)%360
    }
    fun allowed(links:List<Link>,p:NativeTruckProfile)=links.filter{
        p.routingProblem()==null && it.vehicleType in setOf("all",p.webType) &&
        it.maxLengthM?.let { limit->limit.isFinite() && limit>=requireNotNull(p.length) }==true &&
        (it.maxAxleLoadT?.let(p::coversAxleLimit) ?: it.unrestrictedAxleLoad) &&
        (p.hazardous==false || it.hazmatAllowed==true) && it.maxAxles>=p.axles&&it.unrestrictedHours&&it.edge.truckVerified&&
        (!p.avoidDirt||it.edge.paved)&&it.edge.maxHeightM?.let{v->v>=p.routingHeight}==true&&
        it.edge.maxWidthM?.let{v->v>=p.width}==true&&it.edge.maxWeightT?.let{v->v>=p.weight}==true}
    fun plan(start:String,end:String,links:List<Link>,p:NativeTruckProfile):Plan? {
        if(!p.valid()||start==end)return null
        val valid=allowed(links,p)
        val byPair=valid.groupBy{it.edge.from to it.edge.to}
        val route=NativeOfflineRouter.route(start,end,valid.map{it.edge},NativeOfflineRouter.Truck(p.height,p.width,p.weight,p.margin),p.avoidDirt)?:return null
        val selected=route.nodes.zipWithNext().map{byPair[it]?.minByOrNull{l->l.edge.meters}?:return null}
        return Plan(selected,route.meters)
    }
    /** Preserve leg boundaries, including repeated roads; reject incomplete itineraries. */
    data class Itinerary(val targets:List<String>,val legs:List<Plan>) {
        val meters:Double get()=legs.sumOf { it.meters }
    }
    fun planItinerary(points:List<String>,links:List<Link>,p:NativeTruckProfile):Itinerary? {
        if(points.size !in 2..12 || points.any { it.isBlank() } || !p.valid()) return null
        val legs=points.zipWithNext().map { (from,to) ->
            if(from==to) Plan(emptyList(),0.0) else plan(from,to,links,p)?:return null
        }
        if(legs.all { it.links.isEmpty() }) return null
        return Itinerary(points.drop(1),legs)
    }
    /** Geometry for map rendering, preserving each leg and rejecting missing nodes. */
    fun itineraryGeometry(itinerary:Itinerary,nodes:Map<String,Node>):List<List<Node>>? {
        return itinerary.legs.map { leg ->
            if(leg.links.isEmpty()) emptyList() else {
                if(leg.links.zipWithNext().any { (a,b)->a.edge.to!=b.edge.from }) return null
                val ids=listOf(leg.links.first().edge.from)+leg.links.map { it.edge.to }
                ids.map { nodes[it]?:return null }
            }
        }
    }
    fun match(f:Fix,links:List<Link>,nodes:Map<String,Node>):Link? {
        val segments=links.mapNotNull{l->
            val a=nodes[l.edge.from]?:return@mapNotNull null
            val b=nodes[l.edge.to]?:return@mapNotNull null
            NativeRouteMatcher.Segment(l.id,NativeRouteMatcher.Point(a.lat,a.lon),NativeRouteMatcher.Point(b.lat,b.lon),true)
        }
        val match=NativeRouteMatcher.match(NativeRouteMatcher.Point(f.lat,f.lon),f.heading,f.accuracy,segments)?:return null
        return links.firstOrNull{it.id==match.id}
    }
    fun progress(f:Fix,plan:Plan,link:Link,nodes:Map<String,Node>):Progress? {
        val i=plan.links.indexOfFirst{it.id==link.id};if(i<0)return null
        val a=nodes[link.edge.from]?:return null;val b=nodes[link.edge.to]?:return null
        val scale=111320*cos(f.lat*PI/180);val x=(b.lon-a.lon)*scale;val y=(b.lat-a.lat)*111320
        val fraction=(((f.lon-a.lon)*scale*x+(f.lat-a.lat)*111320*y)/(x*x+y*y)).coerceIn(0.0,1.0)
        val left=link.edge.meters*(1-fraction)
        var nextDistance=left
        var instruction="Continue até o destino"
        var maneuverId=plan.links.last().id
        for(j in i until plan.links.lastIndex){
            val e=plan.links[j].edge;val n=plan.links[j+1].edge
            val turn=angle(bearing(nodes.getValue(e.from),nodes.getValue(e.to)),bearing(nodes.getValue(n.from),nodes.getValue(n.to)))
            if(abs(turn)>=30){maneuverId=plan.links[j].id;instruction=when{abs(turn)>=150->"Mudança de sentido prevista; confira a sinalização";turn>0->"Conversão à direita";else->"Conversão à esquerda"};break}
            nextDistance+=n.meters
        }
        val remain=left+plan.links.drop(i+1).sumOf{it.edge.meters}
        val arrived=i==plan.links.lastIndex&&distance(Node("",f.lat,f.lon),b)<=15&&f.accuracy<=15
        return Progress(nextDistance,remain,if(arrived)"Destino próximo" else instruction,arrived,maneuverId)
    }
    /** Only recalculate from a uniquely matched forward edge; never snap across roads. */
    fun recalculate(current:Link,end:String,links:List<Link>,p:NativeTruckProfile):Plan? {
        if(current !in allowed(links,p))return null
        if(current.edge.to==end)return Plan(listOf(current),current.edge.meters)
        val rest=plan(current.edge.to,end,links,p)?:return null
        if(rest.links.any{it.id==current.id})return null
        return Plan(listOf(current)+rest.links,current.edge.meters+rest.meters)
    }
}
