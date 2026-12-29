package com.gpscaminhoneiroseguro

import kotlinx.coroutines.*
import android.Manifest
import com.gpscaminhoneiroseguro.MapExplorer.Action
import org.maplibre.android.camera.CameraUpdateFactory
import android.app.Activity
import android.app.AlertDialog
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.location.LocationManager
import android.widget.PopupMenu
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import android.widget.ScrollView
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.graphics.Color
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.widget.Button
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.FrameLayout
import android.widget.Toast
import android.view.Gravity
import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.GeoPoint
import kotlin.math.round
import kotlin.coroutines.resume
import android.widget.EditText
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
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.geojson.LineString
import org.maplibre.android.style.layers.PropertyFactory.*
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Feature
import org.maplibre.geojson.Point

/** Native map experiment. Offline POI layers are independent from the online basemap. */
class NativeMapActivity : GpsActivity() {
    private lateinit var mapView: MapView
    private lateinit var mapFrame:FrameLayout
    private lateinit var root:LinearLayout
    private lateinit var quick:LinearLayout
    private lateinit var pip:NavigationPip
    private var smallWindow=false
    private var visibleWindow=false
    private var resumed=false
    private var rendering=false
    private lateinit var explorer:MapExplorer
    private lateinit var destinations:MapDestinations
    private lateinit var alertView: TextView
    private var map: MapLibreMap? = null
    private lateinit var followCamera:FollowCamera
    private var follow = true
        set(value) {
            field=value
            if(!value && !smallWindow && ::followCamera.isInitialized && followCamera.active) {
                followCamera.stop()
                map?.style?.getLayer("ws-position-truck")?.setProperties(visibility(Property.VISIBLE))
            }
        }
    private var perspective = false
    private var fuelVisible = true
    private val mapPreferences by lazy { getSharedPreferences("native_map_ui",MODE_PRIVATE) }
    private var centerOnNextFix = true
    private var online = true
    private lateinit var archives:NativePmTiles
    private var dirtVisible = false
    private var styleReady = false
    private var region = "Todas as UFs"
    private var fuelRecords=emptyList<RoadRecord>()
    private var fuelFeatures = emptyList<Feature>()
    private val fuelSearch by lazy { FuelSearch(this) }
    private var fuelKey:Double?=null
    private var fuelWatch:com.google.firebase.firestore.ListenerRegistration?=null
    private var fuelTicket=0
    private fun stopFuel() {
        fuelTicket++
        fuelWatch?.remove()
        fuelWatch=null
        fuelLoading=false
    }
    private var fuelLoading=false
    private var fuelRetryAt=0L
    private fun refreshFuel() {
        val currentMap=map?:return
        if(!visibleWindow || !fuelVisible || currentMap.cameraPosition.zoom<11.0){stopFuel();return}
        if(!styleReady || System.currentTimeMillis()<fuelRetryAt)return
        val target=currentMap.cameraPosition.target?:return
        val key=round(target.latitude*2)/2
        if(fuelWatch!=null && fuelKey==key)return
        if(FirebaseApp.getApps(this).isEmpty())return
        val db=runCatching { FirebaseFirestore.getInstance() }.getOrNull()?:return
        stopFuel()
        val ticket=fuelTicket
        if(fuelKey!=key) {
            fuelRecords=emptyList()
            fuelFeatures=emptyList()
            applyFuelFilter()
        }
        fuelKey=key
        fuelLoading=true
        fuelWatch=db.collection("fuel_stations").whereEqualTo("verification_status","verified")
            .whereGreaterThanOrEqualTo("location",GeoPoint((key-0.8).coerceAtLeast(-90.0),-180.0))
            .whereLessThanOrEqualTo("location",GeoPoint((key+0.8).coerceAtMost(90.0),180.0))
            .orderBy("location").addSnapshotListener(com.google.firebase.firestore.MetadataChanges.INCLUDE) { snap,error ->
                if(ticket!=fuelTicket || isDestroyed || isFinishing)return@addSnapshotListener
                fuelLoading=false
                if(error!=null || snap==null){
                    stopFuel()
                    fuelRetryAt=System.currentTimeMillis()+60_000L
                    return@addSnapshotListener
                }
                if(snap.metadata.hasPendingWrites())return@addSnapshotListener
                val stations=mutableListOf<RoadRecord>()
                fuelFeatures=snap.documents.mapNotNull { doc ->
                    val p=doc.getGeoPoint("location")?:return@mapNotNull null
                    val target=MasterTarget.forRecord("fuel",null,doc.id,doc.get("updated_at") as? com.google.firebase.Timestamp)?:return@mapNotNull null
                    stations.add(RoadRecord("ws-fuel",RoadPoint(p.latitude,p.longitude),doc.getString("state_code").orEmpty(),
                        doc.getString("name")?:"Posto de combustível",doc.getString("city").orEmpty(),
                        JSONObject().put("city",doc.getString("city")).put("address",doc.getString("osm_address")),target))
                    Feature.fromGeometry(Point.fromLngLat(p.longitude,p.latitude)).apply {
                        addStringProperty("master_key",target.key)
                        addStringProperty("name",doc.getString("name")?:"Posto de combustível")
                        addStringProperty("uf",doc.getString("state_code").orEmpty())
                        addStringProperty("station_id",doc.id)
                        addStringProperty("details",listOfNotNull("Posto verificado",doc.getString("city"),doc.getString("osm_address"),
                            doc.getString("osm_opening_hours"),doc.getString("osm_fuel_types"),doc.getString("osm_services")).joinToString(" • "))
                    }
                }.orEmpty()
                fuelRecords=stations
                applyFuelFilter()
                val newTarget=map?.cameraPosition?.target
                if(newTarget!=null&&round(newTarget.latitude*2)/2!=key)refreshFuel()
            }
    }
    private fun applyFuelFilter(){
        val style=map?.style?:return
        val points=if(!fuelVisible) emptyList() else if(region=="Todas as UFs")fuelFeatures else fuelFeatures.filter { it.getStringProperty("uf").equals(region,true) }
        style.getSourceAs<GeoJsonSource>("ws-fuel")?.setGeoJson(FeatureCollection.fromFeatures(points))
    }
    private val layers=mapOf(
        "ws-radars" to "📷 Radares", "ws-tolls" to "🛣️ Pedágios", "ws-escape" to "🚛 Áreas de escape",
        "ws-police" to "🚓 Bases policiais fixas", "ws-weigh" to "⚖ Postos de pesagem",
        "ws-gates" to "🏭 Portarias de carga e descarga",
        "ws-rest" to "🅿 Paradas e descanso", "ws-services" to "🛠 Oficinas e serviços",
        "ws-anp" to "⛽ Postos ANP • referência", "ws-clearances" to "🌉 Viadutos",
        "ws-restrictions" to "🚧 Restrições", "ws-segments" to "⛰ Serras e estradas de terra",
        "ws-bumps" to "⚠ Lombadas", "ws-reports" to "📢 Relatos recentes • todas as UFs"
    )
    private val visibleLayers=layers.keys.associateWith { true }.toMutableMap()
    private lateinit var reports:NativeRoadReports
    private var events=emptyList<RoadRecord>()
    private var records=emptyList<RoadRecord>()
    private var catalogStatus="Carregando catálogos…"
    private lateinit var trip:NativeRouteMap
    private lateinit var dashboard:TruckDashboard
    private var driving=false
    private lateinit var pointAdmin:NativePointAdmin
    private lateinit var assistant:PointAssistant
    private lateinit var voiceShortcut:ImageButton
    private lateinit var catalog:NativeRoadCatalog
    private var profile:NativeTruckProfile?=null
    private var setupPrompt:AlertDialog?=null
    private val dirtFiles=mapOf("MT" to "estradas-terra-mt-intermat.json","PR" to "estradas-terra-pr-iat.json","RS" to "estradas-terra-rs-daer.json","SC" to "estradas-terra-sc-sie.json")

    private val handler = Handler(Looper.getMainLooper())
    private val refresh = object : Runnable {
        override fun run() {
            trip.sync(followCamera.active)
            val navigating=TruckNavigation.active
            if(driving!=navigating) {
                driving=navigating
                perspective=mapPreferences.getBoolean("perspective",driving)
                applyWindowMode()
                pip.sync(driving)
                if(!driving && smallWindow) {
                    finish()
                    return
                }
                if(!driving)map?.let { m->
                    m.cameraPosition=CameraPosition.Builder(m.cameraPosition).padding(0.0,0.0,0.0,0.0).build()
                }
                if(map!=null)loadStyle()
            }
            val elapsed=android.os.SystemClock.elapsedRealtime()
            val fix=if(NavigationLocationService.nativeMonitoringActive)NativeGnss.currentFix()?.takeIf {
                !driving || (it.accuracy in 0.1f..20f && elapsed-it.elapsedRealtimeNanos/1000000 in 0..5000)
            } else null
            val projected=if(driving && fix!=null)TruckNavigation.mapPoint(fix) else null
            val preview=trip.current?.takeUnless { driving }
            val atOrigin=preview!=null && fix!=null && fix.latitude in -85.0..85.0 &&
                preview.path.first().metersTo(RoadPoint(fix.latitude,fix.longitude))<=60
            val course=fix?.takeIf { it.hasBearing() && it.hasSpeed() && it.speed>=1.5f }?.bearing
                ?:if(driving && fix!=null && (!fix.hasSpeed() || fix.speed<1.5f))TruckNavigation.course else null
            if(driving) {
                val radar=NavigationLocationService.nativeRadarLimit?.takeIf { it.fixTimeNanos==fix?.elapsedRealtimeNanos }
                val speed=fix?.takeIf { it.hasSpeed() && it.speed.isFinite() && it.speed>=0 }?.let { round(it.speed*3.6).toInt() }
                val lang=TruckNavigation.route?.guidance?.language?:RouteLanguage.PT
                val prompt=if(fix==null)lang.text("Viagem iniciada • aguardando GPS",
                    "Weak GPS • guidance paused","GPS impreciso • guía en pausa") else TruckNavigation.message.orEmpty()
                dashboard.render(if(fix==null)null else TruckNavigation.panel(elapsed),
                    prompt,speed,radar?.kmh,TruckNavigation.muted || !NavigationLocationService.nativeVoiceEnabled,perspective,System.currentTimeMillis())
            }
            val pinned=driving && (follow || smallWindow) && fix!=null && styleReady && map!=null
            if(!pinned)followCamera.stop()
            if(styleReady)map?.style?.getLayer("ws-position-truck")?.setProperties(
                visibility(if(pinned)Property.NONE else Property.VISIBLE),
                iconImage(if(course==null)"truck-still" else "truck-arrow"),iconRotate(course?:0f),
                iconSize(if(smallWindow)0.65f else 1f))
            if(styleReady) map?.style?.getSourceAs<GeoJsonSource>("ws-position")?.setGeoJson(
                FeatureCollection.fromFeatures(if(fix!=null && !atOrigin) listOf(Feature.fromGeometry(
                    Point.fromLngLat(projected?.lon?:fix.longitude,projected?.lat?:fix.latitude))) else emptyList()))
            if(pinned) {
                followCamera.update(requireNotNull(map).cameraPosition,projected?:RoadPoint(fix.latitude,fix.longitude),
                    course,fix.elapsedRealtimeNanos/1000000,projected!=null,mapView.height,perspective,smallWindow,centerOnNextFix)
                centerOnNextFix=false
            } else if(fix!=null && follow && styleReady) map?.let {
                val camera = CameraPosition.Builder(it.cameraPosition)
                    .target(LatLng(projected?.lat?:fix.latitude,projected?.lon?:fix.longitude))
                val ahead=if(mapView.height>mapView.width)0.50 else 0.13
                camera.padding(0.0,mapView.height*ahead,0.0,0.0)
                if(centerOnNextFix) { camera.zoom(16.0); centerOnNextFix=false }
                camera.tilt(if(perspective) 45.0 else 0.0)
                if(!perspective) camera.bearing(0.0)
                else if(course!=null) camera.bearing(course.toDouble())
                it.cameraPosition = camera.build()
            }
            val active = NavigationLocationService.nativeMonitoringActive
            val status=NavigationLocationService.nativeStatus
            val notice=NavigationLocationService.nativeRoadNotice?.takeIf {
                android.os.SystemClock.elapsedRealtime()-it.createdAt in 0L..15000L
            }
            val showAlert=!smallWindow && active && fix!=null && (notice!=null || status.contains(Regex(" a [0-9]+ m")))
            alertView.visibility=if(showAlert) View.VISIBLE else View.GONE
            if(showAlert) {
                alertView.maxLines=if(driving || resources.configuration.screenHeightDp<500)2 else 4
                alertView.ellipsize=android.text.TextUtils.TruncateAt.END
                alertView.textSize=if(driving)15f else 18f
            }
            if(showAlert && notice!=null) {
                alertView.text=notice.title+"\n"+notice.message
                alertView.setBackgroundColor(Color.rgb(130,65,0))
            } else if(showAlert) {
                val distance=Regex(" a ([0-9]+) m").find(status)?.groupValues?.getOrNull(1)?.toIntOrNull()
                val radar=status.contains("radar",ignoreCase=true)
                val bump=status.contains("lombada",ignoreCase=true)
                alertView.text=when {
                    radar -> "RADAR À FRENTE\n$status"
                    bump -> "LOMBADA À FRENTE\n$status"
                    else -> "ATENÇÃO NA VIA\n$status"
                }
                alertView.setBackgroundColor(when {
                    distance!=null && distance<=500 -> Color.rgb(153,35,35)
                    else -> Color.rgb(130,65,0)
                })
            }
            val mode = if(online) "" else archives.active?.let { " • PMTiles $it" }?:" • dados locais"
            val gps = when {
                fix != null -> "GPS ±${fix.accuracy.toInt()} m$mode"
                active -> "GPS ativo • aguardando localização$mode"
                else -> "GPS desligado • Minha localização$mode"
            }
            val summary=when {
                active && fix==null->"Aguardando GPS$mode"
                fix!=null && fix.hasSpeed() && fix.speed>=1.5f->"${round(fix.speed*3.6).toInt()} km/h • GPS ±${fix.accuracy.toInt()} m"
                !online->mode.removePrefix(" • ")
                else->""
            }
            explorer.updateStatus(gps,summary,perspective,(map?.cameraPosition?.bearing?:0.0).toFloat())
            reports.refresh()
            handler.postDelayed(this,1000)
        }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        perspective=mapPreferences.getBoolean("perspective",false)
        fuelVisible=mapPreferences.getBoolean("fuel",true)
        dirtVisible=mapPreferences.getBoolean("dirt",false)
        region=mapPreferences.getString("region","Todas as UFs") ?: "Todas as UFs"
        visibleLayers.keys.toList().forEach { visibleLayers[it]=mapPreferences.getBoolean(it,true) }
        MapLibre.getInstance(this)
        root=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            setBackgroundColor(palette.canvas)
        }
        // Android 15/16 enforce edge-to-edge. Keep content outside both system bars,
        // including cutouts and three-button navigation, in portrait and landscape.
        ViewCompat.setOnApplyWindowInsetsListener(root) { view,insets ->
            val safe=insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            if(smallWindow)view.setPadding(0,0,0,0) else view.setPadding(safe.left,safe.top,safe.right,safe.bottom)
            insets
        }
        destinations=MapDestinations(this,::planTrip).apply {
            localPoints={ records+fuelRecords }
            focusPoint={ item ->
                focusPlace(MapPlace(item.layer,item.point,item.name,item.uf,item.description,item.layer=="ws-fuel"))
            }
        }
        explorer=MapExplorer(this,::onMapAction)
        val routeButton=mapButton("Prévia",Color.rgb(21,76,142))
        root.addView(routeButton,LinearLayout.LayoutParams(-1,-2))
        trip=NativeRouteMap(this,routeButton,{ map },{ follow=false;centerOnNextFix=false },{ locateMe() },{ done -> catalog.refresh(true,done) }) {
            Triple(records,profile,catalogStatus)
        }
        root.addView(trip.previewActions,LinearLayout.LayoutParams(-1,-2))
        catalog=NativeRoadCatalog(this) { rows,status ->
            records=rows
            catalogStatus=status
            trip.catalogChanged()
            applyCatalog()
        }
        archives=NativePmTiles(this) { _,center ->
            online=false
            if(center!=null) {
                follow=false
                map?.let { m -> m.cameraPosition=CameraPosition.Builder()
                    .target(LatLng(center.point.lat,center.point.lon)).zoom(center.zoom.toDouble()).build() }
            }
            loadStyle()
        }
        archives.pending=savedInstanceState?.getString("pending_pmtiles")
        online=archives.active==null && (savedInstanceState?.getBoolean("online")?:true)
        reports=NativeRoadReports(this) { events=it;applyCatalog("ws-reports") }
        mapView=MapView(this)
        pip=NavigationPip(this,mapView)
        trip.onTrackingChanged={pip.sync(it)}
        trip.onMinimize={pip.open(TruckNavigation.active)}
        mapView.addOnLayoutChangeListener { _,_,_,_,_,_,_,_,_->pip.sync(TruckNavigation.active) }
        mapFrame=FrameLayout(this)
        mapFrame.addView(mapView,FrameLayout.LayoutParams(-1,-1))
        followCamera=FollowCamera(mapFrame,trip) { map?.cameraPosition=it }
        mapFrame.addView(explorer,FrameLayout.LayoutParams(-1,-1))
        alertView=TextView(this).apply {
            textSize=18f;gravity=Gravity.CENTER;setTextColor(Color.WHITE)
            setBackgroundColor(Color.rgb(130,65,0));setPadding(dp(12),dp(10),dp(12),dp(10))
            visibility=View.GONE
        }
        val addPoint=mapButton("+ Ponto",Color.rgb(15,78,149)).apply {
            contentDescription="Adicionar ponto ou relatar condição na via"
        }
        quick=LinearLayout(this).apply {
            orientation=if(resources.configuration.screenWidthDp>=500 && resources.configuration.screenHeightDp<500)LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
            val record=mapButton("Gravar voz",Color.rgb(12,83,166)).apply {
                contentDescription="Cadastrar ponto por voz na posição atual"
                setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.map_mic,0,0,0)
                compoundDrawablesRelative[0]?.mutate()?.setTint(Color.WHITE)
                compoundDrawablePadding=dp(4)
                setPadding(dp(8),0,dp(8),0)
                setOnClickListener { assistant.record() }
            }
            addView(LinearLayout(this@NativeMapActivity).apply {
                addView(addPoint,-2,dp(48))
                addView(record,-2,dp(48))
            },LinearLayout.LayoutParams(-2,dp(48)).apply { bottomMargin=dp(6);marginEnd=dp(6) })
            addView(explorer.community,dp(114),dp(48))
        }
        mapFrame.addView(quick,FrameLayout.LayoutParams(-2,-2,Gravity.BOTTOM or Gravity.START).apply {
            setMargins(dp(14),0,0,dp(14))
        })
        val picking=mapButton("Cancelar marcação",Color.rgb(135,56,10)).apply { visibility=View.GONE }
        root.addView(picking,LinearLayout.LayoutParams(-1,dp(48)))
        pointAdmin=NativePointAdmin(this,addPoint,{records},::publishedPoint,{ assistant.record() },::removedPoint,::reportHere){
            catalog.refresh(true)
            fuelKey=null
            fuelRetryAt=0L
            refreshFuel()
        }
        pointAdmin.pickOnMap={ type ->
            picking.visibility=if(type==null)View.GONE else View.VISIBLE
            picking.text="Segure no mapa • "+(AdminPoint.types[type]?:"Ponto")+" • Cancelar"
            picking.setOnClickListener { pointAdmin.cancelPick() }
        }
        val listening=mapButton("Ouvindo • Parar",Color.rgb(144,39,24))
        assistant=PointAssistant(this,listening,pointAdmin,reports)
        fun mic()=ImageButton(this).apply {
            contentDescription="Ditar um ponto no local atual"
            setPadding(dp(12),dp(12),dp(12),dp(12))
            scaleType=ImageView.ScaleType.FIT_XY
            setImageDrawable(TruckIcons.Icon("M9 5A3 3 0 0 1 15 5V11A3 3 0 0 1 9 11Z M5 10V11A7 7 0 0 0 19 11V10 M12 18V22 M9 22H15"))
            background=android.graphics.drawable.GradientDrawable().apply {
                setColor(Color.rgb(12,83,166))
                cornerRadius=dp(24).toFloat()
            }
            setOnClickListener { assistant.record() }
        }
        voiceShortcut=mic()
        root.addView(listening,LinearLayout.LayoutParams(-1,dp(48)))
        root.addView(alertView,LinearLayout.LayoutParams(-1,-2))
        root.addView(mapFrame,LinearLayout.LayoutParams(-1,0,1f))
        root.addView(explorer.tabs,LinearLayout.LayoutParams(-1,-2))
        createDashboard()
        smallWindow=isInPictureInPictureMode
        setContentView(root)
        ViewCompat.requestApplyInsets(root)
        mapView.onCreate(savedInstanceState)
        mapView.addOnDidFailLoadingMapListener { _ ->
            if(archives.active!=null && !isDestroyed) {
                archives.clear()
                Toast.makeText(this,"Falha ao abrir o mapa local. Confira o arquivo PMTiles.",Toast.LENGTH_LONG).show()
                loadStyle()
            } else if(online && !isDestroyed) {
                online=false
                Toast.makeText(this,"Mapa online indisponível. Mostrando dados locais; tente novamente pelo menu.",Toast.LENGTH_LONG).show()
                loadStyle()
            }
        }
        mapView.getMapAsync { m ->
            map=m
            m.uiSettings.apply {
                isCompassEnabled=driving && !smallWindow
                isLogoEnabled=!smallWindow
                setAttributionGravity(Gravity.BOTTOM or Gravity.END)
                setAttributionMargins(0,0,dp(5),dp(4))
                setLogoGravity(Gravity.BOTTOM or Gravity.END)
                setLogoMargins(0,0,dp(38),dp(5))
            }
            if(savedInstanceState==null) {
                val center=archives.center()
                m.cameraPosition=CameraPosition.Builder().target(center?.let { LatLng(it.point.lat,it.point.lon) }?:LatLng(-15.8,-47.9))
                    .zoom(center?.zoom?.toDouble()?:4.0).build()
            }
            (lastNonConfigurationInstance as? NativeRouteMap.State)?.let {
                if(it.uid==NativeTruckProfile.uid(this) && trip.state==null)trip.show(it.routes,it.selected)
            }
            m.addOnCameraMoveStartedListener { reason -> if(reason==MapLibreMap.OnCameraMoveStartedListener.REASON_API_GESTURE) { follow=false; centerOnNextFix=false } }
            m.addOnCameraIdleListener { refreshFuel() }
            m.addOnMapLongClickListener { point ->
                val selected=RoadPoint(point.latitude,point.longitude)
                assistant.stop()
                val targets=if(styleReady && pointAdmin.canManage) {
                    val xy=m.projection.toScreenLocation(point)
                    val pad=dp(12).toFloat()
                    val area=android.graphics.RectF(xy.x-pad,xy.y-pad,xy.x+pad,xy.y+pad)
                    val keys=m.queryRenderedFeatures(area,*(layers.keys+"ws-fuel").map { "$it-marker" }.toTypedArray())
                        .mapNotNull { it.getStringProperty("master_key") }.distinct()
                    val byKey=(records.asSequence()+fuelRecords.asSequence()).filter { it.target!=null }
                        .associateBy { it.target!!.key }
                    keys.mapNotNull(byKey::get)
                } else emptyList()
                pointAdmin.longPress(selected,targets){reports.choose(selected)}
                true
            }
            m.addOnMapClickListener { point ->
                val xy=m.projection.toScreenLocation(point)
                if(!styleReady)return@addOnMapClickListener false
                if(!smallWindow && trip.selectAt(xy))return@addOnMapClickListener true
                val marker=m.queryRenderedFeatures(xy,*(layers.keys+"ws-fuel").map { "$it-marker" }.toTypedArray()).firstOrNull()
                if(marker!=null){
                    val details=AlertDialog.Builder(this).setTitle(marker.getStringProperty("name") ?: "Ponto rodoviário")
                        .setMessage(listOfNotNull(marker.getStringProperty("details")?.takeIf { it.isNotBlank() }, (marker.geometry() as? Point)?.let { "Localização: %.5f, %.5f".format(java.util.Locale.US,it.latitude(),it.longitude()) }, "Consulte a sinalização e as condições reais da via.").joinToString("\n\n"))
                        .setPositiveButton("Fechar",null)
                    val fuel=marker.getStringProperty("station_id")
                    val id=fuel?:marker.getStringProperty("place_id")
                    if(!id.isNullOrBlank())details.setNeutralButton("Avaliações"){_,_->NativeReviews.open(this,id,fuel!=null)}
                    details.show()
                    true
                } else false
            }
            loadStyle()
        }
    }
    private fun dp(value:Int)=(value*resources.displayMetrics.density).toInt()
    private fun mapButton(label:String,color:Int)=Button(this).apply {
        text=label;setAllCaps(false);textSize=14f
        setTextColor(Color.WHITE);backgroundTintList=ColorStateList.valueOf(color)
        minHeight=dp(48);minimumHeight=dp(48)
    }
    private fun locationIcon(moving:Boolean):Bitmap {
        val size=dp(42)
        val image=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888).apply {
            density=resources.displayMetrics.densityDpi
        }
        val canvas=Canvas(image)
        val blue=Color.rgb(30,108,222)
        val paint=Paint(Paint.ANTI_ALIAS_FLAG)
        if(moving) {
            val arrow=requireNotNull(getDrawable(R.drawable.map_navigation)).mutate()
            for((padding,color) in listOf(0 to Color.WHITE,5 to blue)) {
                val edge=dp(padding)
                arrow.setTint(color)
                arrow.setBounds(edge,edge,size-edge,size-edge)
                arrow.draw(canvas)
            }
        } else {
            paint.color=Color.WHITE
            canvas.drawCircle(size/2f,size/2f,dp(11).toFloat(),paint)
            paint.color=blue
            canvas.drawCircle(size/2f,size/2f,dp(8).toFloat(),paint)
        }
        return image
    }

    private val imports = CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
    private var importJob:Job?=null
    private var importDialog:AlertDialog?=null

    override fun onNewIntent(intent:Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if(resumed)receiveLocation()
    }

    // External apps provide places only. Navigation, profile and road restrictions remain local.
    private fun receiveLocation():Boolean {
        val incoming=intent ?: return false
        val text=when(incoming.action) {
            Intent.ACTION_SEND -> incoming.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
            Intent.ACTION_VIEW -> incoming.dataString
            else -> return false
        }.orEmpty()
        setIntent(Intent(this,NativeMapActivity::class.java))
        importJob?.cancel()
        importDialog?.dismiss()
        setupPrompt?.dismiss()
        if(!canPlan())return true
        if(text.isBlank() || text.length>8192) {
            Toast.makeText(this,"Link ou localização inválidos.",Toast.LENGTH_LONG).show()
            return true
        }
        importDialog=ActionDialog(this,ActionTone.SAVE).setTitle("Importar localização ou rota?")
            .setMessage("O GPS Seguro vai identificar os pontos recebidos. Links curtos e endereços podem precisar de internet; textos de endereço serão consultados pelo serviço de localização do Android quando necessário. A rota só será calculada depois da sua confirmação, usando o perfil do caminhão.")
            .setNegativeButton("Cancelar",null)
            .setPositiveButton("Continuar"){_,_->beginImport(text)}.show()
        return true
    }

    private fun pasteLocation() {
        if(!canPlan())return
        importJob?.cancel()
        importDialog?.dismiss()
        val input=EditText(this).apply {
            hint="Cole o link, endereço ou coordenadas"
            inputType=android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE
            minLines=2;maxLines=5
            filters=arrayOf(android.text.InputFilter.LengthFilter(8192))
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
        }
        importDialog=ActionDialog(this,ActionTone.SAVE).setTitle("Importar link de localização")
            .setMessage("Google Maps, Waze, coordenadas, endereços e links de rota do GPS Seguro. Links curtos e buscas de endereço podem precisar de internet. Os textos de endereço serão consultados pelo serviço de localização do Android quando necessário.")
            .setView(input).setNegativeButton("Cancelar",null)
            .setPositiveButton("Importar",null).show().also { dialog ->
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                    val text=input.text.toString().trim()
                    if(text.isEmpty()) { input.error="Informe uma localização ou link.";return@setOnClickListener }
                    dialog.dismiss()
                    beginImport(text)
                }
            }
    }

    private suspend fun chooseImportedPlace(role:String,options:List<ImportedPlace>):ImportedPlace? {
        if(options.size==1)return options.first()
        return suspendCancellableCoroutine { continuation ->
            val content=LinearLayout(this).apply {
                orientation=LinearLayout.VERTICAL
                setPadding(dp(20),dp(8),dp(20),dp(12))
                addView(TextView(this@NativeMapActivity).apply {
                    text="Toque no endereço correto para selecionar."
                    setTextColor(palette.muted)
                    textSize=15f
                    setPadding(0,0,0,dp(10))
                })
            }
            val scroll=ScrollView(this).apply { addView(content) }
            val dialog=AlertDialog.Builder(this).setTitle("Confirme: $role")
                .setView(scroll)
                .setNegativeButton("Cancelar"){_,_->if(continuation.isActive)continuation.resume(null)}
                .create()
            options.forEach { place ->
                content.addView(mapButton("Selecionar $role ›\n"+place.summary(),Color.rgb(16,78,57)).apply {
                    gravity=Gravity.START or Gravity.CENTER_VERTICAL
                    setPadding(dp(16),dp(12),dp(16),dp(12))
                    textSize=15f
                    setOnClickListener {
                        if(continuation.isActive)continuation.resume(place)
                        dialog.dismiss()
                    }
                },LinearLayout.LayoutParams(-1,-2).apply { bottomMargin=dp(8) })
            }
            dialog.setOnDismissListener { if(continuation.isActive)continuation.resume(null) }
            importDialog=dialog
            continuation.invokeOnCancellation { runOnUiThread { if(dialog.isShowing)dialog.dismiss() } }
            dialog.show()
        }
    }

    private fun beginImport(text:String) {
        if(!canPlan())return
        importJob?.cancel()
        importDialog?.dismiss()
        setupPrompt?.dismiss()
        val owner=NativeTruckProfile.uid(this)
        fun ready()=resumed && !isDestroyed && !isFinishing && owner==NativeTruckProfile.uid(this) &&
            !TruckNavigation.active && !smallWindow
        fun failure(detail:String) {
            if(!ready())return
            importDialog=AlertDialog.Builder(this).setTitle("Não foi possível importar")
                .setMessage("$detail\n\nO planejamento anterior foi mantido. Confira a internet, o endereço ou compartilhe as coordenadas do alfinete.")
                .setNegativeButton("Fechar",null).setPositiveButton("Tentar novamente"){_,_->if(ready())pasteLocation()}.show()
        }
        importJob=imports.launch {
            val progress=AlertDialog.Builder(this@NativeMapActivity).setTitle("Importando rota")
                .setMessage("Identificando localização…")
                .setNegativeButton("Cancelar"){_,_->importJob?.cancel()}
                .setOnCancelListener { importJob?.cancel() }.show()
            importDialog=progress
            val found=mutableListOf<Pair<String,List<ImportedPlace>>>()
            var hasOrigin=false
            try {
                val parsed=withContext(Dispatchers.IO){ SharedMapPoint.resolveRoute(text) }
                if(!ready())return@launch
                if(parsed==null) {
                    progress.dismiss()
                    failure("Link não reconhecido ou sem destino explícito.")
                    return@launch
                }
                hasOrigin=parsed.origin!=null
                val cities=destinations.municipalities()
                val targets=buildList {
                    parsed.origin?.let { add("Origem" to it) }
                    parsed.stops.forEachIndexed { i,stop->add("Parada ${i+1}" to stop) }
                    add("Destino" to parsed.destination)
                }
                for((role,target) in targets) {
                    progress.setMessage("Identificando: $role…")
                    val candidates=ExternalTripLookup.candidates(applicationContext,cities,target)
                    if(!ready())return@launch
                    if(candidates.isEmpty()) {
                        progress.dismiss()
                        failure("Não encontramos uma localização confirmável no Brasil para: $role.")
                        return@launch
                    }
                    found.add(role to candidates)
                }
            } catch(e:CancellationException) { throw e }
              catch(_:Exception) { progress.dismiss();failure("A consulta de localização não foi concluída.");return@launch }
            finally { if(progress.isShowing)progress.dismiss() }
            if(!ready())return@launch
            val chosen=mutableListOf<ImportedPlace>()
            for((role,options) in found) {
                val place=chooseImportedPlace(role,options)?:return@launch
                if(!ready())return@launch
                chosen.add(place)
            }
            val origin=if(hasOrigin)chosen.first() else null
            val stops=chosen.drop(if(origin!=null)1 else 0).dropLast(1)
            val destination=chosen.last()
            val review=buildString {
                append("Origem\n"+(origin?.summary()?:"Minha localização"))
                stops.forEachIndexed { i,stop->append("\n\nParada ${i+1}\n"+stop.summary()) }
                append("\n\nDestino\n"+destination.summary())
                append("\n\nConfira cada ponto e as entradas para caminhões. Endereços sugeridos podem ser aproximados. O novo planejamento substituirá o rascunho; a rota será recalculada para o caminhão.")
            }
            val destinationOnly=!hasOrigin && stops.isEmpty()
            importDialog=ActionDialog(this@NativeMapActivity,ActionTone.SAVE)
                .setTitle(if(destinationOnly)"Confirme o destino recebido" else "Confirmar rota recebida")
                .setMessage(review).setNegativeButton("Cancelar",null)
                .setPositiveButton(if(destinationOnly)"Confirmar destino" else "Planejar rota"){_,_->
                    if(ready()) {
                        val edit=NativeTruckProfile.local(this@NativeMapActivity,"native_trip_draft").edit().clear()
                            .putString("destination",destination.city.code).putString("destination_label",destination.city.toString())
                        destination.point?.let { edit.putString("shared_point",SharedTripDraft.text(it)) }
                        SharedTripDraft.writeOrigin(edit,origin?.city,origin?.point)
                        SharedTripDraft.writeStops(edit,stops.map { it.city },stops.map { it.point })
                        edit.apply()
                        planTrip()
                    }
                }.show()
        }
    }

    private fun planTrip() {
        if(!canPlan())return
        if(!NativeTruckProfile.local(this,"native_trip_draft").contains("destination")) {
            destinations.open()
            return
        }
        startActivityForResult(Intent(this,NativeTripSettingsActivity::class.java)
            .putExtra("plan",true),RouteResult.REQUEST)
    }
    private fun togglePerspective() {
        followCamera.stop()
        perspective=!perspective
        mapPreferences.edit().putBoolean("perspective",perspective).apply()
        map?.let { m -> m.cameraPosition=CameraPosition.Builder(m.cameraPosition)
            .tilt(if(perspective)45.0 else 0.0).bearing(if(perspective)m.cameraPosition.bearing else 0.0).build() }
        if(driving)updateRendering()
        Toast.makeText(this,if(perspective)"Perspectiva 3D" else "Mapa 2D",Toast.LENGTH_SHORT).show()
    }
    private fun reportHere() {
        val point=PointCommand.currentPoint()
        if(point!=null)reports.choose(point)
        else AlertDialog.Builder(this).setTitle("Adicionar alerta")
            .setMessage("Para usar a posição atual, ative o GPS e aguarde precisão de até 20 m. Também é possível tocar e segurar o local no mapa.")
            .setPositiveButton("Minha localização"){_,_->locateMe()}.setNegativeButton("Voltar",null).show()
    }
    private fun profileLabel()=if(NativeTruckProfile.uid(this)==null)"Meu perfil • Fazer login" else "Meu perfil • Logado"
    private fun onMapAction(action:Action,anchor:View) {
        when(action) {
            Action.SEARCH -> if(canPlan())destinations.open()
            Action.VOICE -> assistant.record()
            Action.SETTINGS -> {
                val popup=PopupMenu(this,anchor)
                listOf("Camadas e filtros","Alertas e sons",getString(R.string.truck_settings),profileLabel(),"Planejar viagem","Aparência")
                    .forEachIndexed { i,label -> popup.menu.add(0,i,i,label) }
                popup.setOnMenuItemClickListener {
                    when(it.itemId) {
                        0 -> showFilters()
                        1 -> openScreen(NativeAlertSettingsActivity::class.java)
                        2 -> openScreen(NativeTripSettingsActivity::class.java)
                        3 -> openScreen(NativeAccountActivity::class.java)
                        4 -> planTrip()
                        5 -> chooseAppearance()
                    }
                    true
                }
                popup.show()
            }
            Action.MENU -> showMenu(anchor)
            Action.IN,Action.OUT -> {
                centerOnNextFix=false
                map?.easeCamera(CameraUpdateFactory.zoomBy(if(action==Action.IN)1.0 else -1.0),200)
            }
            Action.TILT -> togglePerspective()
            Action.LAYERS -> showFilters()
            Action.REPORT -> reportHere()
            Action.SHARE -> destinations.share(trip.current)
            Action.LOCATE -> locateMe()
            Action.COMMUNITY -> openScreen(NativeCommunityActivity::class.java)
            Action.EXPLORE -> {
                if(NavigationLocationService.nativeMonitoringActive)locateMe()
                else {
                    val center=archives.center()
                    val target=center?.let { LatLng(it.point.lat,it.point.lon) }?:LatLng(-15.8,-47.9)
                    map?.easeCamera(CameraUpdateFactory.newLatLngZoom(target,center?.zoom?.toDouble()?:4.0),400)
                }
            }
            Action.SAVED -> if(canPlan())destinations.open(true)
            Action.FUEL -> nearby(true)
            Action.POLICE -> nearby(false)
        }
    }
    private fun focusPlace(place:MapPlace) {
        follow=false;centerOnNextFix=false
        if(place.verified) {
            fuelVisible=true
            mapPreferences.edit().putBoolean("fuel",true).apply()
            applyFuelFilter()
        } else if(visibleLayers[place.layer]!=true) {
            visibleLayers[place.layer]=true
            mapPreferences.edit().putBoolean(place.layer,true).apply()
            applyCatalog(place.layer)
        }
        map?.easeCamera(CameraUpdateFactory.newCameraPosition(CameraPosition.Builder()
            .target(LatLng(place.point.lat,place.point.lon)).zoom(16.0).padding(0.0,0.0,0.0,0.0).build()),450)
        Toast.makeText(this,place.name+" • "+place.details,Toast.LENGTH_LONG).show()
    }

    private fun nearby(fuel:Boolean) {
        val target=map?.cameraPosition?.target
        if(target==null || target.latitude !in -85.0..85.0) {
            Toast.makeText(this,"Aguarde o mapa carregar ou aproxime a região.",Toast.LENGTH_SHORT).show()
            return
        }
        val center=RoadPoint(target.latitude,target.longitude)
        val source=if(fuel)"ws-anp" else "ws-police"
        if(fuel)refreshFuel()
        val local=records.asSequence().filter { it.layer==source }.map {
            MapPlace(it.layer,it.point,it.name,it.uf,it.description)
        }
        val verified=if(!fuel || fuelKey!=round(center.lat*2)/2)emptySequence()
            else fuelFeatures.asSequence().mapNotNull { f ->
                val p=f.geometry() as? Point?:return@mapNotNull null
                MapPlace("ws-fuel",RoadPoint(p.latitude(),p.longitude()),f.getStringProperty("name"),
                    f.getStringProperty("uf"),f.getStringProperty("details"),true)
            }
        val places=(local+verified).filter { region=="Todas as UFs" || it.uf.equals(region,true) }.toList()
        val title=if(fuel)"Postos" else "Bases policiais"
        val message=when {
            fuel && fuelLoading -> "Buscando postos verificados. Atualize a lista em instantes."
            fuel && (map?.cameraPosition?.zoom?:0.0)<11 -> "Aproxime o mapa para incluir postos verificados."
            fuel && !fuelVisible -> "Ative os postos verificados em Camadas."
            else -> region
        }
        if(fuel && places.isNotEmpty()) {
            if(message!=region)Toast.makeText(this,message,Toast.LENGTH_LONG).show()
            val start=trip.current?.takeIf { !TruckNavigation.active }?.stops?.firstOrNull()?.point
            fuelSearch.open(places,center,start,region,{nearby(true)},::showFilters,::focusPlace)
            return
        }
        val items=MapPlace.nearest(places.asSequence(),center,region)
        val dialog=AlertDialog.Builder(this).setTitle("$title • centro do mapa")
            .setNegativeButton("Fechar",null)
            .setNeutralButton("Atualizar"){_,_->nearby(fuel)}
            .setPositiveButton("Camadas"){_,_->showFilters()}
        if(items.isEmpty())dialog.setMessage("Nenhum resultado disponível. $message\n$catalogStatus")
        else {
            val labels=items.map { (place,km)->
                val origin=place.uf
                val distance=if(km<1)"${round(km*1000).toInt()} m" else "%.1f km".format(java.util.Locale.forLanguageTag("pt-BR"),km)
                "${place.name}\n$origin • $distance em linha reta"
            }
            dialog.setItems(labels.toTypedArray()){_,i->
                val place=items[i].first
                focusPlace(place)
            }
            if(message!=region)Toast.makeText(this,message,Toast.LENGTH_LONG).show()
        }
        dialog.show()
    }
    private fun canPlan():Boolean {
        if(!TruckNavigation.active)return true
        Toast.makeText(this,"Toque na orientação e encerre a navegação atual primeiro.",Toast.LENGTH_LONG).show()
        return false
    }
    private fun openScreen(screen:Class<out Activity>) {
        if((screen==NativeOfflineActivity::class.java || screen==NativeTripSettingsActivity::class.java) && !canPlan())return
        val intent=Intent(this,screen).addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)
        if(screen==NativeOfflineActivity::class.java || screen==NativeTripSettingsActivity::class.java)
            startActivityForResult(intent,RouteResult.REQUEST)
        else startActivity(intent)
    }
    override fun onRetainNonConfigurationInstance():Any?=trip.state
    @Deprecated("Activity result API")
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        if(requestCode==NativePmTiles.REQUEST)archives.receive(if(resultCode==RESULT_OK)data?.data else null)
        if(requestCode==RouteResult.REQUEST && resultCode==RESULT_OK) {
            RouteResult.take(this)?.let { trip.preview(it) }
        }
    }
    private fun showMenu(anchor:View) {
        val active=NavigationLocationService.nativeMonitoringActive
        val popup=PopupMenu(this,anchor)
        val options=listOf(
            if(active) "Encerrar monitoramento" else "Ativar monitoramento",
            if(online) "Mapa: somente pontos locais" else "Mapa online",
            "Camadas e filtros",
            "Legenda do mapa",
            profileLabel(),
            getString(R.string.truck_settings),
            "Alertas e sons",
            "Comunidade da estrada",
            "Planejamento offline (teste)",
            "Diagnóstico GNSS e sensores",
            "Reportar problema",
            "Histórico da conta",
            "Traçado salvo offline",
            "Atualizar catálogos",
            "Mapas offline por estado",
            "Relatar condição na via"
        )
        options.forEachIndexed { index,label -> popup.menu.add(0,index,index,label) }
        popup.menu.add(0,16,16,"Assistente de pontos")
        popup.menu.add(0,21,5,"Aparência")
        popup.menu.add(0,20,6,"🔔 Avisos da estrada")
        popup.menu.add(0,22,7,"Importar link de localização")
        if(pointAdmin.allowed) {
            popup.menu.add(0,17,17,"Administração web")
            popup.menu.add(0,18,18,"Gerenciamento e auditoria")
            popup.menu.add(0,19,19,"Cadastrar ponto")
        }
        popup.setOnMenuItemClickListener { item ->
            when(item.itemId) {
                0 -> if(active) startService(Intent(this,NavigationLocationService::class.java).setAction(NavigationLocationService.ACTION_STOP)) else locateMe()
                1 -> { archives.clear();online=!online;loadStyle() }
                2 -> showFilters()
                3 -> showLegend()
                4 -> openScreen(NativeAccountActivity::class.java)
                5 -> openScreen(NativeTripSettingsActivity::class.java)
                6 -> openScreen(NativeAlertSettingsActivity::class.java)
                7 -> openScreen(NativeCommunityActivity::class.java)
                8 -> openScreen(NativeOfflineActivity::class.java)
                9 -> openScreen(NativeMonitorActivity::class.java)
                10 -> openScreen(NativeIssueReportActivity::class.java)
                11 -> TripHistory.show(this)
                12 -> if(canPlan())trip.load()
                16 -> assistant.open()
                20 -> RoadAlerts.show(this)
                21 -> chooseAppearance()
                22 -> pasteLocation()
                17 -> pointAdmin.web()
                18 -> if(pointAdmin.allowed)openScreen(NativeAdminActivity::class.java)
                19 -> pointAdmin.choose()
                14 -> archives.choose()
                15 -> reportHere()
                13 -> { catalog.refresh(true);fuelKey=null;refreshFuel()
                    Toast.makeText(this,"Atualizando dados rodoviários…",Toast.LENGTH_SHORT).show() }
            }
            true
        }
        popup.show()
    }
    private fun removedPoint(record:RoadRecord) {
        val key=record.target?.key?:return
        if(record.layer=="ws-fuel")return // Fuel uses its own query, refreshed by the editor.
        records=records.filterNot { it.target?.key==key }
        applyCatalog(record.layer)
    }
    private fun publishedPoint(record:RoadRecord) {
        if(record.layer=="ws-fuel") {
            fuelVisible=true
            mapPreferences.edit().putBoolean("fuel",true).apply()
            fuelKey=null
            fuelRetryAt=0L
            refreshFuel()
            if(resumed && !TruckNavigation.active)focusPlace(MapPlace(record.layer,record.point,record.name,record.uf,record.description,true))
            return
        }
        val key=record.target?.key?:return
        catalog.confirmCreation(record)
        if(records.none { it.target?.key==key }) {
            records=listOf(record)+records
            applyCatalog(record.layer)
        }
        if(!resumed || isFinishing || isDestroyed || smallWindow)return
        val hidden=visibleLayers[record.layer]!=true ||
            (region!="Todas as UFs" && !region.equals(record.uf,true))
        if(TruckNavigation.active) {
            if(hidden)Toast.makeText(this,"Ponto publicado. Confira a camada ou o filtro de UF para vê-lo.",Toast.LENGTH_LONG).show()
            return
        }
        AlertDialog.Builder(this).setTitle("Ponto publicado")
            .setMessage("${record.name}\n${record.point.pretty()}\nCódigo • ${record.target.id}"+
                if(hidden)"\n\nPara mostrar o ponto, o mapa vai ajustar os filtros." else "")
            .setNegativeButton("Fechar",null)
            .setPositiveButton("Ver no mapa"){_,_->
                if(TruckNavigation.active)return@setPositiveButton
                follow=false
                centerOnNextFix=false
                visibleLayers[record.layer]=true
                if(region!="Todas as UFs" && !region.equals(record.uf,true))region="Todas as UFs"
                mapPreferences.edit().putBoolean(record.layer,true).putString("region",region).apply()
                applyFilters()
                map?.easeCamera(CameraUpdateFactory.newLatLngZoom(LatLng(record.point.lat,record.point.lon),17.0),450)
            }.show()
    }
    private fun showFilters() {
        val body=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            setPadding(dp(20),dp(12),dp(20),dp(12))
        }
        body.addView(TextView(this).apply { text=catalogStatus })
        for((id,label) in layers) {
            body.addView(CheckBox(this).apply {
                text=label;isChecked=visibleLayers[id]==true
                setOnCheckedChangeListener { _,checked -> visibleLayers[id]=checked;mapPreferences.edit().putBoolean(id,checked).apply();applyFilters() }
            })
        }
        body.addView(CheckBox(this).apply {
            text="Postos verificados";isChecked=fuelVisible
            setOnCheckedChangeListener { _,checked -> fuelVisible=checked;mapPreferences.edit().putBoolean("fuel",checked).apply();applyFuelFilter();refreshFuel() }
        })
        body.addView(CheckBox(this).apply {
            text="Referências históricas de estradas de terra"
            isChecked=dirtVisible
            setOnCheckedChangeListener { _,checked -> dirtVisible=checked;mapPreferences.edit().putBoolean("dirt",checked).apply();applyFilters() }
        })
        body.addView(TextView(this).apply { text="Estado";setPadding(0,dp(12),0,0) })
        val states=listOf("Todas as UFs","AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO")
        body.addView(Spinner(this).apply {
            adapter=ArrayAdapter(this@NativeMapActivity,android.R.layout.simple_spinner_dropdown_item,states)
            setSelection(states.indexOf(region).coerceAtLeast(0))
            onItemSelectedListener=object:AdapterView.OnItemSelectedListener {
                override fun onNothingSelected(parent:AdapterView<*>?)=Unit
                override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long) {
                    if(region!=states[position]) { region=states[position];mapPreferences.edit().putString("region",region).apply();applyFilters() }
                }
            }
        })
        AlertDialog.Builder(this).setTitle("Camadas e filtros").setView(ScrollView(this).apply { addView(body) })
            .setPositiveButton("Concluir",null).show()
    }
    private fun showLegend() {
        AlertDialog.Builder(this).setTitle("Legenda do mapa").setMessage(
            layers.values.joinToString("\n")+"\n⛽ Postos verificados\nAzul • posição ou prévia de rota\nMarrom • referência histórica de terra\nCinza • geometria local sem validação para caminhões\n\nOpenFreeMap / OpenMapTiles / © OpenStreetMap. Dados OSM (ODbL). A sinalização real prevalece."
        ).setPositiveButton("Fechar",null).show()
    }
    private fun fineGranted()=ContextCompat.checkSelfPermission(this,Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED
    private fun locateMe() {
        follow=true;centerOnNextFix=true
        if(driving)updateRendering()
        if(!NavigationLocationService.nativeMonitoringActive) requestMonitoring()
        else if(NativeGnss.currentFix()==null) Toast.makeText(this,"Aguardando posição GPS",Toast.LENGTH_SHORT).show()
    }
    private fun requestMonitoring() {
        if(!fineGranted()) {
            requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION),201)
            return
        }
        if(!getSystemService(LocationManager::class.java).isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            Toast.makeText(this,"Ative a localização do aparelho.",Toast.LENGTH_LONG).show()
            return
        }
        startMonitoring()
    }
    private fun startMonitoring() {
        if(isFinishing || !fineGranted())return
        if(NavigationLocationService.nativeMonitoringActive)return
        runCatching {
            ContextCompat.startForegroundService(this,Intent(this,NavigationLocationService::class.java)
                .setAction(NavigationLocationService.ACTION_START)
                .putExtra(NavigationLocationService.EXTRA_NATIVE_CATALOG,true))
        }.onFailure { Toast.makeText(this,"Não foi possível iniciar o serviço GPS.",Toast.LENGTH_LONG).show() }
    }
    override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<out String>,grantResults:IntArray) {
        super.onRequestPermissionsResult(requestCode,permissions,grantResults)
        when(requestCode) {
            PointAssistant.AUDIO -> assistant.permission(grantResults.firstOrNull()==PackageManager.PERMISSION_GRANTED)
            201 -> if(fineGranted())requestMonitoring() else Toast.makeText(this,"Permita a localização precisa para usar o GPS.",Toast.LENGTH_LONG).show()
        }
    }
    private fun loadStyle() {
        followCamera.stop()
        styleReady=false
        val theme=if(palette.dark)"dark" else "liberty"
        val background=if(palette.dark)"#0e1522" else "#e6eee9"
        val builder=if(online) Style.Builder().fromUri("https://tiles.openfreemap.org/styles/$theme")
            else Style.Builder().fromJson(archives.style(palette.dark)?: """{"version":8,"sources":{},"layers":[{"id":"background","type":"background","paint":{"background-color":"$background"}}]}""")
        map?.setStyle(builder) { s ->
            addLocalRoads(s)
            s.addSource(GeoJsonSource("ws-dirt-reference",FeatureCollection.fromFeatures(emptyList<Feature>())))
            s.addLayer(LineLayer("ws-dirt-reference-line","ws-dirt-reference").withProperties(lineColor(Color.rgb(166,99,36)),lineWidth(2f)).apply { setMinZoom(9f) })
            trip.install(s)
            addPoints(s,"ws-fuel",FeatureCollection.fromFeatures(emptyList<Feature>()),Color.rgb(20,118,79))
            for(id in layers.keys) {
                val color=when(id) {
                    "ws-radars","ws-restrictions","ws-bumps" -> Color.rgb(179,38,30)
                    "ws-weigh","ws-clearances" -> Color.rgb(104,62,142)
                    "ws-escape","ws-tolls","ws-segments" -> Color.rgb(145,72,0)
                    "ws-police","ws-anp" -> Color.rgb(32,73,145)
                    else -> Color.rgb(0,105,115)
                }
                addPoints(s,id,FeatureCollection.fromFeatures(emptyList<Feature>()),color)
            }
            trip.installMarkers(s)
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
        style.getLayer("ws-dirt-reference-line")?.setProperties(visibility(if(dirtVisible) Property.VISIBLE else Property.NONE))
        style.getSourceAs<GeoJsonSource>("ws-dirt-reference")?.setGeoJson(if(dirtVisible) dirtFeatures() else FeatureCollection.fromFeatures(emptyList<Feature>()))
        applyCatalog()
    }
    private fun applyCatalog(only:String?=null) {
        if(!styleReady)return
        val style=map?.style?:return
        val grouped=if(only==null)records.groupBy { it.layer } else emptyMap()
        for(id in layers.keys) {
            if(only!=null && id!=only)continue
            val rows=when {
                id=="ws-reports" -> events
                only!=null -> records.filter { it.layer==id }
                else -> grouped[id].orEmpty()
            }
            // Marker visibility follows the selected layers and UF. Direction and distance
            // only decide which alarms sound in NavigationLocationService.
            val visible=visibleLayers[id]==true
            val points=if(!visible)emptyList() else rows.mapNotNull { r ->
                if(id!="ws-reports" && region!="Todas as UFs" && !region.equals(r.uf,true))return@mapNotNull null
                Feature.fromGeometry(Point.fromLngLat(r.point.lon,r.point.lat)).apply {
                    r.target?.let { addStringProperty("master_key",it.key) }
                    addStringProperty("name",r.name)
                    addStringProperty("details",r.details(profile))
                    if(id in listOf("ws-weigh","ws-rest","ws-services"))addStringProperty("place_id",r.row.optString("id"))
                }
            }
            style.getSourceAs<GeoJsonSource>(id)?.setGeoJson(FeatureCollection.fromFeatures(points))
            style.getLayer(id+"-marker")?.setProperties(visibility(if(visible)Property.VISIBLE else Property.NONE))
        }
    }
    // Same pictograms and colors as roadPointEmoji in the WS web map. Rasterize
    // once per style using Android's local emoji font, so these icons also work
    // without a webfont, network sprite sheet, or WebView.
    private fun markerBitmap(symbol:String,color:Int):Bitmap {
        val size=dp(36).coerceAtLeast(36)
        val bitmap=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888).apply {
            density=resources.displayMetrics.densityDpi
        }
        val c=Canvas(bitmap)
        val paint=Paint(Paint.ANTI_ALIAS_FLAG)
        val center=size/2f
        paint.color=color
        c.drawCircle(center,center,center-dp(2),paint)
        paint.color=Color.WHITE
        paint.style=Paint.Style.STROKE;paint.strokeWidth=dp(2).toFloat()
        c.drawCircle(center,center,center-dp(2),paint)
        paint.style=Paint.Style.FILL;paint.textAlign=Paint.Align.CENTER
        paint.textSize=dp(22).toFloat()
        val metrics=paint.fontMetrics
        c.drawText(symbol,center,center-(metrics.ascent+metrics.descent)/2f,paint)
        return bitmap
    }
    private fun addPoints(style:Style,id:String,features:FeatureCollection,color:Int) {
        style.addSource(GeoJsonSource(id,features))
        if(id=="ws-position"){
            style.addImage("truck-arrow",if(driving)TruckIcons.position(dp(48),true) else locationIcon(true))
            style.addImage("truck-still",if(driving)TruckIcons.position(dp(48),false) else locationIcon(false))
            style.addLayer(SymbolLayer("ws-position-truck",id).withProperties(
                iconImage("truck-still"),iconSize(1f),iconAllowOverlap(true),iconIgnorePlacement(true),
                iconRotationAlignment(Property.ICON_ROTATION_ALIGNMENT_MAP),
                iconPitchAlignment(Property.ICON_PITCH_ALIGNMENT_VIEWPORT)))
            return
        }
        val symbol=layers[id]?.substringBefore(" ")?:"⛽"
        val imageId=id+"-pictogram"
        style.addImage(imageId,markerBitmap(symbol,color))
        val layer=SymbolLayer(id+"-marker",id).withProperties(
            iconImage(imageId),iconSize(1f),iconAllowOverlap(true),iconIgnorePlacement(true))
        // At road zoom a street label must not hide a verified point.
        layer.setMinZoom(if(id=="ws-escape" || id=="ws-fuel" || id=="ws-anp") 11f else 10f)
        style.addLayer(layer)
    }
    private fun createDashboard() {
        dashboard=TruckDashboard(this,trip::options,{
            AlertDialog.Builder(this).setTitle("Encerrar navegação?")
                .setMessage("O monitoramento de estrada continuará ativo.")
                .setNegativeButton("Voltar",null).setPositiveButton("Encerrar"){_,_->TruckNavigation.stop()}.show()
        },::showMenu,::locateMe,::togglePerspective,{
            if(!NavigationLocationService.nativeVoiceEnabled) {
                Toast.makeText(this,"Ative a voz das manobras em Alertas e sons.",Toast.LENGTH_LONG).show()
                openScreen(NativeAlertSettingsActivity::class.java)
            } else {
                TruckNavigation.toggleMute()
                Toast.makeText(this,if(TruckNavigation.muted)"Manobras sem voz • alertas mantidos" else "Voz das manobras ativada",Toast.LENGTH_SHORT).show()
            }
        })
        dashboard.attach(root,mapFrame,alertView,listOf(explorer,explorer.tabs,explorer.community),voiceShortcut)
    }

    private fun applyWindowMode() {
        val config=resources.configuration
        if(!smallWindow && dashboard.compact!=(config.screenHeightDp<510 && config.screenWidthDp>=480)) {
            dashboard.detach()
            createDashboard()
        }
        dashboard.visible(driving,smallWindow)
        quick.orientation=if(config.screenWidthDp>=500 && config.screenHeightDp<500)LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        quick.visibility=if(smallWindow)View.GONE else View.VISIBLE
        if(smallWindow)alertView.visibility=View.GONE
        map?.uiSettings?.apply {
            isCompassEnabled=driving && !smallWindow
            isLogoEnabled=!smallWindow
        }
        ViewCompat.requestApplyInsets(root)
    }

    private val onMapFix:()->Unit={
        if(rendering && driving) {
            handler.removeCallbacks(refresh)
            handler.post(refresh)
        }
    }
    // PiP pauses the Activity while its map is still visible. Run exactly one refresh loop.
    private fun updateRendering() {
        val render=visibleWindow && (resumed || smallWindow || TruckNavigation.active)
        if(render)NativeGnss.onMapFix=onMapFix
        else {
            if(NativeGnss.onMapFix===onMapFix)NativeGnss.onMapFix=null
            followCamera.stop()
        }
        if(render!=rendering) {
            rendering=render
            if(render)mapView.onResume() else mapView.onPause()
        }
        handler.removeCallbacks(refresh)
        if(render)handler.post(refresh)
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        pip.leave(TruckNavigation.active)
    }

    override fun onPictureInPictureRequested():Boolean = pip.enter(TruckNavigation.active)

    override fun onPictureInPictureModeChanged(inPip:Boolean,newConfig:Configuration) {
        super.onPictureInPictureModeChanged(inPip,newConfig)
        smallWindow=inPip
        if(inPip) {
            trip.dismissOptions()
            assistant.stop()
        } else if(driving) {
            follow=true
            centerOnNextFix=true
        }
        applyWindowMode()
        updateRendering()
    }

    override fun onConfigurationChanged(newConfig:Configuration) {
        super.onConfigurationChanged(newConfig)
        applyWindowMode()
        updateRendering()
    }

    override fun onStart(){
        super.onStart()
        mapView.onStart()
        visibleWindow=true
        smallWindow=isInPictureInPictureMode
        applyWindowMode()
        reports.start()
        pointAdmin.start()
        updateRendering()
    }
    override fun onResume(){
        super.onResume()
        resumed=true
        trip.checkOwner()
        pip.sync(TruckNavigation.active)
        val current=NativeTruckProfile.load(this)
        if(profile!=current){profile=current;applyCatalog()}
        if(!receiveLocation() && importJob?.isActive!=true && importDialog?.isShowing!=true && setupPrompt?.isShowing!=true && !TruckNavigation.active && trip.state==null &&
            NativeGnss.currentFix()?.let { it.hasSpeed() && it.speed>=1.5f }!=true) {
            setupPrompt=TruckSetup.offer(this,current) {
                openScreen(NativeTripSettingsActivity::class.java)
            }
        }
        catalog.watch()
        refreshFuel()
        updateRendering()
    }
    override fun onPause(){
        assistant.stop()
        resumed=false
        updateRendering()
        super.onPause()
    }
    override fun onStop(){
        visibleWindow=false
        catalog.unwatch()
        stopFuel()
        updateRendering()
        setupPrompt?.dismiss()
        setupPrompt=null
        pointAdmin.stop()
        reports.stop()
        mapView.onStop()
        super.onStop()
    }
    override fun onLowMemory(){super.onLowMemory();mapView.onLowMemory()}
    override fun onSaveInstanceState(outState:Bundle){outState.putString("pending_pmtiles",archives.pending);outState.putBoolean("online",online);super.onSaveInstanceState(outState);mapView.onSaveInstanceState(outState)}
    override fun onDestroy(){
        imports.cancel()
        importDialog?.dismiss()
        if(NativeGnss.onMapFix===onMapFix)NativeGnss.onMapFix=null
        if(::followCamera.isInitialized)followCamera.stop()
        fuelSearch.close();destinations.close();archives.close();catalog.close();trip.close()
        handler.removeCallbacks(refresh);mapView.onDestroy();super.onDestroy()
    }
}

