package com.gpscaminhoneiroseguro

import kotlin.math.*

/** Conservative polyline screening, not a swept-path simulation or proof of clearance. */
internal object CurveFilter {
    data class Finding(val risk:Risk,val meters:Double) {
        fun description():String {
            val reason=when(risk) {
                Risk.REVERSAL->"Retorno muito fechado no traçado"
                Risk.TIGHT->"Raio estimado menor que o informado"
                Risk.UNRESOLVED->"Curva fechada sem detalhes suficientes"
            }
            return "$reason a cerca de ${TruckPanelData.distance(meters)} da partida."
        }
    }
    enum class Risk { REVERSAL, TIGHT, UNRESOLVED }
    fun advise(routes:List<NativeRoute>)=routes.map { route ->
        val plan=route.guidance?:return@map route
        val issue=inspect(route.path,plan.profile,plan.distances)?:return@map route
        route.copy(caution=listOfNotNull(route.caution,issue.description()).joinToString("\n"))
    }

    fun risk(path:List<RoadPoint>,truck:NativeTruckProfile):Risk?=inspect(path,truck,null)?.risk
    private fun inspect(path:List<RoadPoint>,truck:NativeTruckProfile,along:DoubleArray?):Finding? {
        if(path.size<3)return null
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
                // A folded centreline has no mapped turnaround, even for an unspecified radius.
                if(cosine< -0.985 && sine*min(incoming,outgoing)<truck.width)return Finding(Risk.REVERSAL,along?.get(vertex)?:0.0)
                if(minimum!=null) {
                    if(max(incoming,outgoing)>minimum*1.6) {
                        if(cosine<0.26)return Finding(Risk.UNRESOLVED,along?.get(vertex)?:0.0)
                    } else if(sine>0.00001) {
                        // Circumradius of three surveyed points: opposite chord / (2 sin angle).
                        val radius=hypot(u+x,v+y)/(2*sine)
                        if(radius<minimum)return Finding(Risk.TIGHT,along?.get(vertex)?:0.0)
                    }
                }
            }
            vertex=i
            a=b
            b=c
        }
        return null
    }
}
