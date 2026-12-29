package com.gpscaminhoneiroseguro

import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.car.app.AppManager
import androidx.car.app.CarAppService
import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.Session
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.DateTimeWithZone
import androidx.car.app.model.Distance
import androidx.car.app.model.Template
import androidx.car.app.navigation.NavigationManager
import androidx.car.app.navigation.NavigationManagerCallback
import androidx.car.app.navigation.model.Destination
import androidx.car.app.navigation.model.Maneuver
import androidx.car.app.navigation.model.MessageInfo
import androidx.car.app.navigation.model.NavigationTemplate
import androidx.car.app.navigation.model.RoutingInfo
import androidx.car.app.navigation.model.Step
import androidx.car.app.navigation.model.TravelEstimate
import androidx.car.app.navigation.model.Trip
import androidx.car.app.validation.HostValidator
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import java.util.TimeZone
import kotlin.math.ceil
import kotlin.math.roundToInt

/** Projected Android Auto only; shares the phone's authenticated, consented route and GNSS service. */
class TruckCarAppService : CarAppService() {
    override fun createHostValidator():HostValidator =
        HostValidator.Builder(this)
            .addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample)
            .build()

    override fun onCreateSession():Session=object:Session() {
        override fun onCreateScreen(intent:Intent):Screen=TruckCarScreen(carContext)
    }
}

private class TruckCarScreen(context:CarContext):Screen(context) {
    private val main=Handler(Looper.getMainLooper())
    private val nav=context.getCarService(NavigationManager::class.java)
    private val app=context.getCarService(AppManager::class.java)
    private val surface=TruckCarSurface(context)
    private var announced=false
    private var started=false
    private var last:Reading?=null
    private data class Reading(val mode:CarTripMode,val route:NativeRoute?,
                               val panel:TruckPanelData?,val status:String)

    private fun read():Reading {
        val now=SystemClock.elapsedRealtime()
        // The navigation service owns authorization, the location feed and all speech.
        TruckNavigation.checkOwner(carContext)
        val gps=NavigationLocationService.nativeMonitoringActive &&
            NativeGnss.positionFresh(5000L) &&
            NativeGnss.currentFix()?.let { it.accuracy in 0.1f..20f }==true
        val route=TruckNavigation.route
        val panel=TruckNavigation.panel(now)
        val mode=carTripMode(TruckNavigation.active,gps,TruckNavigation.estimate(now),panel)
        val status=when(mode) {
            CarTripMode.IDLE -> "Prepare e inicie a viagem no celular, com o caminhão parado."
            CarTripMode.ARRIVED -> "Destino alcançado"
            CarTripMode.PAUSED -> if(!gps)"Aguardando GPS preciso e recente" else
                TruckNavigation.message.orEmpty().substringBefore('\n').take(100).ifBlank { "Orientação suspensa" }
            CarTripMode.LIVE -> ""
        }
        return Reading(mode,route,panel.takeIf { mode==CarTripMode.LIVE },status)
    }

    init {
        lifecycle.addObserver(object:DefaultLifecycleObserver {
            override fun onStart(owner:LifecycleOwner) {
                started=true
                nav.setNavigationManagerCallback(object:NavigationManagerCallback {
                    override fun onStopNavigation() { endTrip() }
                })
                app.setSurfaceCallback(surface)
                tick.run()
            }
            override fun onStop(owner:LifecycleOwner) {
                started=false
                main.removeCallbacks(tick)
                endProjection()
                app.setSurfaceCallback(null)
                surface.release()
            }
            override fun onDestroy(owner:LifecycleOwner) {
                main.removeCallbacks(tick)
                surface.release()
            }
        })
    }

    // Ending the car projection alone (disconnecting, switching screen) does not end the phone trip.
    private fun endProjection() {
        if(announced)runCatching { nav.navigationEnded() }
        announced=false
        runCatching { nav.clearNavigationManagerCallback() }
        last=null
    }
    private fun endTrip() {
        TruckNavigation.stop()
        if(announced)runCatching { nav.navigationEnded() }
        announced=false
        last=null
        if(started)invalidate()
    }

    private val tick=object:Runnable {
        override fun run() {
            if(!started)return
            try {
                val s=read()
                val projecting=s.mode==CarTripMode.LIVE || s.mode==CarTripMode.PAUSED
                if(projecting && !announced) {
                    nav.navigationStarted()
                    announced=true
                } else if(!projecting && announced) {
                    nav.navigationEnded()
                    announced=false
                }
                if(s!=last) {
                    if(announced)sendTrip(s)
                    last=s
                    invalidate()
                }
                surface.render(s.route,s.mode,s.panel)
            } catch(e:RuntimeException) {
                Log.w("TruckCarApp","Atualização da central indisponível",e)
                last=null
            } finally {
                if(started)main.postDelayed(this,2000L)
            }
        }
    }

    private fun distance(m:Double):Distance=if(m<1000)
        Distance.create(m.coerceAtLeast(0.0).roundToInt().toDouble(),Distance.UNIT_METERS)
    else Distance.create(kotlin.math.round(m/100.0)/10,Distance.UNIT_KILOMETERS_P1)

    private fun estimate(m:Double,seconds:Double):TravelEstimate {
        val time=ceil(seconds).toLong().coerceAtLeast(0)
        return TravelEstimate.Builder(distance(m),
            DateTimeWithZone.create(System.currentTimeMillis()+1000L*time,TimeZone.getDefault()))
            .setRemainingTimeSeconds(time).build()
    }

    private fun step(p:TruckPanelData):Step {
        val type=when(p.type) {
            1,7,8,17,22 -> Maneuver.TYPE_STRAIGHT
            2,9,23 -> Maneuver.TYPE_KEEP_RIGHT
            3,16,24 -> Maneuver.TYPE_KEEP_LEFT
            10 -> Maneuver.TYPE_TURN_NORMAL_RIGHT
            11 -> Maneuver.TYPE_TURN_SHARP_RIGHT
            12 -> Maneuver.TYPE_U_TURN_RIGHT
            13 -> Maneuver.TYPE_U_TURN_LEFT
            14 -> Maneuver.TYPE_TURN_SHARP_LEFT
            15 -> Maneuver.TYPE_TURN_NORMAL_LEFT
            18 -> Maneuver.TYPE_ON_RAMP_NORMAL_RIGHT
            19 -> Maneuver.TYPE_ON_RAMP_NORMAL_LEFT
            20 -> Maneuver.TYPE_OFF_RAMP_NORMAL_RIGHT
            21 -> Maneuver.TYPE_OFF_RAMP_NORMAL_LEFT
            37 -> Maneuver.TYPE_MERGE_RIGHT
            38 -> Maneuver.TYPE_MERGE_LEFT
            4,5,6 -> Maneuver.TYPE_DESTINATION
            else -> Maneuver.TYPE_UNKNOWN
        }
        // Unknown turn types retain the original instruction; no invented arrow.
        return Step.Builder(p.instruction.take(160)).setManeuver(Maneuver.Builder(type).build()).build()
    }
    private fun sendTrip(s:Reading) {
        val p=s.panel
        val dest=s.route?.stops?.lastOrNull()
        val builder=Trip.Builder()
        if(p==null || dest==null)builder.setLoading(true)
        else {
            builder.addDestination(Destination.Builder().setName(dest.label.take(120)).build(),
                estimate(p.leftMeters,p.seconds))
            val turnSeconds=if(p.leftMeters>0) (p.seconds*p.turnMeters/p.leftMeters).coerceIn(0.0,p.seconds) else 0.0
            builder.addStep(step(p),estimate(p.turnMeters,turnSeconds))
        }
        nav.updateTrip(builder.build())
    }

    override fun onGetTemplate():Template {
        val s=read()
        val endAction=if(s.mode==CarTripMode.IDLE)
            Action.Builder().setTitle("Atualizar").setOnClickListener { last=null; invalidate() }.build()
        else Action.Builder().setTitle("Encerrar").setOnClickListener { endTrip() }.build()
        val builder=NavigationTemplate.Builder().setActionStrip(ActionStrip.Builder().addAction(endAction).build())
        val p=s.panel
        return if(p!=null) {
            builder.setNavigationInfo(RoutingInfo.Builder().setCurrentStep(step(p),distance(p.turnMeters)).build())
                .setDestinationTravelEstimate(estimate(p.leftMeters,p.seconds)).build()
        } else builder.setNavigationInfo(MessageInfo.Builder(s.status)
            .setText(when(s.mode) {
                CarTripMode.IDLE -> "Versão de teste • aguarde uma viagem iniciada no aplicativo."
                CarTripMode.ARRIVED -> "Encerre a viagem quando estiver parado."
                else -> "Sem manobras confirmadas neste momento. Respeite a sinalização."
            }).build()).build()
    }
}
