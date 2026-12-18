package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Color
import android.util.AtomicFile
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.Toast
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.PropertyFactory.*
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.*
import java.util.concurrent.Executors

internal class NativeRouteMap(private val screen:Activity,private val button:Button,
    private val map:()->MapLibreMap?,private val releaseFollow:()->Unit,private val followTruck:()->Unit,
    private val review:()->Triple<List<RoadRecord>,NativeTruckProfile?,String>) {
    data class State(val routes:List<NativeRoute>,val selected:Int,val uid:String?)
    private val worker=Executors.newSingleThreadExecutor()
    var state:State?=null
        private set
    private var fit=false
    val current get()=state?.run { routes[selected] }
    private val begin=Button(screen).apply {
        text="Iniciar viagem"
        isAllCaps=false
        setTextColor(Color.WHITE)
        backgroundTintList=android.content.res.ColorStateList.valueOf(Color.rgb(16,78,57))
        setOnClickListener {
            checkOwner()
            if(!TruckNavigation.active)current?.let { start(it) }
        }
    }
    val previewActions=LinearLayout(screen).apply {
        visibility=View.GONE
        addView(begin,LinearLayout.LayoutParams(0,-2,1.4f))
        addView(Button(screen).apply {
            text="Cancelar"
            isAllCaps=false
            setOnClickListener { if(!TruckNavigation.active)clear() }
        },LinearLayout.LayoutParams(0,-2,1f))
    }
    init {
        button.visibility=View.GONE
        button.maxLines=4
        button.ellipsize=android.text.TextUtils.TruncateAt.END
        button.setOnClickListener { options() }
    }
    fun close(){worker.shutdownNow()}
    private var tracking=false
    fun sync() {
        TruckNavigation.checkOwner(screen)
        val r=TruckNavigation.route
        if(r==null) {
            if(tracking)clear()
            tracking=false
            return
        }
        if(!tracking || current!==r) {
            state=State(listOf(r),0,NativeTruckProfile.uid(screen))
            fit=false
            button.visibility=View.GONE
            previewActions.visibility=View.GONE
            draw()
            if(!tracking)followTruck()
            tracking=true
        }
    }
    fun checkOwner() {
        if(state!=null && state?.uid!=NativeTruckProfile.uid(screen))clear()
    }
    private fun clear(){
        state=null
        fit=false
        previewActions.visibility=View.GONE
        button.visibility=View.GONE
        draw()
    }
    fun install(style:Style) {
        style.addSource(GeoJsonSource("trip-others",FeatureCollection.fromFeatures(emptyList<Feature>())))
        style.addLayer(LineLayer("trip-alternatives","trip-others").withProperties(
            lineWidth(5f),lineJoin("round"),lineCap("round"),lineColor(Color.rgb(108,122,151))))
        style.addSource(GeoJsonSource("trip-line",FeatureCollection.fromFeatures(emptyList<Feature>())))
        val active=TruckNavigation.active
        style.addLayer(LineLayer("trip-outline","trip-line").withProperties(
            lineWidth(if(active)12f else 8f),lineJoin("round"),lineCap("round"),lineColor(Color.WHITE)))
        style.addLayer(LineLayer("trip-route","trip-line").withProperties(lineWidth(if(active)9f else 5f),
            lineJoin("round"),lineCap("round"),lineColor(if(active)Color.rgb(14,128,255) else Color.rgb(16,88,196))))
        style.addSource(GeoJsonSource("trip-points",FeatureCollection.fromFeatures(emptyList<Feature>())))
        style.addLayer(CircleLayer("trip-stops","trip-points").withProperties(circleRadius(7f),circleStrokeWidth(3f),
            circleStrokeColor(Color.WHITE),circleColor(Color.rgb(180,69,0))))
        draw()
    }
    private fun choice(index:Int,route:NativeRoute):String {
        val via=route.guidance?.roads.orEmpty().joinToString(" • ")
        val label=if(index==0 && (state?.routes?.size?:0)>1)"Rota 1 • Mais curta" else "Rota ${index+1}"
        return "$label • ${route.summary()}"+if(via.isBlank())"" else "\n$via"
    }

    fun preview(routes:List<NativeRoute>) {
        show(routes)
        if(routes.size<2)return
        val snapshot=state
        val choices=routes.mapIndexed(::choice).toTypedArray()
        AlertDialog.Builder(screen).setTitle("Escolha a rota de caminhão")
            .setSingleChoiceItems(choices,0){dialog,index->
                dialog.dismiss()
                checkOwner()
                if(state===snapshot && !TruckNavigation.active)show(routes,index)
            }
            .setNegativeButton("Ver no mapa",null).show()
    }

    fun show(routes:List<NativeRoute>,selected:Int=0) {
        releaseFollow()
        state=State(routes,selected,NativeTruckProfile.uid(screen))
        fit=true
        button.visibility=View.VISIBLE
        previewActions.visibility=View.VISIBLE
        begin.visibility=if(routes[selected].guidance!=null)View.VISIBLE else View.GONE
        val label=when {
            routes[selected].guidance==null -> "Referência visual"
            routes.size>1 && selected==0 -> "Mais curta • Rota"
            routes.size>1 -> "Rota"
            else -> "Caminhão • prévia"
        }
        button.text=screen.getString(R.string.truck_summary,label,selected+1,routes.size,routes[selected].summary())
        draw()
    }
    private fun draw() {
        val m=map()?:return
        val s=m.style?:return
        val line=s.getSourceAs<GeoJsonSource>("trip-line")?:return
        val route=current
        val others=state?.routes.orEmpty().filter { it!==route }
        val alternatives=others.map { other ->
            Feature.fromGeometry(LineString.fromLngLats(other.path.map { Point.fromLngLat(it.lon,it.lat) }))
        }
        s.getSourceAs<GeoJsonSource>("trip-others")?.setGeoJson(FeatureCollection.fromFeatures(alternatives))
        val coords=route?.path.orEmpty().map { Point.fromLngLat(it.lon,it.lat) }
        val lines=if(coords.isEmpty()) emptyList() else listOf(Feature.fromGeometry(LineString.fromLngLats(coords)))
        line.setGeoJson(FeatureCollection.fromFeatures(lines))
        s.getSourceAs<GeoJsonSource>("trip-points")?.setGeoJson(FeatureCollection.fromFeatures(
            route?.stops.orEmpty().map { Feature.fromGeometry(Point.fromLngLat(it.point.lon,it.point.lat)) }))
        if(route!=null && fit)button.post {
            if(current!==route || screen.isDestroyed || !fit || m.style==null)return@post
            fit=false
            val bounds=LatLngBounds.Builder()
            for(stop in route.stops)bounds.include(LatLng(stop.point.lat,stop.point.lon))
            for(candidate in others+route)for(p in candidate.path)bounds.include(LatLng(p.lat,p.lon))
            val margin=(24*screen.resources.displayMetrics.density).toInt()
            val viewport=bounds.build()
            if(viewport.latitudeSpan>0 || viewport.longitudeSpan>0)
                m.moveCamera(CameraUpdateFactory.newLatLngBounds(viewport,margin,margin*3,margin,margin))
        }
    }
    private fun toast(text:String)=Toast.makeText(screen,text,Toast.LENGTH_LONG).show()
    private fun start(r:NativeRoute) {
        if(r.guidance==null)return
        if(!NavigationLocationService.nativeMonitoringActive || NativeGnss.currentFix()==null) {
            followTruck()
            return toast("Com sinal GPS, toque novamente em Iniciar viagem.")
        }
        val host=java.net.URL(screen.getString(R.string.truck_route_url)).host
        AlertDialog.Builder(screen).setTitle("Iniciar teste de navegação?")
            .setMessage("Em desvios, o recálculo automático envia posição, direção, paradas pendentes e parâmetros do caminhão a $host, inclusive em segundo plano. Para interromper, toque na orientação e escolha Encerrar.\n\nO destino é aproximado. Os mapas e as restrições têm cobertura parcial. Teste controlado. Não use para dirigir.")
            .setNegativeButton("Cancelar",null).setPositiveButton("Iniciar"){_,_->
                checkOwner()
                if(current===r)TruckNavigation.start(screen,r)?.let { toast(it) }?:sync()
            }.show()
    }
    fun options() {
        val r=current?:return
        val actions=linkedMapOf<String,()->Unit>()
        if(TruckNavigation.active) {
            actions["Encerrar navegação"]={ TruckNavigation.stop();sync() }
            actions["Ver orientação completa"]={
                AlertDialog.Builder(screen).setMessage(TruckNavigation.message).setPositiveButton("Voltar",null).show()
            }
        } else if(r.guidance!=null)actions["Iniciar viagem • teste"]={ start(r) }
        r.guidance?.let { plan ->
            actions["Manobras por trecho"]={
                val items=plan.legs.flatMapIndexed { i,leg ->
                    listOf("Até ${r.stops[i+1].label}")+leg.turns.map { it.instruction }
                }
                AlertDialog.Builder(screen).setTitle(r.title).setItems(items.toTypedArray(),null)
                    .setPositiveButton("Voltar",null).show()
            }
        }
        actions["Resumo, pedágios e restrições"]={
            val (records,profile,status)=review()
            val dialog=AlertDialog.Builder(screen).setTitle(r.title).setMessage("Conferindo o traçado…")
                .setPositiveButton("Fechar",null).show()
            worker.execute {
                val sp=if(r.seconds==null)"Horários municipais não avaliados nesta simulação." else runCatching {
                    val raw=screen.assets.open("restricoes-caminhoes-sp.json").bufferedReader().use { it.readText() }
                    val warnings=NativeSaoPaulo(org.json.JSONObject(raw)).warnings(r,System.currentTimeMillis())
                    if(warnings.isEmpty())"" else "Possível restrição no horário estimado em SP • "+warnings.joinToString(", ")
                }.getOrDefault("Análise municipal de São Paulo indisponível.")
                val summary=RoadCatalog.summary(r,records,profile,status)
                val avg=NativeTruckProfile.local(screen,"native_trip_eta").getString("average",null)?.toIntOrNull()
                val eta=if(avg!=null && avg in 1..120) {
                    val arrival=java.util.Date(System.currentTimeMillis()+(r.meters*3600/avg).toLong())
                    "Chegada estimada a $avg km/h sem paradas • "+java.text.SimpleDateFormat("dd/MM HH:mm",java.util.Locale.getDefault()).format(arrival)
                }else ""
                val conflict=r.guidance?.let { TruckSafety.conflict(r,records,System.currentTimeMillis()) }
                val text=listOf(r.source,r.summary(),
                    if(r.guidance?.timed==true)"Há restrições de horário. Confira o horário de passagem." else "",
                    conflict.orEmpty(),eta,r.stops.joinToString(" → ") { it.label },
                    "Prévia experimental. Confira a sinalização e as condições reais. © OpenStreetMap.",sp,summary)
                    .filter { it.isNotEmpty() }.joinToString("\n\n")
                screen.runOnUiThread { if(dialog.isShowing && !screen.isDestroyed)dialog.setMessage(text) }
            }
        }
        if(!TruckNavigation.active)state?.routes?.forEachIndexed { i,route ->
            actions[choice(i,route)]={ state?.let { show(it.routes,i) } }
        }
        actions["Salvar traçado offline"]={ save(r) }
        if(r.seconds!=null)actions["Adicionar ao histórico da conta"]={ TripHistory.store(screen,r) }
        if(!TruckNavigation.active)actions["Fechar prévia"]={ clear() }
        AlertDialog.Builder(screen).setTitle(r.title).setItems(actions.keys.toTypedArray()){_,i->
            actions.values.elementAt(i).invoke()
        }.setNegativeButton("Voltar",null).show()
    }
    private fun save(r:NativeRoute) {
        val file=TripHistory.file(screen)
        AlertDialog.Builder(screen).setTitle("Guardar neste aparelho?")
            .setMessage("Substitui o traçado salvo, incluindo as coordenadas. O mapa de fundo ainda pode precisar de internet.")
            .setNegativeButton("Cancelar",null).setPositiveButton("Salvar"){_,_->
                worker.execute {
                    val ok=runCatching {
                        val data=r.encode().toByteArray()
                        require(data.size<=10_000_000)
                        val store=AtomicFile(file)
                        val out=store.startWrite()
                        try { out.write(data);store.finishWrite(out) }
                        catch(e:Exception){store.failWrite(out);throw e}
                    }.isSuccess
                    screen.runOnUiThread { if(!screen.isDestroyed)toast(if(ok)"Traçado salvo." else "Falha ao salvar traçado.") }
                }
            }.show()
    }
    fun load() {
        val file=TripHistory.file(screen)
        if(!file.exists())return toast("Nenhum traçado salvo para este perfil.")
        AlertDialog.Builder(screen).setTitle("Traçado offline")
            .setMessage("A prévia pode estar desatualizada. Não use como orientação de direção.")
            .setNeutralButton("Apagar"){_,_->AtomicFile(file).delete()}
            .setPositiveButton("Abrir"){_,_->
                worker.execute {
                    val route=runCatching { NativeRoute.decode(AtomicFile(file).readFully().decodeToString()) }.getOrNull()
                    screen.runOnUiThread {
                        if(!screen.isDestroyed && file==TripHistory.file(screen)) {
                            when {
                                route==null -> toast("Arquivo de rota inválido.")
                                route.source.startsWith("OSRM",true) -> toast("Traçado antigo de automóvel. Recalcule para caminhão.")
                                !TruckNavigation.active -> show(listOf(route))
                            }
                        }
                    }
                }
            }.setNegativeButton("Cancelar",null).show()
    }
}
