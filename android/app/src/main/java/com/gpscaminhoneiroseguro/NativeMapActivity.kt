package com.gpscaminhoneiroseguro

import android.app.Activity
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.graphics.Color
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import org.maplibre.android.MapLibre
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.Style
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.PropertyFactory.*
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Feature
import org.maplibre.geojson.Point

/** Native map experiment. Offline POI layers are independent from the online basemap. */
class NativeMapActivity : Activity() {
    private lateinit var mapView: MapView
    private lateinit var info: TextView
    private var map: MapLibreMap? = null
    private var follow = false
    private var online = false
    private var styleReady = false
    private val handler = Handler(Looper.getMainLooper())
    private val refresh = object : Runnable {
        override fun run() {
            val fix = if(NavigationLocationService.nativeMonitoringActive) NativeGnss.currentFix() else null
            if(styleReady) map?.style?.getSourceAs<GeoJsonSource>("ws-position")?.setGeoJson(
                FeatureCollection.fromFeatures(if(fix!=null) listOf(Feature.fromGeometry(Point.fromLngLat(fix.longitude,fix.latitude))) else emptyList()))
            if(fix!=null && follow) map?.let {
                it.cameraPosition = CameraPosition.Builder(it.cameraPosition)
                    .target(LatLng(fix.latitude,fix.longitude)).build()
            }
            info.text = if(fix==null) "Sem posição recente • inicie o monitoramento" else
                "Posição GNSS • precisão estimada ${fix.accuracy.toInt()} m"
            handler.postDelayed(this,1000)
        }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        MapLibre.getInstance(this)
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        info=TextView(this).apply { text="Mapa experimental"; setPadding(12,12,12,12) }
        root.addView(info)
        val controls=LinearLayout(this)
        val locate=Button(this).apply {
            text="Minha localização"
            setOnClickListener {
                val fix=if(NavigationLocationService.nativeMonitoringActive) NativeGnss.currentFix() else null
                if(fix==null) { info.text="Inicie o monitoramento primeiro"; return@setOnClickListener }
                follow=true
                map?.cameraPosition=CameraPosition.Builder().target(LatLng(fix.latitude,fix.longitude)).zoom(13.0).build()
            }
        }
        val basemap=Button(this).apply {
            text="Mapa online"
            setOnClickListener {
                online=!online
                text=if(online) "Somente pontos" else "Mapa online"
                loadStyle()
            }
        }
        controls.addView(locate,LinearLayout.LayoutParams(0,-2,1f))
        controls.addView(basemap,LinearLayout.LayoutParams(0,-2,1f))
        root.addView(controls)
        root.addView(TextView(this).apply {
            text="Vermelho: radar • amarelo: pedágio • verde: área de escape • azul: posição. Mapa online: OpenFreeMap / OpenMapTiles / © OpenStreetMap."
            setPadding(12,8,12,8)
        })
        mapView=MapView(this)
        root.addView(mapView,LinearLayout.LayoutParams(-1,0,1f))
        setContentView(root)
        mapView.onCreate(savedInstanceState)
        mapView.getMapAsync { m ->
            map=m
            m.cameraPosition=CameraPosition.Builder().target(LatLng(-15.8,-47.9)).zoom(4.0).build()
            m.addOnCameraMoveStartedListener { reason -> if(reason==MapLibreMap.OnCameraMoveStartedListener.REASON_API_GESTURE) follow=false }
            loadStyle()
        }
    }
    private fun loadStyle() {
        styleReady=false
        val builder=if(online) Style.Builder().fromUri("https://tiles.openfreemap.org/styles/liberty")
            else Style.Builder().fromJson("""{"version":8,"sources":{},"layers":[{"id":"background","type":"background","paint":{"background-color":"#e6eee9"}}]}""")
        map?.setStyle(builder) { s ->
            addPoints(s,"ws-radars",readPoints("radares-prf.json"),Color.rgb(190,40,40))
            addPoints(s,"ws-tolls",readPoints("pedagios-antt.json"),Color.rgb(200,145,0))
            addPoints(s,"ws-escape",readPoints("areas-de-escape-antt.json"),Color.rgb(20,140,70))
            addPoints(s,"ws-position",FeatureCollection.fromFeatures(emptyList<Feature>()),Color.rgb(0,110,240))
            styleReady=true
        }
    }
    private fun readPoints(file:String):FeatureCollection {
        val list=runCatching {
            val raw=assets.open(file).bufferedReader().use { it.readText() }
            val rows=if(file=="areas-de-escape-antt.json") JSONObject(raw).getJSONArray("registros") else JSONArray(raw)
            buildList<Feature> {
                for(i in 0 until rows.length()) {
                    val p=rows.optJSONObject(i) ?: continue
                    val lat=p.optDouble("latitude",Double.NaN); val lon=p.optDouble("longitude",Double.NaN)
                    if(lat in -85.0..85.0 && lon in -180.0..180.0) add(Feature.fromGeometry(Point.fromLngLat(lon,lat)))
                }
            }
        }.getOrDefault(emptyList())
        return FeatureCollection.fromFeatures(list)
    }
    private fun addPoints(style:Style,id:String,features:FeatureCollection,color:Int) {
        style.addSource(GeoJsonSource(id,features))
        style.addLayer(CircleLayer(id+"-circle",id).withProperties(circleColor(color),
            circleRadius(if(id=="ws-position") 8f else 4f),circleStrokeWidth(1f),circleStrokeColor(Color.WHITE)))
    }
    override fun onStart(){super.onStart();mapView.onStart()}
    override fun onResume(){super.onResume();mapView.onResume();handler.removeCallbacks(refresh);handler.post(refresh)}
    override fun onPause(){handler.removeCallbacks(refresh);mapView.onPause();super.onPause()}
    override fun onStop(){mapView.onStop();super.onStop()}
    override fun onLowMemory(){super.onLowMemory();mapView.onLowMemory()}
    override fun onSaveInstanceState(outState:Bundle){super.onSaveInstanceState(outState);mapView.onSaveInstanceState(outState)}
    override fun onDestroy(){handler.removeCallbacks(refresh);mapView.onDestroy();super.onDestroy()}
}
