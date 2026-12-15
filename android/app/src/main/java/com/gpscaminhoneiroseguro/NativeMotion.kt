package com.gpscaminhoneiroseguro

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.os.SystemClock
import kotlin.math.sqrt
import kotlin.math.abs
import kotlin.math.roundToInt

/** Diagnostics only: device axes are not calibrated to truck axes. */
class NativeMotion(context: Context) : SensorEventListener {
    private val manager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val linear = manager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION)
    private val acceleration = manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    private val gyro = manager.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
    private var anchor: Location? = null
    private var accel = Float.NaN
    private var rotation = Float.NaN
    private var accelAt = 0L
    private var gyroAt = 0L
    private var accelActive = false
    private var gyroActive = false
    fun start() {
        stop()
        (linear ?: acceleration)?.let { accelActive = manager.registerListener(this, it, SensorManager.SENSOR_DELAY_NORMAL) }
        gyro?.let { gyroActive = manager.registerListener(this, it, SensorManager.SENSOR_DELAY_NORMAL) }
    }
    fun stop() {
        manager.unregisterListener(this)
        anchor = null; accel = Float.NaN; rotation = Float.NaN
        accelAt = 0; gyroAt = 0; accelActive = false; gyroActive = false
    }
    fun acceptFix(fix: Location) {
        anchor = if (fix.hasSpeed() && fix.speed.isFinite() && fix.speed in 0f..45f &&
            fix.hasBearing() && fix.bearing.isFinite() && fix.accuracy <= 25f) Location(fix) else null
    }
    override fun onSensorChanged(event: SensorEvent) {
        if (event.values.size < 3) return
        val x = event.values[0]; val y = event.values[1]; val z = event.values[2]
        val magnitude = sqrt(x*x+y*y+z*z)
        if (!magnitude.isFinite()) return
        when (event.sensor.type) {
            Sensor.TYPE_LINEAR_ACCELERATION -> { accel = magnitude; accelAt = SystemClock.elapsedRealtime() }
            Sensor.TYPE_ACCELEROMETER -> { accel = abs(magnitude - SensorManager.GRAVITY_EARTH); accelAt = SystemClock.elapsedRealtime() }
            Sensor.TYPE_GYROSCOPE -> { rotation = magnitude; gyroAt = SystemClock.elapsedRealtime() }
        }
    }
    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    fun summary(): String {
        val now = SystemClock.elapsedRealtime()
        val movement = if (accelActive && accel.isFinite() && now-accelAt in 0L..3000L)
            "%.2f m/s²".format(java.util.Locale.US, accel) else "indisponível"
        val turn = if (gyroActive && rotation.isFinite() && now-gyroAt in 0L..3000L)
            "%.2f rad/s".format(java.util.Locale.US, rotation) else "indisponível"
        val distance = anchor?.let {
            val dt = (SystemClock.elapsedRealtimeNanos()-it.elapsedRealtimeNanos)/1e9
            if (dt in 2.0..8.0) (it.speed*dt).roundToInt() else null
        }
        return "Aceleração (aparelho): $movement\nRotação (aparelho): $turn\n" +
            if (distance != null) "Projeção experimental desde a última posição: $distance m (velocidade constante; não usada em alertas)"
            else "Projeção de deslocamento: indisponível"
    }
}
