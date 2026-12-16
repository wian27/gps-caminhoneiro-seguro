package com.gpscaminhoneiroseguro

import java.util.PriorityQueue

/** Offline directed graph prototype. Only explicitly verified truck edges are eligible. */
object NativeOfflineRouter {
    data class Truck(val heightM:Double,val widthM:Double,val weightT:Double,val margin:Double=0.1)
    data class Edge(val from:String,val to:String,val meters:Double,val maxHeightM:Double?,
        val maxWidthM:Double?,val maxWeightT:Double?,val truckVerified:Boolean,val paved:Boolean)
    data class Route(val nodes:List<String>,val meters:Double)
    private data class Entry(val node:String,val cost:Double)
    fun route(start:String,end:String,edges:List<Edge>,truck:Truck,avoidDirt:Boolean=true):Route? {
        if(start.isBlank()||end.isBlank()||truck.heightM !in 0.1..10.0||truck.widthM !in 0.1..10.0||truck.weightT !in 0.1..300.0) return null
        val graph=edges.filter { e ->
            e.truckVerified && e.meters.isFinite() && e.meters>0 &&
            (!avoidDirt||e.paved) && e.maxHeightM?.let { it.isFinite() && it>=truck.heightM+maxOf(0.1,truck.margin) }==true &&
            e.maxWidthM?.let { it.isFinite() && it>=truck.widthM }==true &&
            e.maxWeightT?.let { it.isFinite() && it>=truck.weightT }==true
        }.groupBy { it.from }
        val distance=mutableMapOf(start to 0.0)
        val previous=mutableMapOf<String,String>()
        val queue=PriorityQueue<Entry>(compareBy { it.cost })
        queue.add(Entry(start,0.0))
        while(queue.isNotEmpty()) {
            val current=queue.remove()
            if(current.cost!=distance[current.node]) continue
            if(current.node==end) {
                val path=mutableListOf(end)
                while(path.last()!=start) path.add(previous[path.last()] ?: return null)
                return Route(path.asReversed(),current.cost)
            }
            for(edge in graph[current.node].orEmpty()) {
                val cost=current.cost+edge.meters
                if(cost<(distance[edge.to]?:Double.POSITIVE_INFINITY)) {
                    distance[edge.to]=cost; previous[edge.to]=current.node; queue.add(Entry(edge.to,cost))
                }
            }
        }
        return null
    }
}
