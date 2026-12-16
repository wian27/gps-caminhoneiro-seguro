package com.gpscaminhoneiroseguro

import android.content.Context
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File
import java.time.LocalDate

/** Separate experimental graph files by UF. Storage is not proof of road safety. */
object NativeRegionalStore {
    val regions=listOf("AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO","LEGACY")
    fun selected(c:Context)=c.getSharedPreferences("native_regions",Context.MODE_PRIVATE).getString("active","LEGACY").orEmpty().takeIf{it in regions}?:"LEGACY"
    fun select(c:Context,region:String){require(region in regions);c.getSharedPreferences("native_regions",Context.MODE_PRIVATE).edit().putString("active",region).apply()}
    fun file(c:Context,region:String):File {
        require(region in regions)
        return if(region=="LEGACY") File(c.filesDir,"native_verified_graph.json") else File(File(c.filesDir,"native_regions"),"$region.json")
    }
    fun regionFor(raw:String):String {
        val j=JSONObject(raw)
        val uf=j.optString("uf","LEGACY")
        require(uf in regions)
        if(uf!="LEGACY"){
            require(j.getInt("schema")==2)
            require(j.getString("source").isNotBlank()&&j.getString("license").isNotBlank())
            if(j.optBoolean("referenceOnly",false)){
                require(!LocalDate.parse(j.getString("generatedAt")).isAfter(LocalDate.now()))
                val edges=j.getJSONArray("edges")
                require((0 until edges.length()).all{!edges.getJSONObject(it).getBoolean("truckVerified")})
            }else require(!LocalDate.parse(j.getString("reviewedAt")).isAfter(LocalDate.now()))
        }
        return uf
    }
    fun save(c:Context,region:String,bytes:ByteArray){
        require(bytes.size in 1..5_000_000)
        require(regionFor(bytes.toString(Charsets.UTF_8))==region)
        val f=file(c,region);f.parentFile?.mkdirs()
        val atomic=AtomicFile(f);val out=atomic.startWrite()
        try{out.write(bytes);atomic.finishWrite(out)}catch(e:Exception){atomic.failWrite(out);throw e}
    }
    fun delete(c:Context,region:String){AtomicFile(file(c,region)).delete()}
}
