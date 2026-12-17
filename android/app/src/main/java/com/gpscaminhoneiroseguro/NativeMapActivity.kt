package com.gpscaminhoneiroseguro

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.location.LocationManager
import android.os.Build
import android.widget.PopupMenu
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowCompat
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
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.geojson.LineString
import org.maplibre.android.style.layers.PropertyFactory.*
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Feature
import org.maplibre.geojson.Point

/** Native map experiment. Offline POI layers are independent from the online basemap. */
class NativeMapActivity : Activity() {
    private lateinit var mapView: MapView
    private lateinit var info: TextView
    private lateinit var speedView: TextView
    private lateinit var alertView: TextView
    private var map: MapLibreMap? = null
    private var follow = true
    private var perspective = true
    private var fuelVisible = true
    private val mapPreferences by lazy { getSharedPreferences("native_map_ui",MODE_PRIVATE) }
    private var centerOnNextFix = true
    private var online = true
    private lateinit var archives:NativePmTiles
    private var requestedStart = false
    private var dirtVisible = false
    private var styleReady = false
    private var region = "Todas as UFs"
    private var fuelFeatures = emptyList<Feature>()
    private var fuelKey:Double?=null
    private var fuelLoadedAt=0L
    private var fuelLoading=false
    private var fuelRetryAt=0L
    private fun refreshFuel() {
        val currentMap=map?:return
        if(!styleReady||!fuelVisible||currentMap.cameraPosition.zoom<11.0||fuelLoading||System.currentTimeMillis()<fuelRetryAt)return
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
                if(isDestroyed || isFinishing)return@addOnCompleteListener
                if(!task.isSuccessful){fuelRetryAt=System.currentTimeMillis()+60_000L;return@addOnCompleteListener}
                fuelKey=key;fuelLoadedAt=System.currentTimeMillis()
                fuelFeatures=task.result?.documents?.take(300)?.mapNotNull { doc ->
                    val p=doc.getGeoPoint("location")?:return@mapNotNull null
                    Feature.fromGeometry(Point.fromLngLat(p.longitude,p.latitude)).apply {
                        addStringProperty("name",doc.getString("name")?:"Posto de combustível")
                        addStringProperty("uf",doc.getString("state_code").orEmpty())
                        addStringProperty("station_id",doc.id)
                        addStringProperty("details",listOfNotNull("Posto verificado",doc.getString("city"),doc.getString("osm_address"),
                            doc.getString("osm_opening_hours"),doc.getString("osm_fuel_types"),doc.getString("osm_services")).joinToString(" • "))
                    }
                }.orEmpty()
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
    private val dirtFiles=mapOf("MT" to "estradas-terra-mt-intermat.json","PR" to "estradas-terra-pr-iat.json","RS" to "estradas-terra-rs-daer.json","SC" to "estradas-terra-sc-sie.json")

    private val handler = Handler(Looper.getMainLooper())
    private val refresh = object : Runnable {
        override fun run() {
            trip.sync()
            val vehicle=TruckNavigation.route?.guidance?.profile
            if(driving!=(vehicle!=null)) {
                driving=vehicle!=null
                dashboard.visible(driving)
                voiceShortcut.visibility=if(driving)View.VISIBLE else View.GONE
                if(!driving)map?.let { m->
                    m.cameraPosition=CameraPosition.Builder(m.cameraPosition).padding(0.0,0.0,0.0,0.0).build()
                }
                if(map!=null)loadStyle()
            }
            val elapsed=android.os.SystemClock.elapsedRealtime()
            val fix=if(NavigationLocationService.nativeMonitoringActive)NativeGnss.currentFix()?.takeIf {
                !driving || (it.accuracy in 0.1f..20f && elapsed-it.elapsedRealtimeNanos/1000000 in 0..5000)
            } else null
            val course=fix?.takeIf { it.hasBearing() && it.hasSpeed() && it.speed>=2f }?.bearing
            if(vehicle!=null) {
                val radar=NavigationLocationService.nativeRadarLimit?.takeIf { it.fixTimeNanos==fix?.elapsedRealtimeNanos }
                val speed=fix?.takeIf { it.hasSpeed() && it.speed.isFinite() && it.speed>=0 }?.let { round(it.speed*3.6).toInt() }
                val prompt=if(fix==null)"GPS impreciso • orientação suspensa" else TruckNavigation.message.orEmpty()
                dashboard.render(vehicle,if(fix==null)null else TruckNavigation.panel(elapsed),
                    prompt,speed,radar?.kmh,TruckNavigation.muted || !NavigationLocationService.nativeVoiceEnabled,perspective,System.currentTimeMillis())
                if(styleReady)map?.style?.getLayer("ws-position-truck")?.setProperties(
                    iconImage(if(course==null)"truck-still" else "truck-arrow"),iconRotate(course?:0f))
            }
            if(styleReady) map?.style?.getSourceAs<GeoJsonSource>("ws-position")?.setGeoJson(
                FeatureCollection.fromFeatures(if(fix!=null) listOf(Feature.fromGeometry(Point.fromLngLat(fix.longitude,fix.latitude))) else emptyList()))
            if(fix!=null && follow && styleReady) map?.let {
                val camera = CameraPosition.Builder(it.cameraPosition)
                    .target(LatLng(fix.latitude,fix.longitude))
                if(driving)camera.padding(0.0,mapView.height*0.21,0.0,0.0)
                if(centerOnNextFix) { camera.zoom(if(driving)16.8 else 16.0); centerOnNextFix=false }
                camera.tilt(if(perspective) 45.0 else 0.0)
                if(!perspective) camera.bearing(0.0)
                else if(fix.hasBearing() && fix.hasSpeed() && fix.speed >= 2.0f) camera.bearing(fix.bearing.toDouble())
                it.cameraPosition = camera.build()
            }
            speedView.text=if(fix!=null && fix.hasSpeed()) "${kotlin.math.round(fix.speed * 3.6).toInt()}\nkm/h" else "—\nkm/h"
            val active = NavigationLocationService.nativeMonitoringActive
            val status=NavigationLocationService.nativeStatus
            val notice=NavigationLocationService.nativeRoadNotice?.takeIf {
                android.os.SystemClock.elapsedRealtime()-it.createdAt in 0L..15000L
            }
            val showAlert=active && fix!=null && (notice!=null || status.contains(Regex(" a [0-9]+ m")))
            alertView.visibility=if(showAlert) View.VISIBLE else View.GONE
            if(showAlert) {
                alertView.maxLines=if(driving)2 else Int.MAX_VALUE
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
            info.text = when {
                fix != null -> "GPS ±${fix.accuracy.toInt()} m$mode"
                active -> "GPS ativo • aguardando localização$mode"
                else -> "GPS desligado • Minha localização$mode"
            }
            reports.refresh()
            handler.postDelayed(this,1000)
        }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        perspective=mapPreferences.getBoolean("perspective",true)
        fuelVisible=mapPreferences.getBoolean("fuel",true)
        dirtVisible=mapPreferences.getBoolean("dirt",false)
        region=mapPreferences.getString("region","Todas as UFs") ?: "Todas as UFs"
        visibleLayers.keys.toList().forEach { visibleLayers[it]=mapPreferences.getBoolean(it,true) }
        MapLibre.getInstance(this)
        val green=Color.rgb(14,62,47)
        val root=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            setBackgroundColor(green)
        }
        // Android 15/16 enforce edge-to-edge. Keep content outside both system bars,
        // including cutouts and three-button navigation, in portrait and landscape.
        ViewCompat.setOnApplyWindowInsetsListener(root) { view,insets ->
            val safe=insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(safe.left,safe.top,safe.right,safe.bottom)
            insets
        }
        val toolbar=LinearLayout(this).apply {
            orientation=LinearLayout.HORIZONTAL
            gravity=Gravity.CENTER_VERTICAL
            setPadding(dp(12),0,dp(8),0)
        }
        toolbar.addView(TextView(this).apply {
            text="GPS Seguro";textSize=18f;gravity=Gravity.CENTER_VERTICAL;setTextColor(Color.WHITE)
        },LinearLayout.LayoutParams(0,dp(48),1f).apply { gravity=Gravity.CENTER_VERTICAL })
        val plan=mapButton("Planejar viagem",Color.rgb(38,98,76)).apply {
            contentDescription="Planejar viagem entre municípios"
            setOnClickListener { if(canPlan())startActivityForResult(Intent(this@NativeMapActivity,NativeTripSettingsActivity::class.java).putExtra("plan",true),RouteResult.REQUEST) }
        }
        val menu=mapButton("Menu",Color.rgb(38,98,76)).apply {
            contentDescription="Abrir menu do GPS"
            setOnClickListener { showMenu(this) }
        }
        toolbar.addView(plan,LinearLayout.LayoutParams(-2,dp(48)))
        toolbar.addView(menu,LinearLayout.LayoutParams(-2,dp(48)))
        root.addView(toolbar)
        info=TextView(this).apply {
            text="GPS desligado • toque em Minha localização"
            textSize=13f;setTextColor(Color.WHITE);setPadding(dp(12),0,dp(12),dp(6))
        }
        root.addView(info)
        val routeButton=mapButton("Prévia",Color.rgb(21,76,142))
        root.addView(routeButton,LinearLayout.LayoutParams(-1,-2))
        trip=NativeRouteMap(this,routeButton,{ map },{ follow=false;centerOnNextFix=false },{ locateMe() }) {
            Triple(records,profile,catalogStatus)
        }
        catalog=NativeRoadCatalog(this) { rows,status ->
            records=rows
            catalogStatus=status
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
        val mapFrame=FrameLayout(this)
        mapFrame.addView(mapView,FrameLayout.LayoutParams(-1,-1))
        speedView=TextView(this).apply {
            text="—\nkm/h";textSize=22f;gravity=Gravity.CENTER;setTextColor(Color.WHITE)
            setBackgroundColor(green);elevation=dp(4).toFloat()
            contentDescription="Velocidade medida pelo GPS em quilômetros por hora"
        }
        mapFrame.addView(speedView,FrameLayout.LayoutParams(dp(88),dp(78),Gravity.TOP or Gravity.START).apply { setMargins(dp(12),dp(12),0,0) })
        val locate=mapButton("⊕  Minha localização",green).apply {
            contentDescription="Ativar GPS ou recentralizar minha localização"
            elevation=dp(6).toFloat()
            setOnClickListener { locateMe() }
        }
        // Leave the map's attribution visible and keep the control above
        // the bottom navigation bar; the root additionally consumes system insets.
        mapFrame.addView(locate,FrameLayout.LayoutParams(-2,dp(52),Gravity.BOTTOM or Gravity.END).apply {
            setMargins(dp(12),dp(12),dp(16),dp(48))
        })
        val perspectiveButton=mapButton("2D / 3D",green).apply {
            contentDescription="Alternar perspectiva do mapa"
            setOnClickListener {
                perspective=!perspective
                mapPreferences.edit().putBoolean("perspective",perspective).apply()
                map?.let { m -> m.cameraPosition=CameraPosition.Builder(m.cameraPosition)
                    .tilt(if(perspective) 45.0 else 0.0).bearing(if(perspective) m.cameraPosition.bearing else 0.0).build() }
                Toast.makeText(this@NativeMapActivity,if(perspective) "Perspectiva 3D" else "Mapa 2D",Toast.LENGTH_SHORT).show()
            }
        }
        mapFrame.addView(perspectiveButton,FrameLayout.LayoutParams(-2,dp(48),Gravity.TOP or Gravity.END).apply { setMargins(dp(12),dp(12),dp(16),0) })
        val controls=LinearLayout(this).apply {
            orientation=LinearLayout.HORIZONTAL
            setPadding(dp(4),0,dp(4),0)
            val shortcuts=listOf("Camadas","Comunidade","Perfil")
            shortcuts.forEachIndexed { index,label ->
                addView(mapButton(label,green).apply {
                    setOnClickListener {
                        when(index) {
                            0 -> showFilters()
                            1 -> openScreen(NativeCommunityActivity::class.java)
                            2 -> openScreen(NativeTripSettingsActivity::class.java)
                        }
                    }
                },LinearLayout.LayoutParams(0,dp(52),1f))
            }
        }
        alertView=TextView(this).apply {
            textSize=18f;gravity=Gravity.CENTER;setTextColor(Color.WHITE)
            setBackgroundColor(Color.rgb(130,65,0));setPadding(dp(12),dp(10),dp(12),dp(10))
            visibility=View.GONE
        }
        val addPoint=mapButton("+ Ponto",Color.rgb(15,78,149)).apply {
            contentDescription="Cadastrar ponto permanente"
        }
        mapFrame.addView(addPoint,FrameLayout.LayoutParams(-2,dp(48),Gravity.BOTTOM or Gravity.START).apply {
            setMargins(dp(12),0,0,dp(48))
        })
        pointAdmin=NativePointAdmin(this,addPoint){ catalog.refresh(true) }
        val listening=mapButton("Ouvindo • Parar",Color.rgb(144,39,24))
        assistant=PointAssistant(this,listening,pointAdmin,reports)
        fun mic()=ImageButton(this).apply {
            contentDescription="Assistente de pontos por voz ou texto"
            setPadding(dp(12),dp(12),dp(12),dp(12))
            scaleType=ImageView.ScaleType.FIT_XY
            setImageDrawable(TruckIcons.Icon("M9 5A3 3 0 0 1 15 5V11A3 3 0 0 1 9 11Z M5 10V11A7 7 0 0 0 19 11V10 M12 18V22 M9 22H15"))
            background=android.graphics.drawable.GradientDrawable().apply {
                setColor(Color.rgb(12,83,166))
                cornerRadius=dp(24).toFloat()
            }
            setOnClickListener { assistant.open() }
        }
        controls.addView(mic(),LinearLayout.LayoutParams(dp(48),dp(48)))
        voiceShortcut=mic().apply { visibility=View.GONE }
        mapFrame.addView(voiceShortcut,FrameLayout.LayoutParams(dp(48),dp(48),Gravity.BOTTOM or Gravity.END).apply {
            setMargins(0,0,dp(12),dp(48))
        })
        root.addView(listening,LinearLayout.LayoutParams(-1,dp(48)))
        root.addView(alertView,LinearLayout.LayoutParams(-1,-2))
        root.addView(mapFrame,LinearLayout.LayoutParams(-1,0,1f))
        root.addView(controls)
        dashboard=TruckDashboard(this,trip::options,{
            AlertDialog.Builder(this).setTitle("Encerrar navegação?")
                .setMessage("O monitoramento de estrada continuará ativo.")
                .setNegativeButton("Voltar",null).setPositiveButton("Encerrar"){_,_->TruckNavigation.stop()}.show()
        },::showMenu,::locateMe,{ perspectiveButton.performClick() },{
            if(!NavigationLocationService.nativeVoiceEnabled) {
                Toast.makeText(this,"Ative os avisos de voz e reinicie o monitoramento.",Toast.LENGTH_LONG).show()
                openScreen(NativeAlertSettingsActivity::class.java)
            } else {
                TruckNavigation.toggleMute()
                Toast.makeText(this,if(TruckNavigation.muted)"Manobras sem voz • alertas mantidos" else "Voz das manobras ativada",Toast.LENGTH_SHORT).show()
            }
        },{
            TruckNavigation.route?.guidance?.profile?.let { truck ->
                AlertDialog.Builder(this).setTitle("Caminhão nesta viagem").setMessage(truck.description())
                    .setPositiveButton("Voltar",null).show()
            }
        })
        dashboard.attach(root,mapFrame,alertView,listOf(toolbar,info,speedView,locate,perspectiveButton,controls))
        setContentView(root)
        ViewCompat.requestApplyInsets(root)
        WindowCompat.getInsetsController(window,root).apply {
            isAppearanceLightStatusBars=false
            isAppearanceLightNavigationBars=false
        }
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
                if(pointAdmin.allowed)AlertDialog.Builder(this).setTitle("Local selecionado")
                    .setItems(arrayOf("Cadastrar ponto","Relatar condição na via")){_,which->
                        if(which==0)pointAdmin.choose(selected) else reports.choose(selected)
                    }.setNegativeButton("Voltar",null).show()
                else reports.choose(selected)
                true
            }
            m.addOnMapClickListener { point ->
                val xy=m.projection.toScreenLocation(point)
                if(!styleReady)return@addOnMapClickListener false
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
    private fun canPlan():Boolean {
        if(!TruckNavigation.active)return true
        Toast.makeText(this,"Toque na orientação e encerre a navegação atual primeiro.",Toast.LENGTH_LONG).show()
        return false
    }
    private fun openScreen(screen:Class<out Activity>) {
        if((screen==NativeOfflineActivity::class.java || screen==NativeTripSettingsActivity::class.java) && !canPlan())return
        val intent=Intent(this,screen)
        if(screen==NativeOfflineActivity::class.java || screen==NativeTripSettingsActivity::class.java)
            startActivityForResult(intent,RouteResult.REQUEST)
        else startActivity(intent)
    }
    override fun onRetainNonConfigurationInstance():Any?=trip.state
    @Deprecated("Activity result API")
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        if(requestCode==PointAssistant.DICTATION && resultCode==RESULT_OK)
            assistant.dictation(data?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)?.firstOrNull())
        if(requestCode==NativePmTiles.REQUEST)archives.receive(if(resultCode==RESULT_OK)data?.data else null)
        if(requestCode==RouteResult.REQUEST && resultCode==RESULT_OK) {
            RouteResult.take(this)?.let { trip.show(it) }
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
            "Meu perfil",
            "Perfil do caminhão e viagem",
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
                17 -> pointAdmin.web()
                18 -> if(pointAdmin.allowed)openScreen(NativeAdminActivity::class.java)
                19 -> pointAdmin.choose()
                14 -> archives.choose()
                15 -> {
                    val fix=NativeGnss.currentFix()
                    if(fix!=null)reports.choose(RoadPoint(fix.latitude,fix.longitude))
                    else Toast.makeText(this,"Toque e segure o ponto no mapa ou ative a localização.",Toast.LENGTH_LONG).show()
                }
                13 -> { catalog.refresh(true);fuelKey=null;refreshFuel()
                    Toast.makeText(this,"Atualizando dados rodoviários…",Toast.LENGTH_SHORT).show() }
            }
            true
        }
        popup.show()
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
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED) {
            requestedStart=true
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),202)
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
            202 -> if(requestedStart) {
                requestedStart=false
                if(Build.VERSION.SDK_INT<33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED)startMonitoring()
                else Toast.makeText(this,"Autorize notificações para acompanhar o monitoramento.",Toast.LENGTH_LONG).show()
            }
        }
    }
    private fun loadStyle() {
        styleReady=false
        val theme=if(driving)"dark" else "liberty"
        val background=if(driving)"#0e1522" else "#e6eee9"
        val builder=if(online) Style.Builder().fromUri("https://tiles.openfreemap.org/styles/$theme")
            else Style.Builder().fromJson(archives.style(driving)?: """{"version":8,"sources":{},"layers":[{"id":"background","type":"background","paint":{"background-color":"$background"}}]}""")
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
            val rows=if(id=="ws-reports")events else grouped[id].orEmpty()
            val visible=visibleLayers[id]==true
            val points=if(!visible)emptyList() else rows.mapNotNull { r ->
                if(id!="ws-reports" && region!="Todas as UFs" && !region.equals(r.uf,true))return@mapNotNull null
                Feature.fromGeometry(Point.fromLngLat(r.point.lon,r.point.lat)).apply {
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
            if(driving) {
                style.addImage("truck-arrow",TruckIcons.position(dp(48),true))
                style.addImage("truck-still",TruckIcons.position(dp(48),false))
                style.addLayer(SymbolLayer("ws-position-truck",id).withProperties(
                    iconImage("truck-still"),iconSize(1f),iconAllowOverlap(true),iconIgnorePlacement(true),
                    iconRotationAlignment(Property.ICON_ROTATION_ALIGNMENT_MAP),
                    iconPitchAlignment(Property.ICON_PITCH_ALIGNMENT_VIEWPORT)))
                return
            }
            style.addLayer(CircleLayer(id+"-circle",id).withProperties(
                circleColor(color),circleRadius(8f),circleStrokeWidth(2f),circleStrokeColor(Color.WHITE)))
            return
        }
        val symbol=layers[id]?.substringBefore(" ")?:"⛽"
        val imageId=id+"-pictogram"
        style.addImage(imageId,markerBitmap(symbol,color))
        val layer=SymbolLayer(id+"-marker",id).withProperties(
            iconImage(imageId),iconSize(1f),iconAllowOverlap(false),iconIgnorePlacement(false))
        // Road names and highway geometry are the priority at country and state scale.
        layer.setMinZoom(if(id=="ws-escape" || id=="ws-fuel" || id=="ws-anp") 11f else 10f)
        style.addLayer(layer)
    }
    override fun onStart(){super.onStart();mapView.onStart();reports.start();pointAdmin.start()}
    override fun onResume(){
        super.onResume()
        mapView.onResume()
        trip.checkOwner()
        val current=NativeTruckProfile.load(this)
        if(profile!=current){profile=current;applyCatalog()}
        catalog.refresh()
        handler.removeCallbacks(refresh)
        handler.post(refresh)
    }
    override fun onPause(){assistant.stop();handler.removeCallbacks(refresh);mapView.onPause();super.onPause()}
    override fun onStop(){pointAdmin.stop();reports.stop();mapView.onStop();super.onStop()}
    override fun onLowMemory(){super.onLowMemory();mapView.onLowMemory()}
    override fun onSaveInstanceState(outState:Bundle){outState.putString("pending_pmtiles",archives.pending);outState.putBoolean("online",online);super.onSaveInstanceState(outState);mapView.onSaveInstanceState(outState)}
    override fun onDestroy(){archives.close();catalog.close();trip.close();handler.removeCallbacks(refresh);mapView.onDestroy();super.onDestroy()}
}
