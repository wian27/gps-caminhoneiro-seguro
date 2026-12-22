package com.gpscaminhoneiroseguro

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.SystemClock

/** A planning origin is never injected into GNSS, guidance, or the road-alert service. */
internal data class PlanningOrigin(val fix:Location,val ageMs:Long) {
    val precise get()=fix.accuracy<=20f && ageMs<=10_000
    fun description():String {
        val age=when {
            ageMs<1000 -> "agora"
            ageMs<60_000 -> "há ${ageMs/1000} s"
            else -> "há ${ageMs/60_000} min"
        }
        return "Posição aproximada • ±${kotlin.math.ceil(fix.accuracy.toDouble()).toInt()} m • $age"
    }
    companion object {
        fun best(candidates:Collection<Location>,now:Long=SystemClock.elapsedRealtimeNanos()):PlanningOrigin? {
            val usable=candidates.mapNotNull { p->
                val elapsed=now-p.elapsedRealtimeNanos
                if(!p.hasAccuracy() || p.accuracy !in 0.1f..2000f ||
                    p.latitude !in -85.0..85.0 || p.longitude !in -180.0..180.0 ||
                    elapsed !in 0L..300_000_000_000L)return@mapNotNull null
                PlanningOrigin(Location(p),elapsed/1_000_000L)
            }
            return usable.filter { it.precise }.minByOrNull { it.ageMs }
                ?:usable.minByOrNull { it.ageMs/1000.0*25+it.fix.accuracy }
        }
    }
}

/** Foreground planning only. Keep the last usable sample from each enabled provider. */
internal class TripLocation(private val screen:Activity,private val status:(String)->Unit):LocationListener {
    private val manager=screen.getSystemService(LocationManager::class.java)
    private val fixes=mutableMapOf<String,Location>()
    private val disabled=mutableSetOf<String>()
    private val providers=mutableSetOf<String>()
    private val handler=android.os.Handler(screen.mainLooper)
    private val expiry=Runnable { if(providers.isNotEmpty())refresh() }
    private fun granted(permission:String)=screen.checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED
    private val fine get()=granted(Manifest.permission.ACCESS_FINE_LOCATION)
    private val permitted get()=fine || granted(Manifest.permission.ACCESS_COARSE_LOCATION)

    private fun refresh() {
        handler.removeCallbacks(expiry)
        val point=planning()
        status(when {
            point==null -> "Aguardando localização. Você também pode digitar a cidade de origem."
            point.precise -> "GPS pronto para traçar a rota."
            else -> point.description()+". Aguardando sinal mais preciso."
        })
        if(point!=null)handler.postDelayed(expiry,if(point.precise)10_001-point.ageMs else 1000L)
    }

    fun planning():PlanningOrigin? {
        if(providers.isEmpty() || !permitted)return null
        val samples=fixes.filterKeys { it !in disabled && (fine || it!=LocationManager.GPS_PROVIDER) }.values.toMutableList()
        if(fine && LocationManager.GPS_PROVIDER in providers && LocationManager.GPS_PROVIDER !in disabled)NativeGnss.currentFix()?.let(samples::add)
        return PlanningOrigin.best(samples)
    }
    fun current():Location?=planning()?.takeIf { it.precise && fine }?.fix

    fun start(ask:Boolean) {
        if(!permitted) {
            status("Permita o acesso à localização ou escolha uma cidade.")
            if(ask)screen.requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION),REQUEST)
            return
        }
        val mgr=manager?:return
        for(provider in listOf(LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER)) {
            if(provider in providers || (provider==LocationManager.GPS_PROVIDER && !fine))continue
            try {
                val enabled=mgr.isProviderEnabled(provider)
                mgr.requestLocationUpdates(provider,1000L,0f,this)
                providers.add(provider)
                if(enabled)mgr.getLastKnownLocation(provider)?.let { remember(it) } else disabled.add(provider)
            } catch(_:SecurityException) { /* A permission may have changed. */ }
              catch(_:IllegalArgumentException) { /* Optional provider absent. */ }
        }
        if(providers.all { it in disabled })status("Ative a localização ou escolha uma cidade de origem.")
        else refresh()
    }
    private fun remember(location:Location) {
        val provider=location.provider?:return
        if(provider !in providers || PlanningOrigin.best(listOf(location))==null)return
        if((fixes[provider]?.elapsedRealtimeNanos?:-1L)<=location.elapsedRealtimeNanos)
            fixes[provider]=Location(location)
    }
    fun stop() {
        if(providers.isNotEmpty())manager?.removeUpdates(this)
        handler.removeCallbacks(expiry)
        providers.clear()
        fixes.clear()
        disabled.clear()
    }

    override fun onLocationChanged(location:Location) {
        if(providers.isEmpty())return
        remember(location)
        refresh()
    }
    override fun onProviderDisabled(provider:String) {
        if(provider !in providers)return
        disabled.add(provider)
        fixes.remove(provider)
        refresh()
    }
    override fun onProviderEnabled(provider:String) { disabled.remove(provider);if(providers.isNotEmpty())refresh() }
    @Deprecated("API 29")
    override fun onStatusChanged(provider:String?,status:Int,extras:Bundle?)=Unit

    companion object { const val REQUEST=618 }
}
