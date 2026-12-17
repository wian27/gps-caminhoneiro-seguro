package com.gpscaminhoneiroseguro

import android.content.Context
import android.location.Location
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import org.json.JSONObject
import java.util.concurrent.Executors

/** Main-thread session. No route, consent or ongoing trip is restored from disk. */
internal object TruckNavigation {
    private data class Catalog(val records:List<RoadRecord>,val time:Long)
    private var latest:Catalog?=null
    private val worker=Executors.newSingleThreadExecutor()
    private val main=Handler(Looper.getMainLooper())
    private class Session(val owner:String?,var nav:TruckNavigator) {
        var busy=false
        var retryAt=0L
        var done=false
        var guidanceMuted=false
        var panel:TruckPanelData?=null
        var fixTime=0L
        var text="Aguardando movimento"
            set(value) {
                field=value
                panel=null
            }
        var awaitingCatalog=false
        @Volatile var generation=0
    }
    private var session:Session?=null
    val active get()=session!=null
    val muted get()=session?.guidanceMuted==true
    fun toggleMute(){session?.let { it.guidanceMuted=!it.guidanceMuted }}
    fun panel(now:Long)=session?.let { s->s.panel?.takeIf { now-s.fixTime in 0..5000 } }
    val route get()=session?.nav?.route
    val message get()=session?.let {
        if(it.panel!=null && panel(SystemClock.elapsedRealtime())==null)"Aguardando GPS recente" else it.text
    }
    fun stop(){
        session?.let { it.generation++ }
        session=null
    }
    fun checkOwner(context:Context) {
        session?.let {
            if(it.owner!=NativeTruckProfile.uid(context) ||
                it.nav.route.guidance?.profile!=NativeTruckProfile.load(context))stop()
        }
    }
    fun freshCatalog(now:Long)=latest?.let { now-it.time in 0..599999 }==true
    fun catalog(app:Context,records:List<RoadRecord>?,now:Long) {
        if(now<(latest?.time?:0L))return
        latest=records?.let { Catalog(it,now) }
        val s=session?:return
        if(!s.done)validate(app,s)
    }
    fun start(context:Context,r:NativeRoute):String? {
        val plan=r.guidance?:return "Calcule novamente a rota do caminhão."
        val now=System.currentTimeMillis()
        if(active)return "Encerre primeiro a navegação atual."
        if(plan.profile!=NativeTruckProfile.load(context) || now-plan.created !in 0..600000)
            return "Perfil alterado ou previsão vencida. Calcule novamente."
        if(com.google.firebase.FirebaseApp.getApps(context).isEmpty())
            return "Este piloto precisa do Firebase configurado para consultar as restrições. Apenas prévia disponível."
        if(!freshCatalog(now))return "Para iniciar, atualize os catálogos de restrições pela internet no menu do mapa."
        val fix=NativeGnss.currentFix()
        if(!NavigationLocationService.nativeMonitoringActive || fix==null || fix.accuracy !in 0.1f..20f)
            return "Aguarde o GPS com precisão de até 20 m."
        if(RoadPoint(fix.latitude,fix.longitude).metersTo(r.path.first())>60)
            return "Início distante. Recalcule usando Minha localização."
        val s=Session(NativeTruckProfile.uid(context),TruckNavigator(r))
        session=s
        validate(context.applicationContext,s)
        return null
    }

    private fun validate(app:Context,s:Session,deviation:TruckFix?=null) {
        val id=++s.generation
        val data=latest
        if(data==null || !freshCatalog(System.currentTimeMillis())) {
            s.text="Orientação suspensa • atualize os catálogos no menu"
            s.busy=false
            s.awaitingCatalog=true
            return
        }
        s.awaitingCatalog=false
        s.busy=true
        s.text=if(deviation==null)"Conferindo restrições…" else "Desvio • recalculando para caminhão…"
        val current=s.nav.route
        val truck=requireNotNull(current.guidance).profile
        val stops=deviation?.let { s.nav.remaining(it.point) }
        val endpoint=app.getString(R.string.truck_route_url)
        worker.execute {
            if(s.generation!=id)return@execute
            var reason="Nenhuma rota de caminhão confirmada."
            val selected=runCatching {
                val options=if(stops==null)listOf(current)
                    else TruckRouting.request(endpoint,stops,truck,deviation.heading)
                val sp=app.assets.open("restricoes-caminhoes-sp.json").bufferedReader().use {
                    NativeSaoPaulo(JSONObject(it.readText()))
                }
                options.firstOrNull { candidate ->
                    val now=System.currentTimeMillis()
                    val conflict=TruckSafety.conflict(candidate,data.records,now)
                        ?:sp.warnings(candidate,now).firstOrNull()?.let { "Restrição municipal de SP • $it" }
                    if(conflict!=null)reason=conflict
                    conflict==null
                }
            }.onFailure { reason="Falha na consulta de rota ou restrições." }.getOrNull()
            main.post {
                if(session!==s || id!=s.generation)return@post
                checkOwner(app)
                if(session!==s || !NavigationLocationService.nativeMonitoringActive)return@post stop()
                s.busy=false
                val elapsed=deviation?.let { SystemClock.elapsedRealtime()-it.time }
                if(!freshCatalog(System.currentTimeMillis())) {
                    s.awaitingCatalog=true
                    s.text="Orientação suspensa • atualize os catálogos no menu"
                } else if(elapsed!=null && elapsed !in 0..15000) {
                    s.text="Recálculo atrasado • aguardando nova posição"
                    s.retryAt=SystemClock.elapsedRealtime()+10000
                } else if(selected==null) {
                    s.text="Orientação suspensa • $reason"
                    s.done=deviation==null
                    s.retryAt=SystemClock.elapsedRealtime()+30000
                } else {
                    if(selected!==current)s.nav=TruckNavigator(selected,deviation?.time)
                    s.text="Aguardando posição na rota"
                    s.retryAt=0L
                }
            }
        }
    }

    fun fix(context:Context,location:Location):String? {
        checkOwner(context)
        val s=session?:return null
        if(s.busy || s.done || s.awaitingCatalog)return null
        if(!freshCatalog(System.currentTimeMillis())) {
            s.awaitingCatalog=true
            s.text="Orientação suspensa • aguardando atualização dos catálogos"
            return null
        }
        if(location.latitude !in -85.0..85.0 || location.longitude !in -180.0..180.0) {
            s.text="Posição GPS inválida"
            return null
        }
        val now=SystemClock.elapsedRealtime()
        val f=TruckFix(RoadPoint(location.latitude,location.longitude),
            if(location.hasBearing())location.bearing.toDouble() else null,
            if(location.hasSpeed())location.speed.toDouble() else 0.0,
            location.accuracy.toDouble(),location.elapsedRealtimeNanos/1000000)
        val update=s.nav.update(f,now)
        if(update.reroute && now<s.retryAt)return null
        s.text=update.text
        s.panel=update.panel
        s.fixTime=f.time
        s.done=update.arrived
        if(update.reroute)validate(context.applicationContext,s,f)
        return update.voice?.takeUnless { s.guidanceMuted }
    }
}
