package com.gpscaminhoneiroseguro

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.widget.*
import org.maplibre.android.MapLibre
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.PropertyFactory.*
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.*
import kotlinx.coroutines.*

/** A tap selects a point. Only a confirmed admin transaction publishes it. */
class GatePickerActivity:GpsActivity() {
    private fun dp(n:Int)=(n*resources.displayMetrics.density).toInt()
    private lateinit var view:MapView
    private lateinit var admin:NativePointAdmin
    private lateinit var gps:TripLocation
    private val scope=CoroutineScope(Dispatchers.Main.immediate+SupervisorJob())
    private var waiting=false
    private var selected:RoadPoint?=null
    private var locate:()->Unit={}
    override fun onCreate(state:Bundle?) {
        super.onCreate(state)
        MapLibre.getInstance(this)
        val city=intent.getStringExtra("city").orEmpty()
        val uf=intent.getStringExtra("uf").orEmpty()
        val code=intent.getStringExtra("code").orEmpty()
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        val hint=TextView(this).apply {
            text="Portaria em $city • $uf\nToque na entrada de caminhões ou use o GPS."
            setPadding(dp(16),dp(12),dp(16),dp(12))
            textSize=16f
        }
        root.addView(hint)
        view=MapView(this)
        root.addView(view,LinearLayout.LayoutParams(-1,0,1f))
        val bar=LinearLayout(this)
        val save=Button(this).apply { isAllCaps=false;isEnabled=false }
        fun action(text:String,run:()->Unit) {
            bar.addView(Button(this).apply {
                this.text=text
                isAllCaps=false
                setOnClickListener { run() }
            },LinearLayout.LayoutParams(0,-2,1f))
        }
        action("Voltar"){finish()}
        action("Usar meu GPS"){ waiting=true;gps.start(true);locate() }
        bar.addView(save,LinearLayout.LayoutParams(0,-2,1.3f))
        root.addView(bar)
        setForm(root)
        admin=NativePointAdmin(this,save,published={ record ->
            setResult(RESULT_OK,Intent().putExtra("name",record.name).putExtra("lat",record.point.lat)
                .putExtra("lon",record.point.lon).putExtra("uf",record.uf).putExtra("city",record.row.optString("city")))
            finish()
        },refresh={},buttonLabel="Revisar")
        save.text="Revisar"
        save.setOnClickListener {
            val point=selected?:return@setOnClickListener
            admin.choose(point,PointCommand("truck_gate",details=mapOf("city" to city,"state_code" to uf)))
        }
        gps=TripLocation(this) {
            if(waiting) {
                hint.text="Aguardando GPS com precisão de até 20 m. Você também pode tocar no mapa."
                locate()
            }
        }
        view.onCreate(null)
        view.getMapAsync { map ->
            map.setStyle(Style.Builder().fromUri("https://tiles.openfreemap.org/styles/liberty")) { style ->
                if(isDestroyed || isFinishing)return@setStyle
                val pin=GeoJsonSource("gate-pin",FeatureCollection.fromFeatures(emptyList<Feature>()))
                style.addSource(pin)
                style.addLayer(CircleLayer("gate-dot","gate-pin").withProperties(circleColor(Color.rgb(183,36,30)),
                    circleStrokeWidth(3f),circleStrokeColor(Color.WHITE),circleRadius(10f)))
                fun mark(point:RoadPoint) {
                    waiting=false
                    selected=point
                    pin.setGeoJson(Feature.fromGeometry(Point.fromLngLat(point.lon,point.lat)))
                    hint.text="Confira o ponto vermelho em $city • $uf. Toque novamente para ajustar a entrada."
                    save.isEnabled=true
                }
                fun touch(p:LatLng):Boolean {
                    if(p.latitude in -34.0..6.0 && p.longitude in -74.0..-28.0)mark(RoadPoint(p.latitude,p.longitude))
                    else Toast.makeText(this,"Marque a portaria no Brasil.",Toast.LENGTH_SHORT).show()
                    return true
                }
                map.addOnMapClickListener { touch(it) }
                map.addOnMapLongClickListener { touch(it) }
                locate={
                    val fix=gps.current()
                    if(waiting && fix!=null) {
                        val here=LatLng(fix.latitude,fix.longitude)
                        touch(here)
                        map.moveCamera(CameraUpdateFactory.newLatLngZoom(here,18.0))
                    }
                }
                locate()
                scope.launch {
                    val center=withContext(Dispatchers.IO) {
                        runCatching { assets.open("municipios-coordenadas.csv").bufferedReader().useLines { rows ->
                            val row=rows.first { it.startsWith("$code,") }.split(',')
                            LatLng(row[1].toDouble(),row[2].toDouble())
                        } }.getOrNull()
                    }
                    if(center!=null && selected==null)map.moveCamera(CameraUpdateFactory.newLatLngZoom(center,13.0))
                }
            }
        }
    }
    override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<out String>,grantResults:IntArray) {
        super.onRequestPermissionsResult(requestCode,permissions,grantResults)
        if(requestCode==TripLocation.REQUEST && waiting)gps.start(false)
    }
    override fun onStart(){super.onStart();view.onStart();admin.start();if(waiting)gps.start(false)}
    override fun onResume(){super.onResume();view.onResume()}
    override fun onPause(){view.onPause();super.onPause()}
    override fun onStop(){gps.stop();admin.stop();view.onStop();super.onStop()}
    override fun onDestroy(){scope.cancel();view.onDestroy();super.onDestroy()}
    override fun onLowMemory(){super.onLowMemory();view.onLowMemory()}
}
