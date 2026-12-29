package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Color
import android.graphics.PointF
import android.graphics.RectF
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
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory.*
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.*
import java.util.concurrent.Executors

internal class NativeRouteMap(private val screen:Activity,private val button:Button,
    private val map:()->MapLibreMap?,private val releaseFollow:()->Unit,private val followTruck:()->Unit,
    private val refreshForTrip:((String?)->Unit)->Unit,
    private val review:()->Triple<List<RoadRecord>,NativeTruckProfile?,String>) {
    data class State(val routes:List<NativeRoute>,val selected:Int,val uid:String?)
    private val choices=RouteChoices(screen)
    private val palette=screen.gpsColors
    private val language get()=current?.guidance?.language?:RouteLanguage.from(screen.resources.configuration.locales[0])
    private val worker=Executors.newSingleThreadExecutor()
    var state:State?=null
        private set
    private var brief:TripBrief?=null
    @Volatile private var briefTicket=0
    private var previewLabel=""
    private var startDialog:AlertDialog?=null
    private var consent=""
    private var roadConflict:String?=null
    private fun startMessage(route:NativeRoute,intro:String)=
        listOfNotNull(roadConflict,route.caution,intro,consent).joinToString("\n\n")
    private var fit=false
    val current get()=state?.run { routes[selected] }
    private val begin=Button(screen).apply {
        text=language.text("Iniciar viagem","Start trip","Iniciar viaje")
        isAllCaps=false
        setTextColor(Color.WHITE)
        backgroundTintList=android.content.res.ColorStateList.valueOf(Color.rgb(16,78,57))
        setOnClickListener {
            checkOwner()
            if(!TruckNavigation.active)current?.let { start(it) }
        }
    }
    private val curves=Button(screen).apply {
        isAllCaps=false
        text="Curvas"
        contentDescription="Localizar curvas em laranja"
        setTextColor(Color.WHITE)
        backgroundTintList=android.content.res.ColorStateList.valueOf(Color.rgb(163,61,0))
        setOnClickListener {
            val route=current?:return@setOnClickListener
            if(TruckNavigation.active || route.bends.isEmpty())return@setOnClickListener
            fun zoom(index:Int) {
                if(route!==current || TruckNavigation.active)return
                fit=false
                releaseFollow()
                val bend=route.bends[index]
                val point=route.path[bend.vertex]
                map()?.easeCamera(CameraUpdateFactory.newLatLngZoom(LatLng(point.lat,point.lon),17.0),450)
                toast(bend.description(route.guidance?.distances?.last()?:route.meters))
            }
            if(route.bends.size==1)zoom(0) else {
                val labels=route.bends.map { it.description(route.guidance?.distances?.last()?:route.meters) }
                AlertDialog.Builder(screen).setTitle("Curvas em laranja • toque para aproximar")
                    .setItems(labels.toTypedArray()){_,i->zoom(i)}.setNegativeButton("Voltar",null).showDetail()
            }
        }
    }
    val previewActions=LinearLayout(screen).apply {
        visibility=View.GONE
        addView(begin,LinearLayout.LayoutParams(0,-2,1.4f))
        addView(curves,LinearLayout.LayoutParams(0,-2,1f))
        addView(Button(screen).apply {
            text=language.text("Cancelar","Cancel","Cancelar")
            tone(ActionTone.CANCEL)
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
    private var detail:AlertDialog?=null
    private fun AlertDialog.Builder.showDetail():AlertDialog {
        detail?.dismiss()
        return show().also { dialog ->
            detail=dialog
            dialog.setOnDismissListener { if(detail===dialog)detail=null;if(startDialog===dialog)startDialog=null }
        }
    }
    fun close(){briefTicket++;dismissOptions();worker.shutdownNow()}
    fun dismissOptions(){
        choices.close()
        detail?.dismiss()
        detail=null
    }
    var onMinimize:()->Unit={}
    var onTrackingChanged:(Boolean)->Unit={}
    private var tracking=false
    private var painted:RouteCursor?=null
    private var tailStart=-1
    fun paintProgress(route:NativeRoute,cursor:RouteCursor?) {
        if(route===current && route===TruckNavigation.route && painted!=cursor)
            map()?.style?.let { drawRemaining(it,route,cursor) }
    }
    fun sync(animating:Boolean=false) {
        TruckNavigation.checkOwner(screen)
        val r=TruckNavigation.route
        if(r==null) {
            if(tracking){clear();onTrackingChanged(false)}
            tracking=false
            return
        }
        if(!tracking || current!==r) {
            val changed=current!==r
            state=State(listOf(r),0,NativeTruckProfile.uid(screen))
            if(changed) { brief=null;catalogChanged() }
            fit=false
            button.visibility=View.GONE
            previewActions.visibility=View.GONE
            draw()
            if(!tracking){onTrackingChanged(true);followTruck()}
            tracking=true
        } else if(!animating && painted!=TruckNavigation.cursor) {
            map()?.style?.let { drawRemaining(it,r,TruckNavigation.cursor) }
        }
    }
    fun checkOwner() {
        if(state!=null && state?.uid!=NativeTruckProfile.uid(screen))clear()
    }
    private fun clear(){
        briefTicket++
        brief=null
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
        val active=TruckNavigation.active
        // Both the blue stroke and white outline must end at the same projection.
        val parts=listOf("trip-line","trip-front")
        for(id in parts) {
            style.addSource(GeoJsonSource(id,FeatureCollection.fromFeatures(emptyList<Feature>())))
            style.addLayer(LineLayer("$id-outline",id).withProperties(
                lineWidth(if(active)12f else 8f),lineJoin("round"),lineCap("round"),lineColor(Color.WHITE)))
        }
        for(id in parts)style.addLayer(LineLayer("$id-route",id).withProperties(
            lineWidth(if(active)9f else 5f),lineJoin("round"),lineCap("round"),
            lineColor(if(active)Color.rgb(14,128,255) else Color.rgb(16,88,196))))
        style.addSource(GeoJsonSource("trip-points",FeatureCollection.fromFeatures(emptyList<Feature>())))
        style.addLayer(CircleLayer("trip-stops","trip-points").withProperties(circleRadius(7f),circleStrokeWidth(3f),
            circleStrokeColor(Color.WHITE),circleColor(Color.rgb(180,69,0))))
    }

    fun installMarkers(style:Style) {
        for(id in listOf("trip-bends","trip-corners"))
            style.addSource(GeoJsonSource(id,FeatureCollection.fromFeatures(emptyList<Feature>())))
        style.addLayer(LineLayer("bend-stroke","trip-bends").withProperties(
            lineCap("round"),lineJoin("round"),lineWidth(8f),lineColor(Color.rgb(245,96,0))))
        style.addLayer(CircleLayer("bend-center","trip-corners").withProperties(
            circleRadius(6f),circleColor(Color.rgb(202,67,0)),circleStrokeColor(Color.WHITE),circleStrokeWidth(2f)))
        val size=(48*screen.resources.displayMetrics.density).toInt()
        for(id in listOf("trip-origin","trip-destination")) {
            val arrival=id=="trip-destination"
            style.addImage(id,if(arrival)TruckIcons.arrival(size) else TruckIcons.position(size,true))
            style.addSource(GeoJsonSource(id,FeatureCollection.fromFeatures(emptyList<Feature>())))
            style.addLayer(SymbolLayer(id,id).withProperties(
                iconImage(id),iconAllowOverlap(true),iconIgnorePlacement(true),
                iconAnchor(if(arrival)Property.ICON_ANCHOR_BOTTOM else Property.ICON_ANCHOR_CENTER),
                iconRotationAlignment(if(arrival)Property.ICON_ROTATION_ALIGNMENT_VIEWPORT else Property.ICON_ROTATION_ALIGNMENT_MAP),
                iconPitchAlignment(Property.ICON_PITCH_ALIGNMENT_VIEWPORT)))
        }
        draw()
    }
    private fun showChoices(actions:Map<String,()->Unit> = emptyMap(),saveLabel:String?=null) {
        val snapshot=state?:return
        choices.open(snapshot.routes,snapshot.selected,language,actions,saveLabel,onMap={
            if(state===snapshot && !TruckNavigation.active)fitAll()
        }) { index ->
            checkOwner()
            if(state===snapshot && !TruckNavigation.active && index!=snapshot.selected)show(snapshot.routes,index,refit=false)
        }
    }

    private fun fitAll() {
        if(state==null || TruckNavigation.active)return
        releaseFollow()
        fit=true
        draw()
    }

    /** Direct route selection in preview only. Shared segments keep the current
     * route: the driver must touch a distinct alternate segment or its card. */
    fun selectAt(point:PointF):Boolean {
        checkOwner()
        val snapshot=state?:return false
        if(TruckNavigation.active || snapshot.routes.size<2)return false
        val m=map()?:return false
        if(m.style?.getLayer("trip-alternatives")==null)return false
        val activeLayers=arrayOf("trip-line-route","trip-front-route")
        fun indices(features:List<Feature>)=features.mapNotNull { it.getNumberProperty("route_index")?.toInt() }
        val exact=m.queryRenderedFeatures(point,"trip-alternatives")
        val exactActive=m.queryRenderedFeatures(point,*activeLayers).isNotEmpty()
        val index=if(exactActive || exact.isNotEmpty())
            RoutePreviewTap.pick(snapshot.selected,snapshot.routes.size,exactActive,indices(exact))
        else {
            val pad=12*screen.resources.displayMetrics.density
            val area=RectF(point.x-pad,point.y-pad,point.x+pad,point.y+pad)
            RoutePreviewTap.pick(snapshot.selected,snapshot.routes.size,
                m.queryRenderedFeatures(area,*activeLayers).isNotEmpty(),indices(m.queryRenderedFeatures(area,"trip-alternatives")))
        }?:return false
        show(snapshot.routes,index,refit=false)
        return true
    }

    fun preview(routes:List<NativeRoute>) {
        show(routes,CurveFilter.preferredIndex(routes))
        if(routes.size>1)showChoices()
    }

    fun show(routes:List<NativeRoute>,selected:Int=0,refit:Boolean=true) {
        releaseFollow()
        state=State(routes,selected,NativeTruckProfile.uid(screen))
        fit=refit
        button.visibility=View.VISIBLE
        curves.visibility=if(routes[selected].bends.isEmpty())View.GONE else View.VISIBLE
        previewActions.visibility=View.VISIBLE
        begin.text=language.text("Iniciar viagem","Start trip","Iniciar viaje")
        val name=language.text("Rota","Route","Ruta")
        val label=when {
            routes[selected].guidance==null -> language.text("Referência visual","Preview only","Solo referencia")
            routes.size>1 -> "$name ${selected+1}"
            else -> language.text("Prévia","Preview","Vista previa")
        }
        val more=if(routes.size>1)language.text("Ver opções • Toque nas rotas do mapa",
            "View options • Tap routes on map","Ver opciones • Toca las rutas del mapa")
            else language.text("Ver opções","View options","Ver opciones")
        brief=null
        roadConflict=null
        previewLabel="$label • ${routes[selected].summary()}\n$more"
        button.text=previewLabel+if(routes[selected].caution==null)"" else " • Atenção"
        catalogChanged()
        draw()
    }
    // One background calculation for the selected geometry. Discard superseded results.
    fun catalogChanged() {
        val route=current?:return
        val ticket=++briefTicket
        val (rows,profile,_)=review()
        if(worker.isShutdown)return
        worker.execute {
            if(ticket!=briefTicket)return@execute
            val conflict=runCatching {
                val now=System.currentTimeMillis()
                TruckSafety.review(route,rows,now).conflict ?: screen.assets.open("restricoes-caminhoes-sp.json").bufferedReader().use {
                    NativeSaoPaulo(org.json.JSONObject(it.readText())).warnings(route,now).firstOrNull()
                }
            }.getOrNull()
            val result=runCatching { TripBrief.build(route,rows,route.guidance?.profile?:profile) }.getOrNull()
            screen.runOnUiThread {
                if(ticket!=briefTicket || current!==route || screen.isDestroyed || screen.isFinishing)return@runOnUiThread
                roadConflict=conflict
                brief=result
                if(TruckNavigation.active)result?.let { TruckNavigation.setBrief(route,it) }
                else {
                    val flag=if(conflict!=null || route.caution!=null)" • Atenção" else ""
                    button.text=previewLabel+flag+"\n"+(result?.tollText?:"Dados insuficientes para calcular pedágios")
                    startDialog?.takeIf { it.isShowing }?.setMessage(startMessage(route,result?.message()?:"Dados parciais"))
                }
            }
        }
    }

    private fun RoadPoint.geo()=Point.fromLngLat(lon,lat)
    private fun GeoJsonSource.replaceLine(points:List<RoadPoint>) {
        val lines=if(points.size<2)emptyList() else listOf(
            Feature.fromGeometry(LineString.fromLngLats(points.map { it.geo() })))
        setGeoJson(FeatureCollection.fromFeatures(lines))
    }

    private fun drawRemaining(style:Style,route:NativeRoute?,cursor:RouteCursor?) {
        val front=style.getSourceAs<GeoJsonSource>("trip-front")?:return
        val tail=style.getSourceAs<GeoJsonSource>("trip-line")?:return
        val path=route?.path.orEmpty()
        val boundary=cursor?.boundary(path)?:0
        // Keep the long, unchanged remainder in MapLibre. Only reserialize the
        // short section under the truck for the usual one-second GPS refresh.
        if(boundary!=tailStart) {
            tail.replaceLine(path.subList(boundary,path.size))
            tailStart=boundary
        }
        front.replaceLine(cursor?.pathUntil(path,boundary).orEmpty())
        painted=cursor
    }

    private fun draw() {
        val m=map()?:return
        val s=m.style?:return
        if(s.getSource("trip-line")==null)return
        val route=current
        val bends=if(route==null || TruckNavigation.active)emptyList() else route.bends
        s.getSourceAs<GeoJsonSource>("trip-bends")?.setGeoJson(FeatureCollection.fromFeatures(bends.map {
            Feature.fromGeometry(LineString.fromLngLats(it.segment(requireNotNull(route).path).map { p->p.geo() }))
        }))
        s.getSourceAs<GeoJsonSource>("trip-corners")?.setGeoJson(FeatureCollection.fromFeatures(bends.map {
            Feature.fromGeometry(requireNotNull(route).path[it.vertex].geo())
        }))
        val snapshot=state
        val others=snapshot?.routes.orEmpty().filter { it!==route }
        val alternatives=snapshot?.routes.orEmpty().mapIndexedNotNull { index,other ->
            if(index==snapshot?.selected)null else Feature.fromGeometry(
                LineString.fromLngLats(other.path.map { Point.fromLngLat(it.lon,it.lat) }))
                .apply { addNumberProperty("route_index",index) }
        }
        s.getSourceAs<GeoJsonSource>("trip-others")?.setGeoJson(FeatureCollection.fromFeatures(alternatives))
        tailStart=-1
        drawRemaining(s,route,TruckNavigation.cursor?.takeIf { route!=null && route===TruckNavigation.route })
        s.getSourceAs<GeoJsonSource>("trip-points")?.setGeoJson(FeatureCollection.fromFeatures(
            route?.stops.orEmpty().drop(1).dropLast(1).map { Feature.fromGeometry(Point.fromLngLat(it.point.lon,it.point.lat)) }))
        fun marker(id:String,point:Point?) {
            val features=listOfNotNull(point?.let { Feature.fromGeometry(it) })
            s.getSourceAs<GeoJsonSource>(id)?.setGeoJson(FeatureCollection.fromFeatures(features))
        }
        marker("trip-destination",route?.path?.last()?.geo())
        marker("trip-origin",route?.path?.first()?.geo()?.takeUnless { TruckNavigation.active })
        s.getLayer("trip-origin")?.setProperties(iconRotate(route?.courseFrom(0)?:0f))
        if(route!=null && fit)button.post {
            if(current!==route || screen.isDestroyed || !fit || m.style==null)return@post
            fit=false
            val bounds=LatLngBounds.Builder()
            for(stop in route.stops)bounds.include(LatLng(stop.point.lat,stop.point.lon))
            for(candidate in others+route)for(p in candidate.path)bounds.include(LatLng(p.lat,p.lon))
            val margin=(24*screen.resources.displayMetrics.density).toInt()
            val viewport=bounds.build()
            if(viewport.latitudeSpan>0 || viewport.longitudeSpan>0)
                m.moveCamera(CameraUpdateFactory.newLatLngBounds(viewport,margin*2,margin*5,margin*2,margin*2))
        }
    }
    private fun toast(text:String)=Toast.makeText(screen,text,Toast.LENGTH_LONG).show()
    private fun start(r:NativeRoute) {
        if(TruckNavigation.active)return
        fun openTrip() {
            checkOwner()
            if(current!==r || TruckNavigation.active)return
            TruckNavigation.start(screen,r,refreshForTrip)
            brief?.let { TruckNavigation.setBrief(r,it) }
            sync()
        }
        if(r.guidance==null)return openTrip()
        if(r.guidance.profile!=review().second) {
            toast("O perfil do veículo mudou. Calcule de novo para conferir as curvas.")
            clear()
            return
        }
        val host=android.net.Uri.parse(screen.getString(R.string.truck_route_url)).host?:"servidor de rotas"
        consent=language.text("Em desvios, o recálculo automático envia posição, direção, paradas pendentes e parâmetros do caminhão a $host, inclusive em segundo plano. Para interromper, toque na orientação e escolha Encerrar.\n\nO destino é aproximado. Os mapas e as restrições têm cobertura parcial. Teste controlado. Não use para dirigir.",
                "When you leave the route, automatic rerouting sends location, direction, pending stops and truck parameters to $host, including in the background. Tap the directions and choose End navigation to stop.\n\nDestination is approximate. Map and restriction coverage is partial. For testing only. Do not use while driving.",
                "Al desviarse, el recálculo automático envía ubicación, rumbo, paradas pendientes y datos del camión a $host, incluso en segundo plano. Toque las indicaciones y elija Finalizar navegación para detenerlo.\n\nEl destino es aproximado. Los mapas y las restricciones tienen cobertura parcial. Solo para pruebas. No utilizar al conducir.")
        val intro=brief?.message()?:language.text("Conferindo bases e pedágios…","Checking bases and tolls…","Consultando bases y peajes…")
        startDialog=ActionDialog(screen,ActionTone.SAVE).setTitle(language.text("Iniciar teste de navegação?","Start navigation test?","¿Iniciar prueba de navegación?"))
            .setMessage(startMessage(r,intro))
            .setNegativeButton(language.text("Cancelar","Cancel","Cancelar"),null).setPositiveButton(language.text("Iniciar","Start","Iniciar")){_,_->
                openTrip()
            }.showDetail()
    }

    fun options() {
        val r=current?:return
        val actions=linkedMapOf<String,()->Unit>()
        if(TruckNavigation.active) {
            actions[language.text("Abrir janela flutuante","Open floating window","Abrir ventana flotante")]=onMinimize
            actions[language.text("Encerrar navegação","End navigation","Finalizar navegación")]={ TruckNavigation.stop();sync() }
            actions[language.text("Ver orientação completa","View full instructions","Ver indicaciones completas")]={
                AlertDialog.Builder(screen).setMessage(TruckNavigation.details).setPositiveButton(language.text("Voltar","Back","Volver"),null).showDetail()
            }
        } else actions[language.text("Iniciar viagem • teste","Start trip • test","Iniciar viaje • prueba")]={ start(r) }
        r.guidance?.let { plan ->
            actions[language.text("Manobras por trecho","Turn-by-turn directions","Indicaciones por tramo")]={
                val items=plan.legs.flatMapIndexed { i,leg ->
                    listOf(language.text("Até ","To ","Hasta ")+r.stops[i+1].label)+leg.turns.map { it.instruction }
                }
                AlertDialog.Builder(screen).setTitle(r.title).setItems(items.toTypedArray(),null)
                    .setPositiveButton(language.text("Voltar","Back","Volver"),null).showDetail()
            }
        }
        actions[language.text("Resumo, pedágios e restrições","Summary, tolls and restrictions","Resumen, peajes y restricciones")]={
            val (records,profile,status)=review()
            val dialog=AlertDialog.Builder(screen).setTitle(r.title).setMessage("Conferindo o traçado…")
                .setPositiveButton("Fechar",null).showDetail()
            worker.execute {
                val sp=if(r.seconds==null)"Horários municipais não avaliados nesta simulação." else runCatching {
                    val raw=screen.assets.open("restricoes-caminhoes-sp.json").bufferedReader().use { it.readText() }
                    val warnings=NativeSaoPaulo(org.json.JSONObject(raw)).warnings(r,System.currentTimeMillis())
                    if(warnings.isEmpty())"" else "Possível restrição no horário estimado em SP • "+warnings.joinToString(", ")
                }.getOrDefault("Análise municipal de São Paulo indisponível.")
                val summary=RoadCatalog.sections(r,records,r.guidance?.profile?:profile,status)
                val avg=NativeTruckProfile.local(screen,"native_trip_eta").getString("average",null)?.toIntOrNull()
                val eta=if(avg!=null && avg in 1..120) {
                    val arrival=java.util.Date(System.currentTimeMillis()+(r.meters*3600/avg).toLong())
                    "Chegada estimada a $avg km/h sem paradas • "+java.text.SimpleDateFormat("dd/MM HH:mm",java.util.Locale.getDefault()).format(arrival)
                }else ""
                val review=r.guidance?.let { TruckSafety.review(r,records,System.currentTimeMillis()) }
                val text=android.text.SpannableStringBuilder()
                fun appendPart(part:String,color:Int?=null) {
                    if(part.isBlank())return
                    if(text.isNotEmpty())text.append("\n\n")
                    val from=text.length
                    text.append(part)
                    if(color!=null) {
                        text.setSpan(android.text.style.ForegroundColorSpan(color),from,text.length,android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                        text.setSpan(android.text.style.StyleSpan(android.graphics.Typeface.BOLD),from,text.length,android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                    }
                }
                appendPart(r.source)
                appendPart(r.summary(),palette.blue)
                appendPart(r.caution.orEmpty(),palette.warning)
                appendPart(eta,palette.accent)
                if(r.guidance?.timed==true)appendPart("Há restrições de horário. Confira o horário de passagem.",palette.warning)
                if(review?.unpaved==true)appendPart("Possível trecho sem pavimento próximo da rota. Confira a via.",palette.warning)
                appendPart(review?.conflict.orEmpty(),palette.danger)
                appendPart(r.stops.joinToString(" → ") { it.label })
                appendPart("Prévia experimental. Confira a sinalização e as condições reais. © OpenStreetMap.")
                appendPart(sp,palette.danger)
                for(section in summary) {
                    appendPart(section.text,when(section.kind) {
                        RoadCatalog.Kind.STATUS -> palette.warning
                        RoadCatalog.Kind.TOLLS -> palette.pick(0xff63409a.toInt(),0xffc9a8ff.toInt())
                        RoadCatalog.Kind.RISKS -> palette.warning
                        RoadCatalog.Kind.WARNING -> palette.danger
                        RoadCatalog.Kind.INFO -> null
                    })
                }
                screen.runOnUiThread { if(dialog.isShowing && !screen.isDestroyed)dialog.setMessage(text) }
            }
        }
        val saveLabel=language.text("Salvar trajeto no aparelho","Save route on device","Guardar ruta en el dispositivo")
        actions[saveLabel]={ save(r) }
        if(r.seconds!=null)actions[language.text("Adicionar ao histórico da conta","Add to trip history","Añadir al historial de viajes")]={ TripHistory.store(screen,r) }
        if(!TruckNavigation.active && (state?.routes?.size?:0)>1)
            actions[language.text("Enquadrar todas as rotas no mapa","Fit all routes on map","Ver todas las rutas en el mapa")]={ fitAll() }
        if(!TruckNavigation.active)actions[language.text("Fechar prévia","Close preview","Cerrar vista previa")]={ clear() }
        showChoices(actions,saveLabel)
    }
    private fun save(r:NativeRoute) {
        val file=TripHistory.file(screen)
        ActionDialog(screen,ActionTone.SAVE).setTitle("Guardar neste aparelho?")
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
            }.showDetail()
    }
    fun load() {
        val file=TripHistory.file(screen)
        if(!file.exists())return toast("Nenhum traçado salvo para este perfil.")
        ActionDialog(screen,neutral=ActionTone.CANCEL).setTitle(language.text("Traçado salvo","Saved route","Ruta guardada"))
            .setMessage("A prévia pode estar desatualizada. Não use como orientação de direção.")
            .setNeutralButton("Apagar"){_,_->AtomicFile(file).delete()}
            .setPositiveButton("Abrir"){_,_->
                worker.execute {
                    val route=runCatching { NativeRoute.decode(AtomicFile(file).readFully().decodeToString()) }.getOrNull()
                    val truck=NativeTruckProfile.load(screen)
                    val marked=if(route!=null && truck!=null)CurveFilter.annotated(route,truck) else route
                    screen.runOnUiThread {
                        if(!screen.isDestroyed && file==TripHistory.file(screen)) {
                            when {
                                route==null -> toast("Arquivo de rota inválido.")
                                route.source.startsWith("OSRM",true) -> toast("Traçado antigo de automóvel. Recalcule para caminhão.")
                                !TruckNavigation.active -> show(listOf(marked?:route))
                            }
                        }
                    }
                }
            }.setNegativeButton("Cancelar",null).showDetail()
    }
}
