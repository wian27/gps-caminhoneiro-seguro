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
import android.location.LocationListener
import android.location.LocationManager
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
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
    private var warningDistanceM = 1000
    private var audioEnabled = true
    private var lastLocation: Location? = null
    private var activeHazard: Hazard? = null
    private var lastApproachNotificationAt = mutableMapOf<String, Long>()
    private var lastSpeedBeepAt = 0L
    private var toneGenerator: ToneGenerator? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()
        toneGenerator = runCatching { ToneGenerator(AudioManager.STREAM_NOTIFICATION, 75) }.getOrNull()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (intent?.action == ACTION_START) {
            val payload = intent.getStringExtra(EXTRA_PAYLOAD).orEmpty()
            getSharedPreferences(PREFERENCES, MODE_PRIVATE).edit().putString(KEY_PAYLOAD, payload).apply()
            parsePayload(payload)
        } else if (hazards.isEmpty()) {
            val saved = getSharedPreferences(PREFERENCES, MODE_PRIVATE).getString(KEY_PAYLOAD, null)
            if (!saved.isNullOrBlank()) parsePayload(saved)
        }

        if (!hasLocationPermission()) {
            stopSelf()
            return START_NOT_STICKY
        }

        val ongoing = buildOngoingNotification("Obtendo localização precisa…")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceCompat.startForeground(
                this,
                ONGOING_NOTIFICATION_ID,
                ongoing,
                android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
            )
        } else {
            startForeground(ONGOING_NOTIFICATION_ID, ongoing)
        }

        requestLocationUpdates()
        return START_STICKY
    }

    private fun parsePayload(payload: String) {
        try {
            val root = JSONObject(payload)
            truckSpeedLimitKmh = root.optInt("truckSpeedLimitKmh", 0).takeIf { it in 1..200 }
            warningDistanceM = root.optInt("warningDistanceM", 1000).coerceIn(300, 3000)
            audioEnabled = root.optBoolean("audioEnabled", true)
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
                            pointLimitKmh = row.optInt("speedLimitKmh", 0).takeIf { it in 1..200 },
                            validUntilMillis = row.optLong("validUntil", 0L).takeIf { it > 0L }
                        )
                    )
                }
            }
        } catch (error: Exception) {
            Log.w(TAG, "Não foi possível carregar os alertas da rota", error)
            hazards = emptyList()
        }
    }

    private fun requestLocationUpdates() {
        if (!hasLocationPermission()) return
        try {
            val hasFineLocation = hasFineLocationPermission()
            if (hasFineLocation && manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper())
            }
            if (manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                manager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 3000L, 0f, this, Looper.getMainLooper())
            }
            val lastKnownProvider = if (hasFineLocation) LocationManager.GPS_PROVIDER else LocationManager.NETWORK_PROVIDER
            manager.getLastKnownLocation(lastKnownProvider)?.let(::onLocationChanged)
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

    override fun onLocationChanged(location: Location) {
        val hasPreciseLocation = hasFineLocationPermission()
        if (location.accuracy > if (hasPreciseLocation) 200f else 2500f) return
        lastLocation = location
        // Approximate location keeps the background GPS service alive, but its uncertainty is too
        // large to make a dependable radar/lombada distance estimate.
        val upcoming = if (location.accuracy <= 200f) findNearestHazard(location) else null
        activeHazard = upcoming
        val speedKmh = (location.speed * 3.6f).toInt().takeIf { location.hasSpeed() }

        val summary = if (upcoming == null) {
            "GPS ativo · ${speedKmh?.let { "$it km/h" } ?: "velocidade indisponível"}"
        } else {
            val distance = location.distanceTo(Location("hazard").apply {
                latitude = upcoming.latitude
                longitude = upcoming.longitude
            }).toInt()
            val limit = effectiveLimit(upcoming)
            "${upcoming.label} a ${distance} m" + (limit?.let { " · ref. ${it} km/h" } ?: " · reduza a velocidade")
        }
        notifications.notify(ONGOING_NOTIFICATION_ID, buildOngoingNotification(summary))
        upcoming?.let { sendApproachAlertIfNeeded(it, location, speedKmh) }
    }

    private fun findNearestHazard(location: Location): Hazard? {
        val now = System.currentTimeMillis()
        return hazards.asSequence()
            .filter { it.validUntilMillis == null || it.validUntilMillis > now }
            .map { hazard ->
                val target = Location("hazard").apply {
                    latitude = hazard.latitude
                    longitude = hazard.longitude
                }
                hazard to (location.distanceTo(target) to location.bearingTo(target))
            }
            .filter { (_, measurements) ->
                val (distance, bearingToHazard) = measurements
                val headingDifference = abs(((bearingToHazard - location.bearing + 540f) % 360f) - 180f)
                distance <= warningDistanceM + 250 && distance >= 15 &&
                    (!location.hasBearing() || location.speed <= 2.2f || headingDifference <= 100f)
            }
            .minByOrNull { it.second.first }
            ?.first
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

    private fun sendApproachAlertIfNeeded(hazard: Hazard, location: Location, speedKmh: Int?) {
        val target = Location("hazard").apply {
            latitude = hazard.latitude
            longitude = hazard.longitude
        }
        val distance = location.distanceTo(target).toInt()
        val now = System.currentTimeMillis()
        val limit = effectiveLimit(hazard)
        val speedingBy = if (limit != null && speedKmh != null) speedKmh - limit else 0
        val previous = lastApproachNotificationAt[hazard.id] ?: 0L
        val interval = when {
            distance <= 500 && speedingBy >= 20 -> 4_000L
            distance <= 500 && speedingBy >= 10 -> 7_000L
            distance <= 500 && speedingBy > 0 -> 10_000L
            previous == 0L -> Long.MAX_VALUE
            else -> Long.MAX_VALUE
        }

        if (previous == 0L || (interval != Long.MAX_VALUE && now - previous >= interval)) {
            val speedText = limit?.let { "Referência para seu caminhão: $it km/h." } ?: "Reduza a velocidade ao se aproximar."
            val title = if (speedingBy > 0 && distance <= 500) "Reduza a velocidade" else "${hazard.label} à frente"
            val body = "${distance} m. $speedText" + (if (speedingBy > 0) " Você está cerca de $speedingBy km/h acima." else "")
            notifications.notify(alertNotificationId(hazard.id, now, interval), buildAlertNotification(title, body, hazard.id))
            lastApproachNotificationAt[hazard.id] = now
        }

        if (audioEnabled && distance <= 500 && speedingBy > 0) {
            val beepInterval = when {
                speedingBy >= 20 -> 900L
                speedingBy >= 10 -> 1400L
                else -> 2000L
            }
            if (now - lastSpeedBeepAt >= beepInterval) {
                toneGenerator?.startTone(ToneGenerator.TONE_PROP_BEEP, 180)
                vibrateBriefly()
                lastSpeedBeepAt = now
            }
        }
    }

    private fun alertNotificationId(id: String, now: Long, interval: Long): Int {
        val bucket = if (interval == Long.MAX_VALUE) 0 else (now / interval).toInt()
        return ALERT_NOTIFICATION_BASE + (id.hashCode() xor bucket).ushr(1) % 100000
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
                description = "Avisos próximos de radares e lombadas durante a viagem."
                enableVibration(true)
                setSound(android.provider.Settings.System.DEFAULT_NOTIFICATION_URI, android.media.AudioAttributes.Builder()
                    .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_EVENT)
                    .build())
            }
        )
    }

    private fun buildOngoingNotification(text: String): Notification {
        val stopIntent = PendingIntent.getActivity(
            this, STOP_REQUEST_CODE,
            Intent(this, MainActivity::class.java).setAction(ACTION_STOP).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            pendingIntentFlags()
        )
        val openIntent = PendingIntent.getActivity(
            this, OPEN_REQUEST_CODE,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            pendingIntentFlags()
        )
        return NotificationCompat.Builder(this, CHANNEL_NAVIGATION)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("GPS Caminhoneiro Seguro · viagem ativa")
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(openIntent)
            .addAction(android.R.drawable.ic_media_pause, "Encerrar viagem", stopIntent)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    private fun buildAlertNotification(title: String, text: String, alertId: String): Notification {
        val openIntent = PendingIntent.getActivity(
            this, alertId.hashCode(),
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            pendingIntentFlags()
        )
        return NotificationCompat.Builder(this, CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(openIntent)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
    }

    private fun pendingIntentFlags(): Int =
        PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)

    override fun onDestroy() {
        runCatching { manager.removeUpdates(this) }
        toneGenerator?.release()
        toneGenerator = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private data class Hazard(
        val id: String,
        val latitude: Double,
        val longitude: Double,
        val type: String,
        val pointLimitKmh: Int?,
        val validUntilMillis: Long? = null
    ) {
        val label: String get() = if (type == "radar") "Radar" else "Lombada"
    }

    companion object {
        const val ACTION_START = "com.gpscaminhoneiroseguro.action.START_NAVIGATION"
        const val ACTION_STOP = "com.gpscaminhoneiroseguro.action.STOP_NAVIGATION"
        const val EXTRA_PAYLOAD = "navigation_payload"
        private const val TAG = "GpsNavigationService"
        private const val PREFERENCES = "navigation_service"
        private const val KEY_PAYLOAD = "payload"
        private const val CHANNEL_NAVIGATION = "navigation-active"
        private const val CHANNEL_ALERTS = "road-alerts"
        private const val ONGOING_NOTIFICATION_ID = 5301
        private const val ALERT_NOTIFICATION_BASE = 5400
        private const val STOP_REQUEST_CODE = 5302
        private const val OPEN_REQUEST_CODE = 5303
    }
}
