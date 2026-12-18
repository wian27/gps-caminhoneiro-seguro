package com.gpscaminhoneiroseguro

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.SystemClock

/** A GPS origin needs a fresh fix, but planning alone must not start background monitoring. */
internal class TripLocation(private val screen:Activity,private val status:(String)->Unit):LocationListener {
    private val manager=screen.getSystemService(LocationManager::class.java)
    private var fix:Location?=null
    private var listening=false
    private val handler=android.os.Handler(screen.mainLooper)
    private val expiry=Runnable { if(listening)refresh() }

    private fun refresh() {
        handler.removeCallbacks(expiry)
        val position=current()
        if(position==null) {
            status("Aguardando sinal de GPS com precisão de até 20 m.")
        } else {
            status("GPS pronto para traçar a rota.")
            val ageMs=(SystemClock.elapsedRealtimeNanos()-position.elapsedRealtimeNanos)/1_000_000L
            handler.postDelayed(expiry,(10_001L-ageMs).coerceAtLeast(1L))
        }
    }

    fun current():Location? {
        if(!listening)return null
        val now=SystemClock.elapsedRealtimeNanos()
        return listOfNotNull(fix,NativeGnss.currentFix()).filter {
            it.hasAccuracy() && it.accuracy in 0.1f..20f && now-it.elapsedRealtimeNanos in 0L..10_000_000_000L
        }.maxByOrNull { it.elapsedRealtimeNanos }
    }

    fun start(ask:Boolean) {
        if(listening)return
        if(screen.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED) {
            status("Permita a localização precisa ou escolha uma cidade.")
            if(ask)screen.requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION),REQUEST)
            return
        }
        if(manager?.isProviderEnabled(LocationManager.GPS_PROVIDER)!=true) {
            status("Ative o GPS e toque em Meu local ou escolha uma cidade.")
            return
        }
        try {
            manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000L,0f,this)
            listening=true
            refresh()
        } catch(_:SecurityException) {
            status("Permita a localização precisa ou escolha uma cidade.")
        }
    }

    fun stop() {
        if(listening)manager?.removeUpdates(this)
        handler.removeCallbacks(expiry)
        listening=false
        fix=null
    }

    override fun onLocationChanged(location:Location) {
        if(!listening)return
        fix=Location(location)
        refresh()
    }
    override fun onProviderDisabled(provider:String) {
        if(!listening)return
        handler.removeCallbacks(expiry)
        fix=null
        status("Ative o GPS ou escolha uma cidade.")
    }
    override fun onProviderEnabled(provider:String) { if(listening)refresh() }
    @Deprecated("API 29")
    override fun onStatusChanged(provider:String?,status:Int,extras:Bundle?)=Unit

    companion object { const val REQUEST=618 }
}
