package com.gpscaminhoneiroseguro

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.GnssStatus
import android.os.Handler
import android.os.SystemClock
import android.location.LocationListener
import android.location.LocationManager
import androidx.core.app.NotificationManagerCompat
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.exp
import kotlin.math.sqrt
import kotlin.math.PI
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import android.speech.tts.TextToSpeech
import java.util.Locale
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import kotlin.math.min
import kotlin.math.abs

class NavigationLocationService : Service(), LocationListener {
    private val manager by lazy { getSystemService(Context.LOCATION_SERVICE) as LocationManager }
    private val notifications by lazy { getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager }
    private var hazards: List<Hazard> = emptyList()
    private var truckSpeedLimitKmh: Int? = null
    private var fixedSnapshot:NativeRadarCatalog.Snapshot?=null
    private var warningDistanceM = 1000
    private var delivery=RoadDelivery.VOICE
    private var settingsRevision=-1L
    private var audioEnabled = true
    private var lastLocation: Location? = null
    private var activeHazard: Hazard? = null
    private var radarRoad:RadarRoad?=null
    private var alertsEnabled = true
    private var backgroundEnabled = true
    private var radarEnabled = true
    private var bumpEnabled = true
    private var policeEnabled = true
    private var restrictionsEnabled = true
    private var restrictionProfile = RestrictionRules.Profile()
    private var restrictions = emptyList<RoadRestriction>()
    private val restrictionNotified = mutableMapOf<String, Long>()
    private var levels = intArrayOf(25, 55, 85)
    private var routePoints = emptyList<RoutePoint>()
    private var policeAlerts = emptyList<PoliceAlert>()
    private val bumpStages = mutableMapOf<String, Int>()
    private var weighEnabled = true
    private var weighAlerts = emptyList<WeighAlert>()
    private val weighStages = mutableMapOf<String, Int>()
    private val radarPasses = mutableMapOf<String, RadarPass>()
    private val policeNotified = mutableSetOf<String>()
    private val chime=RoadChime(this)
    private val motion by lazy { NativeMotion(this) }
    private var motionStarted = false
    private val watchdogHandler = Handler(Looper.getMainLooper())
    private var staleReported = false
    private val speedAlarm=SpeedAlarm(this,watchdogHandler)
    private var personalLimit:Int?=null
    private var cameraAlarm=true
    private val continuity by lazy { GpsContinuity(this) { fix ->
        if(nativeMonitoringActive && !stopping)processLocation(fix,true)
    } }
    private var signalNote=""
    private data class OngoingState(val signal:String,val trip:TripNotificationData?)
    private var notifiedState:OngoingState?=null
    private fun signal(text:String) {
        signalNote=text
    }
    // Owned by the service, not the map or the picture-in-picture window.
    private fun refreshNativeNotification() {
        if(stopping || !nativeMonitoringActive)return
        val now=SystemClock.elapsedRealtime()
        val gpsUsable=!staleReported && NativeGnss.currentFix()?.let {
            it.accuracy in 0.1f..20f && now-it.elapsedRealtimeNanos/1000000 in 0..5000
        }==true
        val state=OngoingState(signalNote,TruckNavigation.notification(now,System.currentTimeMillis(),gpsUsable))
        if(state==notifiedState || !NotificationManagerCompat.from(this).areNotificationsEnabled())return
        runCatching {
            notifications.notify(ONGOING_NOTIFICATION_ID,buildOngoingNotification(state.signal,state.trip))
            notifiedState=state
        }
    }
    private fun suspendReadings(enabled:Boolean) {
        activeHazard=null
        nativeRadarLimit=null
        nativeRadarIds=emptySet()
        directionAnchor=null
        estimatedBearing=null
        speech.clear();tts?.stop()
        chime.stop()
        speedAlarm.stop()
        nativeStatus=if(enabled)"Sem posição recente • recuperando GPS" else "Localização desligada • alertas suspensos"
        signal(nativeStatus)
    }
    private var stopping=false
    private val watchdog = object : Runnable {
        override fun run() {
            if (!nativeMonitoringActive || stopping) return
            if (!hasFineLocationPermission()) {
                stopping=true
                continuity.stop()
                speedAlarm.stop()
                stopSelf()
                return
            }
            val enabled=runCatching { manager.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)
            if(!enabled) {
                if(updatesRequested || !staleReported)onProviderDisabled(LocationManager.GPS_PROVIDER)
            } else {
                val now=SystemClock.elapsedRealtime()
                if(!NativeGnss.positionFresh(5000L)) {
                    if(!staleReported)suspendReadings(true)
                    staleReported=true
                } else {
                    staleReported=false
                    TruckNavigation.pendingVoice()?.let(::speakTurn)
                }
                continuity.check(now)
                if(continuity.recovery.retryDue(now)) {
                    // Remove the registration first. Repeating the same request can leave a stuck listener intact.
                    if(updatesRequested)runCatching { manager.removeUpdates(this@NavigationLocationService) }
                    updatesRequested=false
                    requestLocationUpdates()
                }
            }
            TruckNavigation.checkOwner(this@NavigationLocationService)
            refreshNativeNotification()
            watchdogHandler.postDelayed(this, 2000L)
        }
    }
    private var gnssRegistered = false
    private val gnssCallback = object : GnssStatus.Callback() {
        override fun onStarted() { if(!NativeGnss.positionFresh(5000L))NativeGnss.reset() }
        override fun onStopped() { if(!NativeGnss.positionFresh(5000L))NativeGnss.reset("Recepção GNSS interrompida") }
        override fun onSatelliteStatusChanged(status: GnssStatus) { NativeGnss.update(status) }
    }
    private var updatesRequested = false
    private var safetyOnly = false
    private var voiceEnabled = true
    private var nearbyPolice = emptyList<NearbyPolice>()
    private val nearbyNotified = mutableMapOf<String, Long>()
    private var directionAnchor: Location? = null
    private var estimatedBearing: Float? = null
    private var bearingTime = 0L
    private val speech=VoiceOutput(this)
    private var mix=NativeAlertSettings()
    private fun sayRoad(text:String)=speech.speak(tts,text,nativeMonitoringActive && mix.highlightRoad)
    private var tts: TextToSpeech? = null
    @Volatile private var ttsReady = false

    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()
        TruckNavigation.onGuidanceReady={
            if(nativeMonitoringActive && !stopping && hasFineLocationPermission()) {
                NativeGnss.currentFix()?.let { TruckNavigation.fix(this,it) }?.let(::speakTurn)
                refreshNativeNotification()
            }
        }
        tts = TextToSpeech(this) { status ->
            watchdogHandler.post {
                val engine=tts?:return@post
                if(status!=TextToSpeech.SUCCESS || stopping)return@post
                ttsReady=NavigationVoice.configure(engine)
                TruckNavigation.pendingVoice()?.let(::speakTurn)
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if(stopping && intent==null)return START_NOT_STICKY
        if(intent?.action==ACTION_END_TRIP) {
            if(!nativeMonitoringActive || stopping) {
                stopSelf()
                return START_NOT_STICKY
            }
            TruckNavigation.stop()
            refreshNativeNotification()
            return START_STICKY
        }
        stopping=intent?.action==ACTION_STOP
        if (stopping) {
            watchdogHandler.removeCallbacks(watchdog)
            continuity.stop()
            speedAlarm.stop()
            getSharedPreferences(PREFERENCES, MODE_PRIVATE).edit().remove(KEY_PAYLOAD).remove(KEY_NATIVE).apply()
            TruckNavigation.stop()
            nativeMonitoringActive = false
            stopSelf()
            return START_NOT_STICKY
        }
        val prefs = getSharedPreferences(PREFERENCES, MODE_PRIVATE)
        val native = if (intent?.action == ACTION_START)
            intent.getBooleanExtra(EXTRA_NATIVE_CATALOG, false) else prefs.getBoolean(KEY_NATIVE, false)
        if (intent?.action == ACTION_START) {
            prefs.edit().putBoolean(KEY_NATIVE, native).apply()
            if (!native) {
                val payload = intent.getStringExtra(EXTRA_PAYLOAD).orEmpty()
                prefs.edit().putString(KEY_PAYLOAD, payload).apply()
                parsePayload(payload)
            } else prefs.edit().remove(KEY_PAYLOAD).apply()
        } else if (!native) {
            val saved = prefs.getString(KEY_PAYLOAD, null)
            if (saved.isNullOrBlank()) { stopSelf(); return START_NOT_STICKY }
            parsePayload(saved)
        }

        if (!hasLocationPermission() || native && !hasFineLocationPermission()) {
            stopSelf()
            return START_NOT_STICKY
        }

        signalNote=if(native)"Aguardando sinal do GPS" else "Obtendo localização precisa…"
        if(native)safetyOnly=true
        notifiedState=null
        val ongoing=buildOngoingNotification(signalNote)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ServiceCompat.startForeground(this,ONGOING_NOTIFICATION_ID,ongoing,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
            } else startForeground(ONGOING_NOTIFICATION_ID,ongoing)
        } catch (error:RuntimeException) {
            Log.w(TAG,"Android não permitiu iniciar a localização",error)
            stopSelf()
            return START_NOT_STICKY
        }

        if (native) {
            val data=runCatching { NativeRadarCatalog.current(this) }.getOrElse { error ->
                // A damaged local file must not disable the independent personal speed alarm.
                Log.e(TAG,"Falha no catálogo local",error)
                NativeRadarCatalog.Snapshot(org.json.JSONArray(),org.json.JSONArray())
            }
            applyNativeSettings(data)
            if(!nativeMonitoringActive)continuity.begin()
            nativeMonitoringActive = true
            RoadAlerts.dismissSystem(this)
            if((intent==null || hazards.isEmpty()) && routingCatalog==null) {
                // A sticky restart has no map Activity to reload verified additions and corrections.
                routingCatalog=NativeRoadCatalog(this){_,_->}
                routingCatalog?.refresh()
            }
            if (!motionStarted) { motion.start(); motionStarted = true; nativeMotion = motion }
            if (!gnssRegistered && hasFineLocationPermission()) {
                NativeGnss.reset()
                gnssRegistered = runCatching {
                    manager.registerGnssStatusCallback(gnssCallback, Handler(Looper.getMainLooper()))
                }.getOrDefault(false)
                if (!gnssRegistered) NativeGnss.reset("Diagnóstico de satélites indisponível")
            }
            nativeStatus = "Obtendo localização precisa…"
            staleReported = false
            watchdogHandler.removeCallbacks(watchdog)
            watchdogHandler.postDelayed(watchdog, 2000L)
            refreshNativeNotification()
        }
        requestLocationUpdates()
        return START_STICKY
    }

    private fun applyNativeSettings(data:NativeRadarCatalog.Snapshot) {
        settingsRevision=NativeAlertSettings.revision
        val settings=NativeAlertSettings.load(this)
        mix=settings
        TruckNavigation.setPoliceBaseNotice(settings.policeBaseNotice)
        delivery=settings.delivery
        personalLimit=settings.personalLimit
        cameraAlarm=settings.cameraAlarm
        parsePayload(NativeRadarCatalog.payload(this,data,settings))
        fixedSnapshot=data
    }

    private fun parsePayload(payload: String) {
        try {
            val root = JSONObject(payload)
            truckSpeedLimitKmh = root.optInt("truckSpeedLimitKmh", 0).takeIf { it in 1..200 }
            warningDistanceM = root.optInt("warningDistanceM", 1000).coerceIn(250, 1500)
            audioEnabled = root.optBoolean("audioEnabled", true)
            safetyOnly = root.optBoolean("safetyOnly", false)
            voiceEnabled = root.optBoolean("voiceEnabled", true)
            nativeVoiceEnabled=voiceEnabled
            val nearby = root.optJSONArray("policeNearby")
            nearbyPolice = buildList {
                if (nearby != null) for (i in 0 until nearby.length()) {
                    val row = nearby.optJSONObject(i) ?: continue
                    val lat = row.optDouble("latitude", Double.NaN)
                    val lng = row.optDouble("longitude", Double.NaN)
                    if (!lat.isFinite() || !lng.isFinite()) continue
                    add(NearbyPolice(row.optString("id"), lat, lng,
                        row.optString("name", "Base policial"), row.optString("city", ""),
                        row.optString("type"), row.optLong("validUntil")))
                }
            }
            val preferences = root.optJSONObject("preferences")
            alertsEnabled = preferences?.optBoolean("enabled", true) ?: true
            backgroundEnabled = preferences?.optBoolean("background", true) ?: true
            radarEnabled = preferences?.optBoolean("radar", true) ?: true
            bumpEnabled = preferences?.optBoolean("speed_bump", true) ?: true
            policeEnabled = preferences?.optBoolean("policia", true) ?: true
            restrictionsEnabled = preferences?.optBoolean("restriction", true) ?: true
            weighEnabled = preferences?.optBoolean("balanca", true) ?: true
            val profile = root.optJSONObject("restrictionProfile")
            restrictionProfile = RestrictionRules.Profile(
                profile?.optString("vehicleType", "") ?: "",
                profile?.optInt("axles", 0)?.takeIf { it > 0 },
                profile?.optDouble("pbtc", Double.NaN)?.takeIf { it.isFinite() && it > 0 })
            val restrictionRows = root.optJSONArray("restrictionAlerts")
            restrictions = buildList {
                if (restrictionRows != null) for (i in 0 until restrictionRows.length()) {
                    val row = restrictionRows.optJSONObject(i) ?: continue
                    val id = row.optString("id").takeIf { it.isNotBlank() } ?: continue
                    val points = row.optJSONArray("points") ?: continue
                    val locations = buildList<Location> {
                        for (j in 0 until points.length()) {
                            val p = points.optJSONObject(j) ?: continue
                            val lat = p.optDouble("lat", Double.NaN)
                            val lng = p.optDouble("lng", Double.NaN)
                            if (lat in -90.0..90.0 && lng in -180.0..180.0)
                                add(Location("restriction").apply { latitude = lat; longitude = lng })
                        }
                    }
                    if (locations.isEmpty()) continue
                    val rule = RestrictionRules.Rule(
                        row.optString("vehicleType", ""), row.optInt("axles", 0).takeIf { it > 0 },
                        row.optDouble("pbtcAbove", Double.NaN).takeIf { it.isFinite() && it > 0 },
                        row.optString("start", ""), row.optString("end", ""),
                        row.optLong("validFrom"), row.optLong("validUntil"))
                    add(RoadRestriction(id, row.optString("name", "Restrição de rodovia"),
                        row.optString("city"), row.optString("km"), row.optString("endKm"),
                        row.optString("criteria"), row.optBoolean("isSegment"), locations, rule))
                }
            }
            restrictionNotified.keys.retainAll(restrictions.map { it.id }.toSet())
            val volumeArray = preferences?.optJSONArray("volumes")
            levels = IntArray(3) { i -> (volumeArray?.optInt(i, intArrayOf(25,55,85)[i]) ?: intArrayOf(25,55,85)[i]).coerceIn(0,100) }
            val route = root.optJSONArray("routePoints")
            routePoints = buildList {
                if (route != null) for (i in 0 until route.length()) {
                    val row = route.optJSONObject(i) ?: continue
                    val lat = row.optDouble("lat", Double.NaN)
                    val lng = row.optDouble("lng", Double.NaN)
                    val along = row.optDouble("cumulativeMeters", Double.NaN)
                    if (lat.isFinite() && lng.isFinite() && along.isFinite()) add(RoutePoint(lat,lng,along))
                }
            }
            val police = root.optJSONArray("policeAlerts")
            policeAlerts = buildList {
                if (police != null) for (i in 0 until police.length()) {
                    val row = police.optJSONObject(i) ?: continue
                    val along = row.optDouble("alongMeters", Double.NaN)
                    if (along.isFinite()) add(PoliceAlert(row.optString("id"), along, row.optLong("validUntil"), row.optLong("timestamp")))
                }
            }
            policeNotified.retainAll(policeAlerts.map { it.id }.toSet())
            val weighRows = root.optJSONArray("weighAlerts")
            weighAlerts = buildList {
                if (weighRows != null) for (i in 0 until weighRows.length()) {
                    val row = weighRows.optJSONObject(i) ?: continue
                    val lat = row.optDouble("latitude", Double.NaN)
                    val lng = row.optDouble("longitude", Double.NaN)
                    val id = row.optString("id")
                    val until = row.optLong("validUntil", 0L)
                    if (lat in -90.0..90.0 && lng in -180.0..180.0 && id.isNotBlank() && until > 0L)
                        add(WeighAlert(id, lat, lng, row.optLong("observedAt", 0L), until))
                }
            }
            weighStages.keys.retainAll(weighAlerts.map { it.id }.toSet())
            val rows = root.optJSONArray("alerts") ?: return
            hazards = buildList {
                for (index in 0 until rows.length()) {
                    val row = rows.optJSONObject(index) ?: continue
                    val latitude = row.optDouble("latitude", Double.NaN)
                    val longitude = row.optDouble("longitude", Double.NaN)
                    val kind = row.optString("type")
                    if (!latitude.isFinite() || !longitude.isFinite() || kind !in setOf("radar", "speed_bump")) continue
                    add(
                        Hazard(
                            id = row.optString("id", "alert-$index"),
                            latitude = latitude,
                            longitude = longitude,
                            type = kind,
                            direction = row.optDouble("travelHeading").takeIf { it in 0.0..360.0 },
                            pointLimitKmh = row.optInt("speedLimitKmh", 0).takeIf { it in 1..200 },
                            validUntilMillis = row.optLong("validUntil", 0L).takeIf { it > 0L }
                        )
                    )
                }
            }
        } catch (error: Exception) {
            Log.w(TAG, "Não foi possível carregar os alertas da rota", error)
            hazards = emptyList()
            restrictions = emptyList()
        }
    }

    private fun requestLocationUpdates() {
        if (!hasLocationPermission() || updatesRequested) return
        try {
            val hasFineLocation = hasFineLocationPermission()
            if (hasFineLocation && manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                if(nativeMonitoringActive)continuity.recovery.requested(SystemClock.elapsedRealtime())
                manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper())
            }
            if (!nativeMonitoringActive && manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                manager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 3000L, 0f, this, Looper.getMainLooper())
            }
            updatesRequested = !nativeMonitoringActive || (hasFineLocation && manager.isProviderEnabled(LocationManager.GPS_PROVIDER))
            val lastKnownProvider = if (hasFineLocation) LocationManager.GPS_PROVIDER else LocationManager.NETWORK_PROVIDER
            if (!nativeMonitoringActive) manager.getLastKnownLocation(lastKnownProvider)?.let(::onLocationChanged)
        } catch (error: SecurityException) {
            Log.w(TAG, "Permissão de localização removida enquanto navegava", error)
            stopSelf()
        } catch (error: Exception) {
            Log.w(TAG, "Falha ao iniciar atualizações de localização", error)
        }
    }

    private fun hasLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun hasFineLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private var routingCatalog:NativeRoadCatalog?=null
    private var lastRefresh=0L
    override fun onProviderDisabled(provider:String) {
        if(provider==LocationManager.GPS_PROVIDER && nativeMonitoringActive) {
            updatesRequested=false
            continuity.stop()
            staleReported=true
            suspendReadings(false)
            NativeGnss.reset("Localização desligada")
            refreshNativeNotification()
        }
    }
    override fun onProviderEnabled(provider:String) {
        if(provider==LocationManager.GPS_PROVIDER && nativeMonitoringActive && !stopping && !updatesRequested) {
            continuity.begin()
            staleReported=false
            requestLocationUpdates()
        }
    }
    @Deprecated("Required by LocationListener on Android 8 and 9")
    override fun onStatusChanged(provider:String?,status:Int,extras:android.os.Bundle?)=Unit

    override fun onLocationChanged(location:Location)=processLocation(location,false)

    private fun processLocation(location:Location,backup:Boolean) {
        if(stopping)return
        var turn:TruckSpeech?=null
        val hasPreciseLocation = hasFineLocationPermission()
        if (nativeMonitoringActive) {
            if(!hasPreciseLocation || (!backup && (!updatesRequested || location.provider!=LocationManager.GPS_PROVIDER)) ||
                !location.hasAccuracy() || location.latitude !in -90.0..90.0 || location.longitude !in -180.0..180.0 ||
                !continuity.recovery.accept(SystemClock.elapsedRealtimeNanos(),location.elapsedRealtimeNanos,backup,location.accuracy))return
            continuity.accepted(location,backup)
            staleReported=false
            (NativeRadarCatalog.latest?:fixedSnapshot)?.takeIf {
                it!==fixedSnapshot || settingsRevision!=NativeAlertSettings.revision
            }?.let { data ->
                applyNativeSettings(data)
            }
            signal(when {
                location.accuracy>20f -> "Sinal impreciso • velocidade e radar suspensos"
                hazards.isEmpty() -> "GPS ativo • catálogo de radares indisponível"
                backup -> "GPS ativo • localização auxiliar do Android"
                else -> "Monitoramento GPS ativo"
            })
            NativeGnss.acceptFix(location)
            motion.acceptFix(location)
            if(TruckNavigation.active) {
                val now=System.currentTimeMillis()
                if(TruckNavigation.needsRefresh(now) && now-lastRefresh>60000) {
                    lastRefresh=now
                    if(routingCatalog==null)routingCatalog=NativeRoadCatalog(this){_,_->}
                    routingCatalog?.refresh(true)
                }
                turn=TruckNavigation.fix(this,location)
                TruckNavigation.route?.guidance?.profile?.let {
                    restrictionProfile=RestrictionRules.Profile(it.webType,it.axles,it.weight)
                    truckSpeedLimitKmh=it.speed
                }
            }
            refreshNativeNotification()
            if(location.accuracy>20f) {
                speedAlarm.stop()
                nativeRadarLimit=null
                nativeRadarIds=emptySet()
            }
            if (location.accuracy > 50f) {
                nativeStatus = "Sinal GNSS impreciso · alertas aguardando"
                return
            }
        }
        if (location.accuracy > if (hasPreciseLocation) 200f else 2500f) return
        lastLocation = location
        // Approximate location keeps the background GPS service alive, but its uncertainty is too
        // large to make a dependable radar/lombada distance estimate.
        val movementHeading = updateSafetyBearing(location)
        val heading = if (safetyOnly) movementHeading else null
        val approaches = if (location.accuracy <= 200f && (!safetyOnly || heading != null))
            findApproaches(location, heading) else Approaches(null,null)
        nativeRadarIds=approaches.matched
        val upcoming = approaches.nearest
        activeHazard = upcoming
        nativeRadarLimit=if(nativeMonitoringActive)
            approaches.radar?.pointLimitKmh?.let { RadarLimit(it,location.elapsedRealtimeNanos) } else null
        val speedKmh=location.takeIf { it.hasSpeed() && it.speed.isFinite() && it.speed>=0 }
            ?.let { kotlin.math.round(it.speed*3.6).toInt() }
        if(nativeMonitoringActive) {
            val camera=approaches.radar?.pointLimitKmh?.takeIf { cameraAlarm }
            val reading=speedKmh?.takeIf { location.accuracy<=20f }
            val warning=SpeedWarning.current(reading,personalLimit,camera)
            if(warning!=null && !speedAlarm.active)chime.stop()
            speedAlarm.update(warning,location.elapsedRealtimeNanos/1_000_000L,levels[2],mix.highlightSpeed)
        }

        val summary = if (upcoming == null) {
            "GPS ativo · ${speedKmh?.let { "$it km/h" } ?: "velocidade indisponível"}"
        } else {
            val distance = approaches.nearestMeters.toInt()
            val limit = effectiveLimit(upcoming)
            "${upcoming.label} a ${distance} m" + (limit?.let { " · ref. ${it} km/h" } ?: " · reduza a velocidade")
        }
        nativeStatus = summary
        if(!nativeMonitoringActive)notifications.notify(ONGOING_NOTIFICATION_ID,buildOngoingNotification(summary))
        if (alertsEnabled && backgroundEnabled && location.accuracy <= 200f) {
            // Keep the closest point on the dashboard. A nearer bump must not hide the radar.
            val radar=approaches.radar
            if(upcoming!=null && upcoming!==radar) {
                sendApproachAlertIfNeeded(upcoming,approaches.nearestMeters.toInt(),speedKmh,
                    quietBump=radar!=null && approaches.radarMeters<=RadarAlertPolicy.PERSISTENT_SOUND_METERS)
            }
            if(radar!=null)sendApproachAlertIfNeeded(radar,approaches.radarMeters.toInt(),speedKmh)
            if (weighEnabled) sendWeighAlerts(location, movementHeading)
            if (restrictionsEnabled && movementHeading != null) sendRestrictionAlerts(location, movementHeading)
            if (policeEnabled) {
                if (safetyOnly && heading != null) sendNearbyPolice(location, heading)
                else if (!safetyOnly) sendPoliceAlerts(location)
            }
        }
        // A nearby radar may stay in range for a minute. Let road speech go first, then
        // announce the current turn at its updated distance once the engine is free.
        turn?.let(::speakTurn)
    }

    private fun speakTurn(turn:TruckSpeech) {
        if(!nativeMonitoringActive || stopping || !ttsReady || !voiceEnabled || !hasFineLocationPermission())return
        if(NavigationVoice.audioIssue(this)!=null)return
        if(tts?.isSpeaking==false) {
            val engine=tts?:return
            val locale=TruckNavigation.route?.guidance?.language?.locale?:RouteLanguage.PT.locale
            // Speech requests snapshot the voice. Restore Portuguese for local hazard alerts.
            val other=locale!=RouteLanguage.PT.locale
            if((!other || engine.setLanguage(locale)>=0) &&
                speech.speak(engine,turn.text,mix.highlightTurns)==TextToSpeech.SUCCESS)
                turn.accepted()
            if(other)engine.setLanguage(RouteLanguage.PT.locale)
        }
    }

    private fun updateSafetyBearing(location: Location): Float? {
        if (location.accuracy > 80f) return null
        val previous = directionAnchor
        if (previous == null || location.time - previous.time > 60000L) {
            directionAnchor = Location(location)
            estimatedBearing = null
        } else {
            val distance = previous.distanceTo(location)
            val dt = (location.time - previous.time) / 1000.0
            if (distance >= maxOf(35f, location.accuracy) && dt > 0) {
                estimatedBearing = if (distance / dt >= 2.2) previous.bearingTo(location) else null
                bearingTime = location.time
                directionAnchor = Location(location)
            }
        }
        if (location.hasSpeed() && location.speed < 2.2f) return null
        if (location.hasBearing() && location.hasSpeed() && location.speed >= 2.2f) return location.bearing
        return estimatedBearing?.takeIf { location.time - bearingTime <= 20000L }
    }

    private fun sendRestrictionAlerts(location: Location, heading: Float) {
        if (location.accuracy > 80f) return
        val now = System.currentTimeMillis()
        for (restriction in restrictions) {
            val nearest = restriction.points.minOf { location.distanceTo(it) }
            if (nearest > 3000f) { restrictionNotified.remove(restriction.id); continue }
            val match = RestrictionRules.matches(restriction.rule, restrictionProfile)
            if (match == RestrictionRules.Match.NO) continue
            val target = restriction.points.map { point ->
                val distance = location.distanceTo(point)
                val angle = abs(((location.bearingTo(point) - heading + 540f) % 360f) - 180f)
                Triple(point, distance, angle)
            }.filter { (_, distance, angle) ->
                distance <= 2000f && (distance <= 100f || (angle <= 55f && distance * sin(angle * PI / 180) <= 500.0))
            }.minByOrNull { it.second } ?: continue
            val arrival = RestrictionRules.arrival(now, target.second.toDouble(),
                location.speed.toDouble().takeIf { location.hasSpeed() })
            val activeNow = RestrictionRules.active(restriction.rule, now)
            val activeAtArrival = RestrictionRules.active(restriction.rule, arrival)
            if (!activeNow && !activeAtArrival) continue
            val previous = restrictionNotified[restriction.id]
            if (previous != null && now - previous < 30*60000L) continue
            val id = "restriction-" + restriction.id
            val title = "Atenção: possível restrição de rodovia"
            val distanceText = if (target.second < 1000f) "${target.second.toInt()} m" else
                String.format(Locale("pt","BR"), "%.1f km", target.second/1000f)
            val kmText = if (restriction.km.isNotBlank()) " · KM " + restriction.km else ""
            val endText = if (restriction.endKm.isNotBlank()) " até " + restriction.endKm else ""
            val schedule = if (restriction.rule.start.isNotBlank()) " · ${restriction.rule.start}–${restriction.rule.end}" else ""
            val criteria = restriction.criteria.ifBlank { "restrição de horário" }
            val profileNote = if (match == RestrictionRules.Match.UNKNOWN) " Complete o perfil do veículo." else ""
            val timingNote = if (activeNow != activeAtArrival) " Confira o horário previsto de passagem." else ""
            val message = "${restriction.name}$kmText$endText · $distanceText · $criteria$schedule. Confira a sinalização.$profileNote$timingNote"
            val spoken=roadSpeechEnabled() && sayRoad("$title. ${restriction.name} a aproximadamente $distanceText. $criteria. Confira a sinalização.$profileNote")==TextToSpeech.SUCCESS
            roadAlert(title,message,id)
            // Retry on the next fix if the engine was still starting in a voice-only session.
            if(spoken || !nativeMonitoringActive || delivery==RoadDelivery.BELL || delivery==RoadDelivery.SYSTEM)
                restrictionNotified[restriction.id] = now
        }
    }

    private fun sendNearbyPolice(location: Location, heading: Float) {
        val now = System.currentTimeMillis()
        nearbyNotified.entries.removeAll { now - it.value > 6*3600000L }
        val candidate = nearbyPolice.asSequence()
            .filter { it.validUntil == 0L || it.validUntil > now }
            .map { point ->
                val target = Location("police").apply { latitude = point.lat; longitude = point.lng }
                val distance = location.distanceTo(target)
                val angle = abs(((location.bearingTo(target) - heading + 540f) % 360f) - 180f)
                if (distance > 15000f) nearbyNotified.remove(point.id)
                Triple(point, distance, angle)
            }
            .filter { (point,distance,angle) -> distance in 150f..10000f && angle <= 25f &&
                distance * sin(angle * PI / 180) <= 1000.0 && point.id !in nearbyNotified }
            .minByOrNull { it.second } ?: return
        val point = candidate.first
        val km = String.format(Locale("pt", "BR"), "%.1f", candidate.second / 1000f)
        val title = if (point.type == "police_base") "Base policial próxima" else "Fiscalização policial informada"
        val local = point.city.ifBlank { point.name }
        val message = "$local, aproximadamente $km km no sentido do deslocamento."
        roadAlert(title,message,point.id)
        nearbyNotified[point.id] = now
        if (roadSpeechEnabled()) sayRoad("$title. $message")
    }

    private data class Approaches(val nearest:Hazard?,val radar:Hazard?,val radarMeters:Float=Float.MAX_VALUE,
                                  val nearestMeters:Float=Float.MAX_VALUE,val matched:Set<String> = emptySet())

    private fun findApproaches(location: Location, safetyHeading: Float?): Approaches {
        val now=System.currentTimeMillis()
        val nearby=mutableSetOf<String>()
        var nearest:Hazard?=null
        var radar:Hazard?=null
        var nearestMeters=Float.MAX_VALUE
        var radarMeters=Float.MAX_VALUE
        val matched=mutableSetOf<String>()
        val route=if(nativeMonitoringActive)TruckNavigation.route else null
        if(radarRoad?.route!==route)radarRoad=route?.let(::RadarRoad)
        val road=radarRoad
        val heading=safetyHeading?.toDouble()?.takeIf { it.isFinite() && location.accuracy<=20f &&
            location.latitude in -85.0..85.0 && SystemClock.elapsedRealtimeNanos()-location.elapsedRealtimeNanos in 0L..5_000_000_000L }
        val origin=if(heading!=null && road!=null)road.locate(RoadPoint(location.latitude,location.longitude),
            heading,TruckNavigation.cursor?.meters) else null
        val target=Location("hazard")
        for(hazard in hazards) {
            if(!alertsEnabled || abs(hazard.latitude-location.latitude)>0.02 ||
                (hazard.validUntilMillis!=null && hazard.validUntilMillis<=now))continue
            val isRadar=hazard.type=="radar"
            if(if(isRadar)!radarEnabled else !bumpEnabled)continue
            target.latitude=hazard.latitude
            target.longitude=hazard.longitude
            val distance=location.distanceTo(target)
            val radius=if(isRadar && !nativeMonitoringActive)RadarAlertPolicy.FIRST_WARNING_METERS else warningDistanceM
            if(distance>radius+250)continue
            val angle=abs(((location.bearingTo(target)-(safetyHeading?:location.bearing)+540f)%360f)-180f)
            if(isRadar && safetyHeading!=null && radarPasses[hazard.id]?.passed(distance,angle)==true)
                radarPasses.remove(hazard.id)
            nearby.add(hazard.id)
            if(distance>radius)continue
            if(isRadar && nativeMonitoringActive) {
                if(heading==null || hazard.latitude !in -85.0..85.0 || hazard.longitude !in -180.0..180.0)continue
                val ahead=if(road==null)RadarRoad.straight(distance,angle,heading,hazard.direction)
                    else if(origin!=null)road.ahead(origin,RoadPoint(hazard.latitude,hazard.longitude),hazard.direction,radius)
                    else null
                if(ahead==null || ahead<RadarAlertPolicy.MIN_APPROACH_DISTANCE_METERS)continue
                matched.add(hazard.id)
                if(ahead<nearestMeters){nearest=hazard;nearestMeters=ahead}
                if(ahead<radarMeters){radar=hazard;radarMeters=ahead}
                continue
            }
            if(distance<RadarAlertPolicy.MIN_APPROACH_DISTANCE_METERS)continue
            val ahead=if(safetyOnly)safetyHeading!=null && angle<=65f
                else !location.hasBearing() || location.speed<=2.2f || angle<=100f
            if(!ahead)continue
            if(distance<nearestMeters){nearest=hazard;nearestMeters=distance}
            if(isRadar && distance<radarMeters){radar=hazard;radarMeters=distance}
        }
        bumpStages.keys.retainAll(nearby)
        radarPasses.keys.retainAll(nearby)
        return Approaches(nearest,radar,radarMeters,nearestMeters,matched)
    }

    private fun effectiveLimit(hazard: Hazard): Int? {
        val configured = truckSpeedLimitKmh
        val posted = hazard.pointLimitKmh
        return when {
            configured != null && posted != null -> min(configured, posted)
            configured != null -> configured
            posted != null -> posted
            else -> null
        }
    }

    private fun sendApproachAlertIfNeeded(hazard: Hazard, distance: Int, speedKmh: Int?, quietBump:Boolean=false) {
        val limit = effectiveLimit(hazard)
        val speeding = limit != null && speedKmh != null && speedKmh > limit
        val title = if (speeding) "Reduza a velocidade · ${hazard.label}" else "${hazard.label} à frente"
        val text = "$distance m" + (limit?.let { " · referência $it km/h" } ?: " · reduza a velocidade") +
            (if (speeding) " · velocidade atual $speedKmh km/h" else "")

        if (hazard.type == "radar") {
            val pass=radarPasses.getOrPut(hazard.id){ RadarPass() }
            val notify=pass.notifyAt(distance)
            val near=RadarAlertPolicy.isPersistentSoundActive(distance)
            if(notify)roadAlert(if(near && !nativeMonitoringActive)"Alerta sonoro de radar" else title,text,hazard.id,true)
            val now=SystemClock.elapsedRealtime()
            if (pass.voiceDue(now) && roadSpeechEnabled()) {
                val accepted=sayRoad(RadarAlertPolicy.radarVoiceMessage(limit,speedKmh,distance))==TextToSpeech.SUCCESS
                pass.voiceResult(now,accepted)
            }
            if (audioEnabled && !speedAlarm.active && RadarAlertPolicy.shouldPlayPersistentSound(distance,now,pass.lastChime)) {
                if(chime.play(RadarTone.samples,levels[2],nativeMonitoringActive,nativeMonitoringActive && mix.highlightBeeps))pass.lastChime=now
            }
            return
        }

        val level = when {
            distance <= warningDistanceM * .2 -> 2
            distance <= warningDistanceM * .5 -> 1
            else -> 0
        }
        val previous = bumpStages[hazard.id] ?: -1
        if (level <= previous) return
        bumpStages[hazard.id] = level
        roadAlert(title,text,hazard.id,true)
        if(quietBump)return
        if (audioEnabled) playChime(level)
        if (previous < 0 && roadSpeechEnabled()) {
            val voiceText = "${hazard.label} a $distance metros." +
                (limit?.let { " Velocidade de referência: $it quilômetros por hora." }
                    ?: " Reduza a velocidade ao se aproximar.")
            sayRoad(voiceText)
        }
    }

    private fun voiceAllowed()=NavigationVoice.audioIssue(this)==null
    private fun roadSpeechEnabled()=if(nativeMonitoringActive)
        ttsReady && delivery!=RoadDelivery.BELL && voiceAllowed()
    else ttsReady && voiceEnabled

    private fun playChime(level:Int) {
        if(speedAlarm.active || levels[level]<=0)return
        val notes = arrayOf(intArrayOf(523,659,784), intArrayOf(659,784,988), intArrayOf(784,988,1175,988))[level]
        val rate = RadarTone.RATE
        val duration = .26
        val step = .19
        val pcm = ShortArray((rate * ((notes.size-1)*step + duration)).toInt())
        for (i in pcm.indices) {
            var sample = 0.0
            val time = i.toDouble()/rate
            for (n in notes.indices) {
                val t = time - n*step
                if (t >= 0 && t < duration) {
                    val envelope = min(t/.025,1.0) * exp(-12*t) * min((duration-t)/.03,1.0)
                    sample += sin(2*PI*notes[n]*t)*envelope
                }
            }
            pcm[i] = (sample * 10000).toInt().coerceIn(-32767,32767).toShort()
        }
        chime.play(pcm,levels[level],nativeMonitoringActive,nativeMonitoringActive && mix.highlightBeeps)
    }

    private fun projectWeighPoint(lat: Double, lng: Double): Pair<Double, Double>? {
        if (routePoints.size < 2) return null
        var nearest = Double.POSITIVE_INFINITY
        var along = 0.0
        for (i in 0 until routePoints.lastIndex) {
            val a = routePoints[i]; val b = routePoints[i+1]
            val scale = 111320*cos((a.lat+b.lat+lat)/3*PI/180)
            val dx = (b.lng-a.lng)*scale; val dy = (b.lat-a.lat)*111320
            val px = (lng-a.lng)*scale; val py = (lat-a.lat)*111320
            val denominator = dx*dx+dy*dy
            val fraction = if (denominator > 0) ((px*dx+py*dy)/denominator).coerceIn(0.0,1.0) else 0.0
            val distance = sqrt((px-dx*fraction)*(px-dx*fraction)+(py-dy*fraction)*(py-dy*fraction))
            if (distance < nearest) { nearest = distance; along = a.along+(b.along-a.along)*fraction }
        }
        return nearest to along
    }

    private fun sendWeighAlerts(location: Location, heading: Float?) {
        if (weighAlerts.isEmpty() || location.accuracy > 200f) return
        val now = System.currentTimeMillis()
        val onRoute = if (!safetyOnly && routePoints.size >= 2) projectWeighPoint(location.latitude, location.longitude) else null
        for (alert in weighAlerts) {
            if (alert.validUntil <= now) continue
            val target = Location("weigh").apply { latitude = alert.lat; longitude = alert.lng }
            val direct = location.distanceTo(target)
            if (direct > 11000f) continue
            val distance: Int
            if (!safetyOnly && routePoints.size >= 2) {
                val projected = projectWeighPoint(alert.lat, alert.lng) ?: continue
                if (onRoute == null || onRoute.first > 500 || projected.first > 350) continue
                distance = (projected.second-onRoute.second).toInt()
            } else {
                if (heading == null) continue
                val angle = abs(((location.bearingTo(target)-heading+540f)%360f)-180f)
                if (angle > 35f || direct*sin(angle*PI/180) > 1500.0) continue
                distance = direct.toInt()
            }
            val stage = WeighStationAlertPolicy.nextStage(distance, weighStages[alert.id] ?: -1) ?: continue
            weighStages[alert.id] = stage
            val age = ((now-alert.observedAt)/60000).coerceAtLeast(0)
            val message = "Balança móvel a ${WeighStationAlertPolicy.distanceText(distance)}. Relato de $age minutos atrás. Confira a sinalização."
            roadAlert("Balança móvel à frente",message,alert.id)
            if (audioEnabled) playChime(min(stage, 2))
            if (roadSpeechEnabled()) sayRoad(message)
        }
    }

    private fun sendPoliceAlerts(location: Location) {
        if (routePoints.size < 2 || policeAlerts.isEmpty()) return
        val now = System.currentTimeMillis()
        var nearest = Double.POSITIVE_INFINITY
        var along = 0.0
        for (i in 0 until routePoints.lastIndex) {
            val a = routePoints[i]; val b = routePoints[i+1]
            val scale = 111320*cos((a.lat+b.lat+location.latitude)/3*PI/180)
            val dx = (b.lng-a.lng)*scale; val dy = (b.lat-a.lat)*111320
            val px = (location.longitude-a.lng)*scale; val py = (location.latitude-a.lat)*111320
            val denominator = dx*dx+dy*dy
            val fraction = if (denominator > 0) ((px*dx+py*dy)/denominator).coerceIn(0.0,1.0) else 0.0
            val distance = sqrt((px-dx*fraction)*(px-dx*fraction)+(py-dy*fraction)*(py-dy*fraction))
            if (distance < nearest) { nearest = distance; along = a.along+(b.along-a.along)*fraction }
        }
        if (nearest > 5000) return
        for (alert in policeAlerts) {
            val remaining = alert.along-along
            if (alert.validUntil <= now || remaining <= 0 || remaining > 100000 || alert.id in policeNotified) continue
            val km = kotlin.math.ceil(remaining/1000).toInt()
            val age = ((now-alert.timestamp)/60000).coerceAtLeast(0)
            val message="Aproximadamente $km km à frente · último alerta há $age min."
            roadAlert("Fiscalização policial na rota",message,alert.id)
            if(nativeMonitoringActive && roadSpeechEnabled())
                sayRoad("Fiscalização policial na rota. $message")
            policeNotified.add(alert.id)
        }
    }

    @Suppress("DEPRECATION")
    private fun vibrateBriefly() {
        val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        if (!vibrator.hasVibrator()) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) vibrator.vibrate(VibrationEffect.createOneShot(100, 120))
        else vibrator.vibrate(100)
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        notifications.createNotificationChannel(
            NotificationChannel(CHANNEL_NAVIGATION, "Navegação ativa", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Mostra que o GPS está acompanhando uma viagem iniciada pelo motorista."
                setShowBadge(false)
            }
        )
        notifications.createNotificationChannel(
            NotificationChannel(CHANNEL_ALERTS, "Avisos de estrada", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Avisos de radares, lombadas, restrições de rodovia e fiscalização durante o deslocamento."
                enableVibration(true)
                setSound(android.provider.Settings.System.DEFAULT_NOTIFICATION_URI, android.media.AudioAttributes.Builder()
                    .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_EVENT)
                    .build())
            }
        )
    }

    private fun buildOngoingNotification(text: String, trip:TripNotificationData?=null): Notification {
        val stopIntent = PendingIntent.getService(
            this, if(trip!=null)END_TRIP_REQUEST_CODE else STOP_REQUEST_CODE,
            Intent(this, NavigationLocationService::class.java).setAction(if(trip!=null)ACTION_END_TRIP else ACTION_STOP),
            pendingIntentFlags()
        )
        val openIntent = PendingIntent.getActivity(
            this, OPEN_REQUEST_CODE,
            Intent(this, NativeMapActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            pendingIntentFlags()
        )
        val builder=NotificationCompat.Builder(this, CHANNEL_NAVIGATION)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(trip?.title?:if (safetyOnly) "GPS Caminhoneiro Seguro · monitoramento ativo" else "GPS Caminhoneiro Seguro · viagem ativa")
            .setContentText(trip?.summary?:text)
            .setSilent(true)
            .setContentIntent(openIntent)
            .addAction(android.R.drawable.ic_media_pause, if(trip!=null || !safetyOnly) "Encerrar viagem" else "Parar monitoramento", stopIntent)
            .setCategory(if(trip!=null)NotificationCompat.CATEGORY_NAVIGATION else NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
        if(trip!=null)builder.setStyle(NotificationCompat.BigTextStyle().bigText(trip.details))
            .setShowWhen(false)
        return builder.build()
    }

    private fun roadAlert(title:String,text:String,id:String,hazard:Boolean=false) {
        if(nativeMonitoringActive) {
            // The map already displays the live distance for radars and bumps.
            if(!hazard)nativeRoadNotice=RoadNotice(title,text,SystemClock.elapsedRealtime())
            when(delivery) {
                RoadDelivery.VOICE,RoadDelivery.BEEPS -> return
                RoadDelivery.BELL -> { RoadAlerts.record(id,title,text);return }
                RoadDelivery.SYSTEM -> Unit
            }
        }
        if(!NotificationManagerCompat.from(this).areNotificationsEnabled())return
        val notificationId=if(nativeMonitoringActive)ALERT_NOTIFICATION_BASE
            else ALERT_NOTIFICATION_BASE+id.hashCode().ushr(1)%100000
        notifications.notify(notificationId,buildAlertNotification(title,text,id,nativeMonitoringActive || hazard))
    }

    private fun buildAlertNotification(title: String, text: String, alertId: String, silent: Boolean = false): Notification {
        val soundCategory = when {
            title.contains("radar", true) || title.contains("lombada", true) -> "radar"
            title.contains("polícia", true) || title.contains("policia", true) || title.contains("PRF", true) || title.contains("PMRv", true) -> "policia"
            else -> "geral"
        }
        val soundChannel = NotificationSoundPlayer.channelFor(this, CHANNEL_ALERTS, soundCategory, "Avisos de estrada")
        if (!silent) NotificationSoundPlayer.play(this, soundCategory)
        val openIntent = PendingIntent.getActivity(
            this, alertId.hashCode(),
            Intent(this, NativeMapActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            pendingIntentFlags()
        )
        return NotificationCompat.Builder(this, soundChannel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(openIntent)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setTimeoutAfter(if(nativeMonitoringActive)30000L else 0L)
            .setSilent(silent)
            .build()
    }

    private fun pendingIntentFlags(): Int =
        PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)

    override fun onDestroy() {
        continuity.stop()
        TruckNavigation.onGuidanceReady=null
        TruckNavigation.stop()
        nativeRadarLimit=null
        nativeRadarIds=emptySet()
        if(nativeMonitoringActive || stopping)RoadAlerts.dismissSystem(this)
        stopping=true
        RoadAlerts.clear()
        nativeRoadNotice=null
        routingCatalog?.close()
        watchdogHandler.removeCallbacks(watchdog)
        nativeMonitoringActive = false
        if (motionStarted) motion.stop()
        motionStarted = false
        nativeMotion = null
        if (gnssRegistered) runCatching { manager.unregisterGnssStatusCallback(gnssCallback) }
        gnssRegistered = false
        NativeGnss.reset("Monitoramento desligado")
        nativeStatus = "Monitoramento desligado."
        runCatching { manager.removeUpdates(this) }
        chime.stop()
        speedAlarm.stop()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        speech.clear();tts?.stop(); tts?.shutdown(); tts = null; ttsReady = false
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private data class RoadRestriction(val id: String, val name: String, val city: String,
        val km: String, val endKm: String, val criteria: String, val isSegment: Boolean,
        val points: List<Location>, val rule: RestrictionRules.Rule)

    private data class NearbyPolice(val id: String, val lat: Double, val lng: Double, val name: String, val city: String, val type: String, val validUntil: Long)
    private data class WeighAlert(val id: String, val lat: Double, val lng: Double, val observedAt: Long, val validUntil: Long)
    private data class RoutePoint(val lat: Double, val lng: Double, val along: Double)
    private data class PoliceAlert(val id: String, val along: Double, val validUntil: Long, val timestamp: Long)

    private data class Hazard(
        val id: String,
        val latitude: Double,
        val longitude: Double,
        val type: String,
        val pointLimitKmh: Int?,
        val direction:Double?,
        val validUntilMillis: Long? = null
    ) {
        val label: String get() = if (type == "radar") "Radar" else "Lombada"
    }

    companion object {
        const val ACTION_START = "com.gpscaminhoneiroseguro.action.START_NAVIGATION"
        const val ACTION_STOP = "com.gpscaminhoneiroseguro.action.STOP_NAVIGATION"
        private const val ACTION_END_TRIP = "com.gpscaminhoneiroseguro.action.END_TRIP"
        const val EXTRA_PAYLOAD = "navigation_payload"
        const val EXTRA_NATIVE_CATALOG = "native_catalog"
        private const val KEY_NATIVE = "native_catalog_active"
        var nativeMotion: NativeMotion? = null
            private set
        data class RoadNotice(val title: String, val message: String, val createdAt: Long)
        @Volatile var nativeRoadNotice: RoadNotice? = null
            private set
        data class RadarLimit(val kmh:Int,val fixTimeNanos:Long)
        @Volatile var nativeRadarIds:Set<String> = emptySet()
            private set
        @Volatile var nativeRadarLimit:RadarLimit?=null
            private set
        @Volatile var nativeVoiceEnabled=true
            private set
        @Volatile var nativeMonitoringActive = false
            private set
        @Volatile var nativeStatus = "Monitoramento desligado."
            private set
        private const val TAG = "GpsNavigationService"
        private const val PREFERENCES = "navigation_service"
        private const val KEY_PAYLOAD = "payload"
        private const val CHANNEL_NAVIGATION = "navigation-active"
        internal const val CHANNEL_ALERTS = "road-alerts"
        private const val ONGOING_NOTIFICATION_ID = 5301
        private const val ALERT_NOTIFICATION_BASE = 5400
        private const val STOP_REQUEST_CODE = 5302
        private const val OPEN_REQUEST_CODE = 5303
        private const val END_TRIP_REQUEST_CODE = 5304
    }
}

