package com.gpscaminhoneiroseguro

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.location.LocationRequest
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log

/** Owned only by the foreground location service. All callbacks run on the main thread. */
internal class GpsContinuity(private val context:Context,private val receive:(Location)->Unit) {
    val recovery=GpsRecovery()
    private val manager=context.getSystemService(LocationManager::class.java)
    private val power=context.getSystemService(PowerManager::class.java)
    private var lock:PowerManager.WakeLock?=null
    private var renewAt=0L
    private var nextBackupAttempt=0L
    private var backup:LocationListener?=null
    private var lastMovement:Long?=null

    fun begin() {
        recovery.reset()
        keepAwake(SystemClock.elapsedRealtime())
    }
    // Cover acquisition, driving and short gaps. Stationary or lost fixes cannot renew indefinitely.
    private fun keepAwake(now:Long) {
        if(now<renewAt && (lock==null || lock?.isHeld==true))return
        renewAt=now+45000L
        try {
            val current=lock?:power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"GPS Seguro:monitoramento").apply {
                setReferenceCounted(false)
                lock=this
            }
            current.acquire(90000L)
        } catch(e:SecurityException) {
            Log.w("GpsContinuity","Bloqueio de suspensão indisponível",e)
        }
    }
    fun accepted(location:Location,backupFix:Boolean) {
        val now=SystemClock.elapsedRealtime()
        if(!backupFix && !recovery.needsBackup(now))stopBackup()
        if(location.accuracy<=20f && location.hasSpeed() && location.speed.isFinite() && location.speed>=2.2f) {
            lastMovement=now
            keepAwake(now)
        }
    }
    fun check(now:Long) {
        lastMovement?.let { if(now-it>=90000L)releaseCpu() }
        if(Build.VERSION.SDK_INT<31 || backup!=null || !recovery.needsBackup(now) || now<nextBackupAttempt)return
        nextBackupAttempt=now+30000L
        if(context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED)return
        try {
            if(!manager.isProviderEnabled(LocationManager.FUSED_PROVIDER))return
            val listener=object:LocationListener {
                override fun onLocationChanged(location:Location) {
                    if(backup!==this || location.provider!=LocationManager.FUSED_PROVIDER)return
                    if(!location.hasSpeed() || !location.speed.isFinite() || location.speed<0f ||
                        !location.hasSpeedAccuracy() || location.speedAccuracyMetersPerSecond !in 0f..1.5f)return
                    if(location.speed>=2.2f && (!location.hasBearing() || location.bearing !in 0f..360f ||
                        !location.hasBearingAccuracy() || location.bearingAccuracyDegrees !in 0f..20f))return
                    if(runCatching { manager.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false))
                        receive(location)
                }
            }
            val request=LocationRequest.Builder(1000L).setQuality(LocationRequest.QUALITY_HIGH_ACCURACY)
                .setMaxUpdateDelayMillis(0L).build()
            manager.requestLocationUpdates(LocationManager.FUSED_PROVIDER,request,context.mainExecutor,listener)
            backup=listener
        } catch(e:RuntimeException) {
            Log.w("GpsContinuity","Fonte auxiliar indisponível",e)
        }
    }
    private fun stopBackup() {
        val old=backup?:return
        backup=null
        nextBackupAttempt=0L
        runCatching { manager.removeUpdates(old) }
    }
    private fun releaseCpu() {
        lastMovement=null
        renewAt=0L
        lock?.let { if(it.isHeld)it.release() }
        lock=null
    }
    fun stop() {
        stopBackup()
        nextBackupAttempt=0L
        recovery.reset()
        releaseCpu()
    }
}
