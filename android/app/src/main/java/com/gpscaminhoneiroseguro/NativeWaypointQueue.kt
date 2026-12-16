package com.gpscaminhoneiroseguro

/** Ordered itinerary. Skipping an intermediate stop never ends the trip. */
class NativeWaypointQueue<T:Any>(stops:List<T>,val destination:T) {
    private val pending=stops.toMutableList()
    val remainingStops:List<T> get()=pending.toList()
    val nextTarget:T get()=pending.firstOrNull()?:destination
    val canSkip:Boolean get()=pending.isNotEmpty()
    var ended:Boolean=false
        private set
    fun skipNext():Boolean {
        if(ended || pending.isEmpty()) return false
        pending.removeAt(0)
        return true
    }
    fun arriveAtNext():Boolean {
        if(ended) return false
        if(pending.isNotEmpty()) pending.removeAt(0) else ended=true
        return true
    }
    fun endTrip(){ended=true}
}
