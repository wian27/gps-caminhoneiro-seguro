package com.gpscaminhoneiroseguro

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.location.*
import android.os.*
import org.json.JSONObject
import org.json.JSONArray

/** Experimental, opt-in, device-local journey recorder. Independent of navigation alerts. */
class JourneyRecorderService : Service(), LocationListener {
    companion object {
        private const val CHANNEL = "ws_journey_recording"
        private const val NOTIFICATION = 7291
        @Volatile private var running = false
        private fun prefs(c: Context) = c.getSharedPreferences("ws_journey_recorder", Context.MODE_PRIVATE)
        fun summary(c: Context): String {
            val p = prefs(c)
            val state = p.getString("state", "idle") ?: "idle"
            val now = System.currentTimeMillis()
            val since = p.getLong("since", now)
            val elapsed = if (running && state == "work") (now - since).coerceAtLeast(0L) else 0L
            val pause = if (running && state == "pause") (now - since).coerceAtLeast(0L) else 0L
            return JSONObject().put("state", if (!running && state in listOf("work","pause")) "interrupted" else state)
                .put("workMs", p.getLong("workMs",0L)+elapsed)
                .put("pauseMs", p.getLong("pauseMs",0L)+pause)
                .put("startedAt", p.getLong("id",0L))
                .put("samples",p.getInt("samples",0))
                .put("distanceM",p.getFloat("distanceM",0f).toDouble())
                .put("lastFix",p.getLong("lastFix",0L)).toString()
        }
        fun history(c: Context): String {
            val out = JSONArray()
            Store(c).use { store ->
                store.readableDatabase.rawQuery("SELECT id,ended,work,pause,distance,samples FROM journeys WHERE ended IS NOT NULL ORDER BY id DESC LIMIT 30",null).use { rows ->
                    while(rows.moveToNext()) out.put(JSONObject().put("startedAt",rows.getLong(0)).put("endedAt",rows.getLong(1))
                        .put("workMs",rows.getLong(2)).put("pauseMs",rows.getLong(3)).put("distanceM",rows.getDouble(4)).put("samples",rows.getInt(5)))
                }
            }
            return out.toString()
        }
        fun clear(c: Context): Boolean {
            if (running) return false
            Store(c).use { store -> store.writableDatabase.execSQL("DELETE FROM samples"); store.writableDatabase.execSQL("DELETE FROM journeys") }
            return prefs(c).edit().clear().commit()
        }
    }
    private class Store(c: Context): SQLiteOpenHelper(c,"ws_journey_recorder.db",null,1) {
        override fun onCreate(db: SQLiteDatabase) {
            db.execSQL("CREATE TABLE journeys(id INTEGER PRIMARY KEY, ended INTEGER, work INTEGER DEFAULT 0, pause INTEGER DEFAULT 0, distance REAL DEFAULT 0, samples INTEGER DEFAULT 0)")
            db.execSQL("CREATE TABLE samples(journey INTEGER NOT NULL, t INTEGER NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, altitude REAL, speed REAL, accuracy REAL, PRIMARY KEY(journey,t))")
        }
        override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {}
    }
    private val p by lazy { prefs(this) }
    private val store by lazy { Store(this) }
    private val manager by lazy { getSystemService(LOCATION_SERVICE) as LocationManager }
    private var previous: Location? = null
    private var lastSampleElapsed = 0L
    private var subscribed = false
    override fun onBind(intent: Intent?) = null
    private fun notification(): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(NotificationChannel(CHANNEL,"Registro de jornada",NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this,0,Intent(this,MainActivity::class.java),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val stop = PendingIntent.getService(this,1,Intent(this,JourneyRecorderService::class.java).setAction("finish"),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this,CHANNEL) else Notification.Builder(this)
        return b.setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("Jornada na Estrada")
            .setContentText("Registro local de localização ativo").setOngoing(true).setContentIntent(open)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel,"Encerrar",stop).build()
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: return START_NOT_STICKY
        if (action == "finish") {
            if (running) finish()
            stopSelf(); return START_NOT_STICKY
        }
        if (action == "pause" || action == "resume") {
            if (running) change(if(action=="pause") "pause" else "work")
            return START_NOT_STICKY
        }
        if (action != "start" || running) return START_NOT_STICKY
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED ||
            !manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) { stopSelf(); return START_NOT_STICKY }
        startForeground(NOTIFICATION,notification())
        val now = System.currentTimeMillis()
        val old = p.getLong("id",0L)
        // An unexpected process death never silently counts the missing interval.
        if (old > 0 && p.getString("state","") in listOf("work","pause","interrupted")) {
            store.writableDatabase.execSQL("UPDATE journeys SET ended=?,work=?,pause=?,distance=?,samples=? WHERE id=? AND ended IS NULL",
                arrayOf<Any>(p.getLong("checkpoint",old),p.getLong("workMs",0),p.getLong("pauseMs",0),p.getFloat("distanceM",0f),p.getInt("samples",0),old))
        }
        store.writableDatabase.execSQL("INSERT INTO journeys(id) VALUES(?)",arrayOf<Any>(now))
        p.edit().clear().putLong("id",now).putLong("since",now).putLong("checkpoint",now).putString("state","work").commit()
        running = true
        try {
            manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000L,0f,this,Looper.getMainLooper())
            subscribed = true
        } catch (_: SecurityException) { finish(); stopSelf() }
        catch (_: IllegalArgumentException) { finish(); stopSelf() }
        return START_NOT_STICKY
    }
    private fun checkpoint(now: Long, next: String) {
        val old = p.getString("state","idle")
        val delta=(now-p.getLong("since",now)).coerceAtLeast(0L)
        val e=p.edit().putLong("since",now).putLong("checkpoint",now).putString("state",next)
        if(old=="work") e.putLong("workMs",p.getLong("workMs",0L)+delta)
        if(old=="pause") e.putLong("pauseMs",p.getLong("pauseMs",0L)+delta)
        e.commit()
    }
    private fun change(next: String) { if(p.getString("state","")==next)return; checkpoint(System.currentTimeMillis(),next) }
    private fun finish() {
        if(!running)return
        val now=System.currentTimeMillis()
        checkpoint(now,"idle")
        store.writableDatabase.execSQL("UPDATE journeys SET ended=?,work=?,pause=?,distance=?,samples=? WHERE id=?",
            arrayOf<Any>(now,p.getLong("workMs",0L),p.getLong("pauseMs",0L),p.getFloat("distanceM",0f),p.getInt("samples",0),p.getLong("id",0L)))
        running=false
    }
    override fun onLocationChanged(l: Location) {
        if(!running || !l.hasAccuracy() || l.accuracy>50f || l.isFromMockProvider) return
        val elapsed=l.elapsedRealtimeNanos/1000000L
        if (SystemClock.elapsedRealtime()-elapsed !in 0L..15000L || (lastSampleElapsed>0 && elapsed-lastSampleElapsed<5000L)) return
        val old=previous
        var distance=p.getFloat("distanceM",0f)
        if(old!=null) {
            val seconds=(elapsed-lastSampleElapsed)/1000.0
            val d=old.distanceTo(l)
            if(seconds in 1.0..30.0 && d>maxOf(8f,l.accuracy,old.accuracy) && d/seconds<55.0) distance+=d
        }
        val values=ContentValues().apply {
            put("journey",p.getLong("id",0L));put("t",l.time);put("lat",l.latitude);put("lon",l.longitude)
            if(l.hasAltitude()) put("altitude",l.altitude)
            if(l.hasSpeed()) put("speed",l.speed)
            put("accuracy",l.accuracy)
        }
        if(store.writableDatabase.insertWithOnConflict("samples",null,values,SQLiteDatabase.CONFLICT_IGNORE)<0) return
        previous=Location(l);lastSampleElapsed=elapsed
        p.edit().putLong("lastFix",l.time).putFloat("distanceM",distance).putInt("samples",p.getInt("samples",0)+1).apply()
        checkpoint(System.currentTimeMillis(),p.getString("state","work") ?: "work")
    }
    override fun onProviderEnabled(provider:String) {}
    override fun onProviderDisabled(provider:String) {}
    @Deprecated("Legacy provider callback") override fun onStatusChanged(provider:String?,status:Int,extras:Bundle?) {}
    override fun onDestroy() {
        if(subscribed) manager.removeUpdates(this)
        if(running) { checkpoint(System.currentTimeMillis(),"interrupted");running=false }
        store.close()
        super.onDestroy()
    }
}
