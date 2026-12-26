package com.gpscaminhoneiroseguro

import kotlin.math.*

/** Conservative polyline screening, not a swept-path simulation or proof of clearance. */
internal object CurveFilter {
    data class Finding(val risk:Risk,val meters:Double,val degrees:Int,val vertex:Int) {
        // Clip both arms to 32 m so a sparse turn never colours a whole street.
        fun segment(path:List<RoadPoint>):List<RoadPoint> {
            val center=path[vertex]
            fun arm(step:Int):List<RoadPoint> {
                val out=mutableListOf<RoadPoint>()
                var index=vertex
                var left=32.0
                while(index+step in path.indices && left>0.0) {
                    val a=path[index]
                    index+=step
                    val b=path[index]
                    val distance=a.metersTo(b)
                    if(distance>left) {
                        val f=left/distance
                        out.add(RoadPoint(a.lat+(b.lat-a.lat)*f,a.lon+(b.lon-a.lon)*f))
                        break
                    }
                    out.add(b)
                    left-=distance
                }
                return out
            }
            return arm(-1).asReversed()+center+arm(1)
        }
        fun description(total:Double):String {
            val reason=when(risk) {
                Risk.REVERSAL->"Retorno muito fechado no traçado"
                Risk.TIGHT->"Raio estimado menor que o informado"
                Risk.UNRESOLVED->"Curva fechada sem detalhes suficientes"
            }
            return "$reason ($degrees°) a cerca de ${TruckPanelData.distance(meters)} da partida. Faltam cerca de "+TruckPanelData.distance((total-meters).coerceAtLeast(0.0))+" até o destino."
        }
    }
    enum class Risk { REVERSAL, TIGHT, UNRESOLVED }
    fun advise(routes:List<NativeRoute>)=routes.map { route ->
        val plan=route.guidance?:return@map route
        annotated(route,plan.profile,plan.distances)
    }
    fun annotated(route:NativeRoute,profile:NativeTruckProfile,along:DoubleArray?=null):NativeRoute {
        val distances=along?:DoubleArray(route.path.size).also { d ->
            for(i in 1..route.path.lastIndex)d[i]=d[i-1]+route.path[i].metersTo(route.path[i-1])
        }
        val check=inspect(route.path,profile,distances)
        val warning=check.worst?.description(distances.last())
        val text=listOfNotNull(route.caution,warning).joinToString("\n").ifBlank { null }
        return route.copy(bends=check.bends,caution=text,curvePenalty=check.penalty,routerWarning=route.caution!=null)
    }

    // Keep the distance order and the driver's manual choice. Compare like-for-like
    // router warnings, within 15% of the fastest estimated journey in that group.
    fun preferredIndex(routes:List<NativeRoute>):Int {
        if(routes.size<2)return 0
        val group=routes.indices.filter { !routes[it].routerWarning }.ifEmpty { routes.indices.toList() }
        val fastest=group.mapNotNull { routes[it].seconds }.minOrNull()?:return group.first()
        return group.filter { (routes[it].seconds?:Double.POSITIVE_INFINITY)<=fastest*1.15+0.001 }
            .minByOrNull { routes[it].curvePenalty }?:group.first()
    }

    private class Check {
        val bends=mutableListOf<Finding>()
        var worst:Finding?=null
        var penalty=0
        private var lastWeight=0
        private var peak=0
        // Several consecutive vertices can describe a single bend.
        fun record(issue:Finding?) {
            if(issue==null) { lastWeight=0;return }
            val weight=when {
                issue.risk==Risk.REVERSAL -> 6
                issue.degrees>=135 -> 4
                issue.risk==Risk.TIGHT -> 2
                else -> 1
            }
            // Keep distinct junctions even on a sparse polyline.
            if(lastWeight>0 && issue.meters-bends.last().meters>25.0)lastWeight=0
            if(lastWeight==0)bends.add(issue)
            else if(weight>lastWeight || (weight==lastWeight && issue.degrees>bends.last().degrees))bends[bends.lastIndex]=issue
            penalty+=max(0,weight-lastWeight)
            lastWeight=max(lastWeight,weight)
            if(weight>peak || (weight==peak && issue.degrees>(worst?.degrees?:0))) { worst=issue;peak=weight }
        }
    }
    fun risk(path:List<RoadPoint>,truck:NativeTruckProfile):Risk?=inspect(path,truck,null).worst?.risk
    private fun inspect(path:List<RoadPoint>,truck:NativeTruckProfile,along:DoubleArray?):Check {
        val result=Check()
        if(path.size<3)return result
        val minimum=truck.turnRadius
        // Bridge sub-metre shape noise, but don't turn a sparse corner into an invented arc.
        var a=path.first()
        var b=path.first()
        var vertex=0
        for(i in 1..path.lastIndex) {
            val c=path[i]
            val north=111320.0
            val east=north*cos(Math.toRadians(b.lat))
            val x=(c.lon-b.lon)*east
            val y=(c.lat-b.lat)*north
            val outgoing=hypot(x,y)
            if(outgoing<1.0)continue
            if(a!=b) {
                val u=(b.lon-a.lon)*east
                val v=(b.lat-a.lat)*north
                val incoming=hypot(u,v)
                val scale=incoming*outgoing
                val cosine=(u*x+v*y)/scale
                val sine=abs(u*y-v*x)/scale
                val risk=when {
                    cosine< -0.985 && sine*min(incoming,outgoing)<truck.width -> Risk.REVERSAL
                    minimum==null -> if(cosine<=0.000001)Risk.UNRESOLVED else null
                    max(incoming,outgoing)>minimum*1.6 -> if(cosine<0.26)Risk.UNRESOLVED else null
                    // Circumradius of three points. Do not infer a radius from a sparse corner.
                    sine>0.00001 && hypot(u+x,v+y)/(2*sine)<minimum -> Risk.TIGHT
                    else -> null
                }
                result.record(risk?.let {
                    Finding(it,along?.get(vertex)?:0.0,Math.toDegrees(acos(cosine.coerceIn(-1.0,1.0))).roundToInt(),vertex)
                })
            }
            vertex=i
            a=b
            b=c
        }
        return result
    }
}
