package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import org.json.JSONObject
import java.io.*
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Executors
import java.util.zip.GZIPInputStream

internal data class PmCenter(val point:RoadPoint,val zoom:Int)

internal object PmArchive {
    /** v3 header and Protomaps vector layer check, with bounded metadata decoding. */
    fun inspect(file:File):PmCenter=RandomAccessFile(file,"r").use { input ->
        val bytes=ByteArray(127)
        input.readFully(bytes)
        require(String(bytes,0,7,Charsets.US_ASCII)=="PMTiles" && bytes[7].toInt()==3)
        val h=ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        require(h.get(99).toInt()==1 && h.get(98).toInt() in 1..2)
        fun section(offset:Int):Pair<Long,Long> {
            val start=h.getLong(offset)
            val size=h.getLong(offset+8)
            require(start>=127 && size>0 && start<=input.length()-size)
            return start to size
        }
        section(8)
        section(56)
        if(h.getLong(48)!=0L)section(40)
        val (start,length)=section(24)
        require(length<=2_000_000)
        input.seek(start)
        val raw=ByteArray(length.toInt())
        input.readFully(raw)
        val stream=when(h.get(97).toInt()) {
            1 -> raw.inputStream()
            2 -> GZIPInputStream(raw.inputStream())
            else -> error("Compressão de metadados incompatível")
        }
        val text=stream.bufferedReader().use { reader ->
            val buf=CharArray(8192)
            val meta=StringBuilder()
            while(true) {
                val n=reader.read(buf)
                if(n<0)break
                require(meta.length+n<=4_000_000)
                meta.append(buf,0,n)
            }
            meta.toString()
        }
        val layers=JSONObject(text).getJSONArray("vector_layers")
        val ids=List(layers.length()) { layers.getJSONObject(it).getString("id") }
        require("roads" in ids && "places" in ids)
        val min=h.get(100).toInt()
        val max=h.get(101).toInt()
        require(min in 0..max && max<=30)
        PmCenter(RoadPoint(h.getInt(123)/1e7,h.getInt(119)/1e7),h.get(118).toInt().coerceIn(min,max))
    }
    fun style(file:File,dark:Boolean=false):String {
        val url=JSONObject.quote("pmtiles://file://"+file.absolutePath)
        val json="""{"version":8,"sources":{"local":{"type":"vector","url":$url,
          "attribution":"© OpenStreetMap contributors · ESA WorldCover"}},"layers":[
          {"id":"bg","type":"background","paint":{"background-color":"#ecebe3"}},
          {"id":"land","type":"fill","source":"local","source-layer":"landuse","paint":{"fill-color":"#d4e4ce","fill-opacity":0.65}},
          {"id":"water","type":"fill","source":"local","source-layer":"water","paint":{"fill-color":"#9bcce3"}},
          {"id":"boundaries","type":"line","source":"local","source-layer":"boundaries","paint":{"line-color":"#9a9389","line-dasharray":[3,2]}},
          {"id":"buildings","type":"fill","source":"local","source-layer":"buildings","paint":{"fill-color":"#d2c8ba"}},
          {"id":"outline","type":"line","source":"local","source-layer":"roads","paint":{"line-color":"#b0a99e","line-width":["interpolate",["linear"],["zoom"],5,0.5,12,2.5,16,7]}},
          {"id":"roads","type":"line","source":"local","source-layer":"roads","paint":{"line-color":["match",["get","kind"],"highway","#e8ab61","major_road","#f5cf83","#ffffff"],"line-width":["interpolate",["linear"],["zoom"],5,0.3,12,1.5,16,5]}}
        ]}"""
        if(!dark)return json
        return json.replace("#ecebe3","#0e1522").replace("#d4e4ce","#132823")
            .replace("#9bcce3","#112f49").replace("#9a9389","#595c6b")
            .replace("#d2c8ba","#212939").replace("#b0a99e","#697792")
            .replace("#e8ab61","#405271").replace("#f5cf83","#344156").replace("#ffffff","#243146")
    }
}

/** The UF is a local slot chosen by the driver, not proof of geographical coverage. */
internal class NativePmTiles(private val screen:Activity,private val display:(String?,PmCenter?)->Unit) {
    private val worker=Executors.newSingleThreadExecutor()
    private val prefs=screen.getSharedPreferences("native_pmtiles",Activity.MODE_PRIVATE)
    private val regions=NativeRegionalStore.regions.filter { it!="LEGACY" }
    private val dir=File(screen.filesDir,"pmtiles").apply { mkdirs() }
    private fun file(uf:String):File? {
        if(uf !in regions)return null
        val name=prefs.getString(uf,null)?:return null
        if(!name.matches(Regex("$uf-[a-zA-Z0-9-]+[.]pmtiles")))return null
        return File(dir,name).takeIf { it.isFile }
    }
    var active=prefs.getString("active","").orEmpty().takeIf { file(it)!=null }
        private set
    var pending:String?=null
    private var busy=false
    fun center():PmCenter? {
        val region=active?:return null
        val lat=prefs.getString("lat-$region",null)?.toDoubleOrNull()?:return null
        val lon=prefs.getString("lon-$region",null)?.toDoubleOrNull()?:return null
        return PmCenter(RoadPoint(lat,lon),prefs.getInt("zoom-$region",6))
    }
    fun style(dark:Boolean=false)=active?.let { file(it) }?.let { PmArchive.style(it,dark) }
    fun clear(){active=null;prefs.edit().remove("active").apply()}
    fun close(){worker.shutdownNow()}
    private fun toast(text:String)=Toast.makeText(screen,text,Toast.LENGTH_LONG).show()
    fun choose() {
        if(busy)return toast("Aguarde a leitura do mapa.")
        val rows=regions.map { uf -> "$uf • "+if(file(uf)==null)"Importar" else "Salvo" }
        AlertDialog.Builder(screen).setTitle("Mapas offline por estado")
            .setItems(rows.toTypedArray()){_,i->
                val uf=regions[i]
                val saved=file(uf)
                val dialog=AlertDialog.Builder(screen).setTitle("Mapa offline • $uf")
                    .setMessage("Use PMTiles v3 vetorial Protomaps, com camadas roads e places. A UF organiza os arquivos. Confira a cobertura. O fundo mostra vias sem nomes e não calcula rotas.")
                    .setPositiveButton(if(saved==null)"Importar" else "Substituir"){_,_->
                        pending=uf
                        screen.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE);type="*/*"
                        },REQUEST)
                    }
                if(saved!=null) {
                    dialog.setNeutralButton("Abrir"){_,_->read(uf,null)}
                    dialog.setNegativeButton("Excluir"){_,_->
                        ActionDialog(screen,ActionTone.CANCEL).setTitle("Excluir mapa de $uf do aparelho?")
                            .setNegativeButton("Cancelar",null).setPositiveButton("Excluir"){_,_->
                                if(active==uf){clear();display(null,null)}
                                if(saved.delete())prefs.edit().remove(uf).apply() else toast("Falha ao excluir o mapa.")
                            }.show()
                    }
                }
                dialog.show()
            }.setNegativeButton("Voltar",null).show()
    }
    fun receive(uri:Uri?) {
        val uf=pending
        pending=null
        if(uri!=null && uf!=null && uf in regions && !busy)read(uf,uri)
    }
    private fun read(uf:String,uri:Uri?) {
        val old=file(uf)
        busy=true
        toast("Preparando mapa de $uf…")
        worker.execute {
            var temp:File?=null
            val result=runCatching {
                val target=if(uri==null)requireNotNull(old) else {
                    val f=File.createTempFile("$uf-",".pmtiles",dir)
                    temp=f
                    requireNotNull(screen.contentResolver.openInputStream(uri)).use { input ->
                        f.outputStream().buffered().use { out ->
                            val block=ByteArray(128*1024)
                            var total=0L
                            while(true) {
                                if(Thread.interrupted())throw InterruptedIOException()
                                val n=input.read(block)
                                if(n<0)break
                                if(total%(8*1024*1024)<block.size)require(dir.usableSpace>64_000_000)
                                out.write(block,0,n)
                                total+=n
                            }
                        }
                    }
                    f
                }
                val center=PmArchive.inspect(target)
                check(!Thread.interrupted())
                check(prefs.edit().putString(uf,target.name).putString("active",uf)
                    .putString("lat-$uf",center.point.lat.toString()).putString("lon-$uf",center.point.lon.toString())
                    .putInt("zoom-$uf",center.zoom).commit())
                if(uri!=null)old?.delete()
                center
            }
            if(result.isFailure)temp?.delete()
            screen.runOnUiThread {
                busy=false
                if(screen.isDestroyed)return@runOnUiThread
                result.onSuccess { center -> active=uf;display(uf,center) }
                    .onFailure { toast("Falha na leitura. Confira formato, espaço e acesso ao arquivo.") }
            }
        }
    }
    companion object { const val REQUEST=619 }
}
