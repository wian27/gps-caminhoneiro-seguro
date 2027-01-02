package com.gpscaminhoneiroseguro

import android.content.Context
import android.util.AtomicFile
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/** Only public files listed in RoadCatalog. Firestore overrides are applied afterwards. */
internal object WebPointCatalog {
    private const val LIMIT=8*1024*1024
    private val busy=AtomicBoolean()
    val revision=AtomicLong()
    private val lock=Any()
    private fun file(app:Context,name:String)=AtomicFile(app.noBackupFilesDir.resolve("points-48/$name.json"))

    fun read(app:Context,source:String,name:String):String {
        val raw=runCatching { synchronized(lock){file(app,name).readFully().decodeToString()} }.getOrNull()
        if(raw!=null && valid(source,raw))return raw
        return app.assets.open("$name.json").bufferedReader().use { it.readText() }
    }

    fun valid(source:String,raw:String):Boolean=runCatching {
        val rows=RoadCatalog.rows(source,raw)
        rows.isNotEmpty() && rows.all { row ->
            val p=RoadCatalog.position(row)
            p!=null && p.lat in -35.0..6.0 && p.lon in -75.0..-28.0 &&
                (source!="radar" || row.optString("codigo").isNotBlank())
        }
    }.getOrDefault(false)

    private fun fetch(app:Context,source:String,name:String) {
        val prefs=app.getSharedPreferences("public-points-48",Context.MODE_PRIVATE)
        val target=file(app,name)
        val now=System.currentTimeMillis()
        val cached=synchronized(lock){target.baseFile.isFile}
        if(cached && now-prefs.getLong(name,0L) in 0L until 3600000L)return
        val url=URL("https://wian27.github.io/gps-caminhoneiro-seguro/dados/$name.json")
        val connection=url.openConnection() as HttpURLConnection
        try {
            connection.connectTimeout=5000
            connection.readTimeout=10000
            connection.instanceFollowRedirects=false
            connection.useCaches=false
            if(cached)prefs.getString("$name.tag",null)?.let { connection.setRequestProperty("If-None-Match",it) }
            when(connection.responseCode) {
                304 -> if(cached)prefs.edit().putLong(name,now).apply()
                200 -> {
                    val bytes=connection.inputStream.use { input ->
                        val out=ByteArrayOutputStream()
                        val buffer=ByteArray(16384)
                        while(true) {
                            val n=input.read(buffer)
                            if(n<0)break
                            require(out.size()+n<=LIMIT)
                            out.write(buffer,0,n)
                        }
                        out.toByteArray()
                    }
                    val raw=bytes.decodeToString(throwOnInvalidSequence=true)
                    if(!valid(source,raw))return
                    val previous=read(app,source,name)
                    synchronized(lock) {
                        val stream=target.startWrite()
                        try {
                            stream.write(bytes)
                            target.finishWrite(stream)
                        } catch(e:Exception) {
                            target.failWrite(stream)
                            throw e
                        }
                    }
                    if(previous!=raw)revision.incrementAndGet()
                    prefs.edit().putLong(name,now).putString("$name.tag",connection.getHeaderField("ETag")).apply()
                }
            }
        } finally { connection.disconnect() }
    }

    fun sync(app:Context,done:()->Unit) {
        if(!busy.compareAndSet(false,true))return
        Thread({
            try {
                for((source,names) in RoadCatalog.sources)for(name in names) {
                    try { fetch(app,source,name) }
                    catch(e:java.net.UnknownHostException){return@Thread}
                    catch(e:Exception){android.util.Log.w("WebPoints","Mantido catálogo anterior: $name",e)}
                }
            } finally {
                busy.set(false)
                done()
            }
        },"public-road-points").start()
    }
}
