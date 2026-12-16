package com.gpscaminhoneiroseguro

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.graphics.Color
import android.widget.Button
import android.widget.FrameLayout
import android.widget.Toast
import android.view.Gravity
import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.GeoPoint
import kotlin.math.round
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.CheckBox
import android.widget.Spinner
import android.widget.ArrayAdapter
import android.widget.AdapterView
import android.view.View
import org.maplibre.android.style.layers.Property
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
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.geojson.LineString
import java.io.File
import org.maplibre.android.style.layers.PropertyFactory.*
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Feature
import org.maplibre.geojson.Point

/** Native map experiment. Offline POI layers are independent from the online basemap. */
class NativeMapActivity : Activity() {
    private lateinit var mapView: MapView
    private lateinit var info: TextView
    private lateinit var alertCard: TextView
    private var lastRenderedAlert: NativeRoadAlertCard? = null
    private var map: MapLibreMap? = null
    private var follow = false
    private var online = false
    private var styleReady = false
    private var region = "Todas as UFs"
    private var fuelFeatures = emptyList<Feature>()
    private var fuelKey:Double?=null
    private var fuelLoadedAt=0L
    private var fuelLoading=false
    private var fuelRetryAt=0L
    private fun refreshFuel() {
        val currentMap=map?:return
        if(currentMap.cameraPosition.zoom<8.0||fuelLoading||System.currentTimeMillis()<fuelRetryAt)return
        val target=currentMap.cameraPosition.target?:return
        val key=round(target.latitude*2)/2
        if(fuelKey==key&&System.currentTimeMillis()-fuelLoadedAt<900_000L)return
        if(FirebaseApp.getApps(this).isEmpty())return
        val db=runCatching { FirebaseFirestore.getInstance() }.getOrNull()?:return
        fuelLoading=true
        db.collection("fuel_stations").whereEqualTo("verification_status","verified")
            .whereGreaterThanOrEqualTo("location",GeoPoint((key-0.8).coerceAtLeast(-90.0),-180.0))
            .whereLessThanOrEqualTo("location",GeoPoint((key+0.8).coerceAtMost(90.0),180.0))
            .orderBy("location").limit(301).get().addOnCompleteListener { task ->
                fuelLoading=false
                if(isDestroyed)return@addOnCompleteListener
                if(!task.isSuccessful){fuelRetryAt=System.currentTimeMillis()+60_000L;return@addOnCompleteListener}
                fuelKey=key;fuelLoadedAt=System.currentTimeMillis()
                fuelFeatures=task.result?.documents?.take(300)?.mapNotNull { doc ->
                    val p=doc.getGeoPoint("location")?:return@mapNotNull null
                    Feature.fromGeometry(Point.fromLngLat(p.longitude,p.latitude)).apply {
                        addStringProperty("name",doc.getString("name")?:"Posto de combustível")
                        addStringProperty("uf",doc.getString("state_code").orEmpty())
                    }
                }.orEmpty()
                applyFuelFilter()
                val newTarget=map?.cameraPosition?.target
                if(newTarget!=null&&round(newTarget.latitude*2)/2!=key)refreshFuel()
            }
    }
    private fun applyFuelFilter(){
        val style=map?.style?:return
        val points=if(region=="Todas as UFs")fuelFeatures else fuelFeatures.filter { it.getStringProperty("uf").equals(region,true) }
        style.getSourceAs<GeoJsonSource>("ws-fuel")?.setGeoJson(FeatureCollection.fromFeatures(points))
    }
    private val visibleLayers = mutableMapOf("ws-radars" to true,"ws-tolls" to true,"ws-escape" to true)
    private val catalogFiles = mapOf("ws-radars" to "radares-prf.json","ws-tolls" to "pedagios-antt.json","ws-escape" to "areas-de-escape-antt.json")
    private val dirtFiles=mapOf("MT" to "estradas-terra-mt-intermat.json","PR" to "estradas-terra-pr-iat.json","RS" to "estradas-terra-rs-daer.json","SC" to "estradas-terra-sc-sie.json")
    private val rawCatalogs = mutableMapOf<String,List<JSONObject>>()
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
            val alert=NavigationLocationService.nativeVisualAlert
                ?.takeIf { fix!=null && fix.accuracy<=50f && mapView.height/resources.displayMetrics.density>=160 && it.activeAt(SystemClock.elapsedRealtime()) }
            if(alert!=lastRenderedAlert) {
                lastRenderedAlert=alert
                if(alert==null) alertCard.visibility=View.GONE else {
                    alertCard.text=alert.title+"\n"+alert.detail
                    alertCard.background=GradientDrawable().apply {
                        setColor(if(alert.critical) Color.rgb(126,36,33) else Color.rgb(76,52,12))
                        cornerRadius=14*resources.displayMetrics.density
                    }
                    alertCard.visibility=View.VISIBLE
                }
            }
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
            text="⊕"; contentDescription="Recentralizar minha localização"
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
        controls.addView(basemap,LinearLayout.LayoutParams(0,-2,1f))
        root.addView(controls)
        root.addView(Button(this).apply { text="Reportar problema"; setOnClickListener { startActivity(Intent(this@NativeMapActivity, NativeIssueReportActivity::class.java)) } })
        val filters=LinearLayout(this)
        for((id,label) in listOf("ws-radars" to "Radares","ws-tolls" to "Pedágios","ws-escape" to "Escape")) {
            filters.addView(CheckBox(this).apply { text=label;isChecked=true;setOnCheckedChangeListener { _,checked -> visibleLayers[id]=checked;applyFilters() } })
        }
        root.addView(filters)
        val states=listOf("Todas as UFs","AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO")
        val stateFilter=Spinner(this).apply {
            adapter=ArrayAdapter(this@NativeMapActivity,android.R.layout.simple_spinner_dropdown_item,states)
            onItemSelectedListener=object:AdapterView.OnItemSelectedListener {
                override fun onNothingSelected(parent:AdapterView<*>?)=Unit
                override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long) { region=states[position];applyFilters() }
            }
        }
        root.addView(stateFilter)
        val legend=TextView(this).apply {
            text="Vermelho: radar • amarelo: pedágio • verde: área de escape • roxo: posto de combustível • azul: posição; marrom: referência histórica de terra (MT, PR, RS, SC), piso atual não confirmado; linhas cinzas: geometria local não validada para tráfego de caminhões. Dados OSM: © OpenStreetMap contributors (ODbL). Mapa online: OpenFreeMap / OpenMapTiles / © OpenStreetMap."
            setPadding(12,8,12,8)
        }
        root.addView(legend)
        mapView=MapView(this)
        val mapFrame=FrameLayout(this)
        mapFrame.addView(mapView,FrameLayout.LayoutParams(-1,-1))
        val size=(52*resources.displayMetrics.density).toInt()
        val margin=(12*resources.displayMetrics.density).toInt()
        alertCard=TextView(this).apply {
            visibility=View.GONE
            textSize=16f
            setTextColor(Color.WHITE)
            setPadding(margin,margin,margin,margin)
            maxLines=4
            ellipsize=TextUtils.TruncateAt.END
            accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        mapFrame.addView(alertCard,FrameLayout.LayoutParams(-1,-2,Gravity.TOP).apply { setMargins(margin,margin,margin,margin) })
        mapFrame.addView(locate,FrameLayout.LayoutParams(size,size,Gravity.BOTTOM or Gravity.END).apply { setMargins(margin,margin,margin,margin) })
        root.addView(mapFrame,LinearLayout.LayoutParams(-1,0,1f))
        root.addOnLayoutChangeListener { _,_,top,_,bottom,_,_,_,_ ->
            val compact=(bottom-top)/resources.displayMetrics.density<420
            val visibility=if(compact)View.GONE else View.VISIBLE
            listOf(info,controls,filters,stateFilter,legend).forEach { if(it.visibility!=visibility)it.visibility=visibility }
        }
        setContentView(root)
        mapView.onCreate(savedInstanceState)
        mapView.getMapAsync { m ->
            map=m
            m.cameraPosition=CameraPosition.Builder().target(LatLng(-15.8,-47.9)).zoom(4.0).build()
            m.addOnCameraMoveStartedListener { reason -> if(reason==MapLibreMap.OnCameraMoveStartedListener.REASON_API_GESTURE) follow=false }
            m.addOnCameraIdleListener { refreshFuel() }
            m.addOnMapClickListener { point ->
                val fuel=m.queryRenderedFeatures(m.projection.toScreenLocation(point),"ws-fuel-circle").firstOrNull()
                if(fuel!=null){Toast.makeText(this,fuel.getStringProperty("name"),Toast.LENGTH_SHORT).show();true}else false
            }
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
            addPoints(s,"ws-fuel",FeatureCollection.fromFeatures(fuelFeatures),Color.rgb(115,65,160))
            addLocalRoads(s)
            s.addSource(GeoJsonSource("ws-dirt-reference",dirtFeatures()))
            s.addLayer(LineLayer("ws-dirt-reference-line","ws-dirt-reference").withProperties(lineColor(Color.rgb(166,99,36)),lineWidth(2f)))
            addPoints(s,"ws-position",FeatureCollection.fromFeatures(emptyList<Feature>()),Color.rgb(0,110,240))
            styleReady=true
            applyFilters()
            refreshFuel()
        }
    }
    private fun addLocalRoads(style:Style){
        val features=runCatching{
            val file=NativeRegionalStore.file(this,NativeRegionalStore.selected(this))
            if(!file.exists()||file.length()>5_000_000)return@runCatching emptyList<Feature>()
            val j=JSONObject(file.readText())
            if(j.getInt("schema")!=2)return@runCatching emptyList<Feature>()
            val ns=j.getJSONArray("nodes")
            val points=(0 until ns.length()).map{ns.getJSONObject(it)}.associate{n->n.getString("id") to Point.fromLngLat(n.getDouble("lon"),n.getDouble("lat"))}
            val es=j.getJSONArray("edges")
            (0 until es.length()).mapNotNull{i->
                val e=es.getJSONObject(i)
                // Reference geometry is visible, but is never permission to drive.
                val a=points[e.getString("from")]?:return@mapNotNull null
                val b=points[e.getString("to")]?:return@mapNotNull null
                Feature.fromGeometry(LineString.fromLngLats(listOf(a,b)))
            }
        }.getOrDefault(emptyList())
        style.addSource(GeoJsonSource("ws-local-roads",FeatureCollection.fromFeatures(features)))
        style.addLayer(LineLayer("ws-local-roads-line","ws-local-roads").withProperties(lineColor(Color.rgb(100,115,105)),lineWidth(2f)))
    }
    private fun dirtFeatures():FeatureCollection {
        val features=mutableListOf<Feature>()
        for((uf,file) in dirtFiles){
            if(region!="Todas as UFs"&&region!=uf)continue
            runCatching{
                val j=assets.open(file).bufferedReader().use{JSONObject(it.readText())}
                val rows=j.getJSONArray("segments")
                for(i in 0 until rows.length()){
                    val paths=rows.getJSONObject(i).getJSONArray("paths")
                    for(k in 0 until paths.length()){
                        val coords=paths.getJSONArray(k)
                        val points=(0 until coords.length()).mapNotNull{q->
                            val xy=coords.optJSONArray(q)?:return@mapNotNull null
                            val lon=xy.optDouble(0);val lat=xy.optDouble(1)
                            if(lat in -35.0..6.0&&lon in -75.0..-28.0)Point.fromLngLat(lon,lat) else null
                        }
                        if(points.size>=2&&points.size==coords.length())features.add(Feature.fromGeometry(LineString.fromLngLats(points)))
                    }
                }
            }
        }
        return FeatureCollection.fromFeatures(features)
    }
    private fun applyFilters() {
        if(!styleReady) return
        val style=map?.style ?: return
        applyFuelFilter()
        style.getSourceAs<GeoJsonSource>("ws-dirt-reference")?.setGeoJson(dirtFeatures())
        for((id,file) in catalogFiles) {
            style.getSourceAs<GeoJsonSource>(id)?.setGeoJson(readPoints(file))
            style.getLayer(id+"-circle")?.setProperties(visibility(if(visibleLayers[id]==true) Property.VISIBLE else Property.NONE))
        }
    }
    private fun readPoints(file:String):FeatureCollection {
        val rows=rawCatalogs.getOrPut(file) {
            runCatching {
                val raw=assets.open(file).bufferedReader().use { it.readText() }
                val a=if(file=="areas-de-escape-antt.json") JSONObject(raw).getJSONArray("registros") else JSONArray(raw)
                (0 until a.length()).mapNotNull { a.optJSONObject(it) }
            }.getOrDefault(emptyList())
        }
        val points=rows.mapNotNull { p ->
            if(region!="Todas as UFs" && !p.optString("uf").equals(region,true)) return@mapNotNull null
            val lat=p.optDouble("latitude",Double.NaN); val lon=p.optDouble("longitude",Double.NaN)
            if(lat in -85.0..85.0 && lon in -180.0..180.0) Feature.fromGeometry(Point.fromLngLat(lon,lat)) else null
        }
        return FeatureCollection.fromFeatures(points)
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
