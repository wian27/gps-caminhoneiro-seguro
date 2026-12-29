package com.gpscaminhoneiroseguro

import android.content.Context
import android.location.Location
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import org.json.JSONObject
import java.util.concurrent.Executors

internal class TruckSpeech(val text:String,val accepted:()->Unit)

/** Main-thread session. No route, consent or ongoing trip is restored from disk. */
internal object TruckNavigation {
    private data class Catalog(val records:List<RoadRecord>,val time:Long,val complete:Boolean)
    private var latest:Catalog?=null
    private val worker=Executors.newSingleThreadExecutor()
    private val main=Handler(Looper.getMainLooper())
    private class Session(val owner:String?,var initial:NativeRoute,var baseMode:PoliceBaseNotice) {
        val voiceGate=ManeuverVoiceGate()
        val baseGate=PoliceBaseVoiceGate()
        val startedAt=SystemClock.elapsedRealtime()
        var arrivedAt:Long?=null
        var nav:TruckNavigator?=null
        val route get()=nav?.route?:initial
        var catalogIssue:String?=null
        var busy=false
        var retryAt=0L
        var done=false
        var conflict:String?=null
        var announced:String?=null
        var guidanceMuted=false
        var panel:TruckPanelData?=null
        var fixTime=-1L
        var lastUpdate:TruckUpdate?=null
        var pending:TruckSpeech?=null
        var brief:TripBrief?=null
        val lang=initial.guidance?.language?:RouteLanguage.PT
        var text=lang.text("Aguardando movimento","Waiting for movement","Esperando movimiento")
            set(value) {
                field=value
                panel=null
            }
        var unpaved=false
        var localCheckFailed=false
        @Volatile var generation=0
    }
    private var session:Session?=null
    var onGuidanceReady:(()->Unit)?=null
    val course get()=session?.nav?.course
    val cursor get()=session?.nav?.cursor
    // Use the projected position only for a confirmed fix and within its GPS uncertainty.
    fun mapPoint(fix:Location):RoadPoint? {
        val s=session?:return null
        if(fix.elapsedRealtimeNanos/1000000!=s.fixTime || s.panel==null ||
            fix.latitude !in -85.0..85.0 || fix.longitude !in -180.0..180.0)return null
        return cursor?.point?.takeIf { it.metersTo(RoadPoint(fix.latitude,fix.longitude))<=fix.accuracy }
    }
    val active get()=session!=null
    val conflict get()=session?.conflict
    val muted get()=session?.guidanceMuted==true
    fun toggleMute(){session?.let { it.guidanceMuted=!it.guidanceMuted }}
    fun setPoliceBaseNotice(mode:PoliceBaseNotice){session?.baseMode=mode}
    fun panel(now:Long)=session?.let { s->s.panel?.takeIf { now-s.fixTime in 0..5000 } }
    val route get()=session?.route
    fun estimate(now:Long)=session?.let { s ->
        s.nav?.estimate(now)?:TripEstimate(s.route.meters,s.route.seconds,TripEstimate.State.TOTAL)
    }
    fun notification(now:Long,wallTime:Long,gpsUsable:Boolean):TripNotificationData? {
        val s=session?:return null
        val estimate=estimate(now)?:return null
        val elapsed=((s.arrivedAt?:now)-s.startedAt).coerceAtLeast(0L)
        return TripNotificationData.from(estimate,if(gpsUsable)panel(now) else null,
            if(gpsUsable)message.orEmpty() else "Aguardando posição GPS precisa e recente",
            elapsed,wallTime,s.lang)
    }
    val message get()=session?.let {
        if(it.panel!=null && panel(SystemClock.elapsedRealtime())==null)it.lang.text("Aguardando GPS recente","Waiting for GPS","Esperando GPS") else it.text
    }
    val warning get()=session?.let { s ->
        val partial=s.route.guidance!=null && (s.localCheckFailed || !freshCatalog(System.currentTimeMillis()))
        val dirt=s.lang.text("Possível trecho sem pavimento","Possible unpaved road","Posible tramo sin pavimentar")
        val coverage=if(s.unpaved && partial)s.lang.text("Restrições incompletas • possível via de terra","Partial restrictions • possible dirt road","Restricciones incompletas • posible vía de tierra")
        else if(s.unpaved)dirt
        else if(partial)
            s.lang.text("Restrições incompletas • confira a sinalização","Partial restrictions • check signs","Restricciones incompletas • revise las señales")
        else null
        listOfNotNull(s.conflict?.let { "Atenção! $it" },s.route.caution,coverage)
            .joinToString(" • ").ifEmpty { null }
    }
    val details get()=session?.let { s ->
        listOfNotNull(message,warning,s.brief?.message(cursor?.meters?:0.0),s.catalogIssue?.takeIf { warning!=null }).joinToString("\n\n")
    }
    fun stop(){
        session?.let { it.generation++ }
        session=null
    }
    fun checkOwner(context:Context) {
        session?.let {
            if(it.owner!=NativeTruckProfile.uid(context))stop()
            else if(it.nav!=null && it.route.guidance?.profile!=NativeTruckProfile.load(context)) {
                it.generation++
                it.initial=it.route
                it.nav=null
                it.pending=null
                it.busy=false
                it.done=true
                it.text="Só mapa • perfil alterado. Recalcule a rota."
            }
        }
    }
    fun freshCatalog(now:Long)=latest?.let { it.complete && now-it.time in 0..599999 }==true
    fun catalog(app:Context,records:List<RoadRecord>,now:Long,issue:String?) {
        if(now<(latest?.time?:0L))return
        latest=Catalog(records,now,issue==null)
        val s=session?:return
        s.catalogIssue=issue
        if(!s.done && s.nav!=null)validate(app,s)
    }

    private var initialRefreshAt=0L
    fun needsRefresh(now:Long)=route?.guidance!=null &&
        now-initialRefreshAt !in 0..59999 && !freshCatalog(now+60000)

    fun start(context:Context,r:NativeRoute,refresh:((String?)->Unit)->Unit) {
        if(active)return
        val s=Session(NativeTruckProfile.uid(context),r,NativeAlertSettings.load(context).policeBaseNotice)
        session=s
        prepare(context,s,NativeGnss.currentFix())
        if(r.guidance!=null && !freshCatalog(System.currentTimeMillis())) {
            initialRefreshAt=System.currentTimeMillis()
            refresh { issue ->
                if(session===s && !freshCatalog(System.currentTimeMillis()))s.catalogIssue=issue
            }
        }
    }

    private fun prepare(context:Context,s:Session,fix:Location?) {
        val route=s.route
        val plan=route.guidance
        val now=SystemClock.elapsedRealtime()
        val usable=NavigationLocationService.nativeMonitoringActive && fix!=null &&
            now-fix.elapsedRealtimeNanos/1000000 in 0..5000 &&
            fix.accuracy in 0.1f..20f && fix.latitude in -85.0..85.0 && fix.longitude in -180.0..180.0
        val reason=guidancePause(plan?.let { System.currentTimeMillis()-it.created },
            plan!=null && plan.profile==NativeTruckProfile.load(context),usable)
        if(reason!=null) {
            s.text=reason
            return
        }
        val nav=TruckNavigator(route,voiceGate=s.voiceGate)
        s.nav=nav
        // Match first, then check the remaining road. The panel and pending speech
        // stay unavailable until validation succeeds and the fix is still recent.
        val initial=requireNotNull(fix).truckFix()
        remember(s,nav,initial,nav.update(initial,now))
        validate(context.applicationContext,s)
    }

    private fun validate(app:Context,s:Session,deviation:TruckFix?=null) {
        val nav=s.nav?:return
        val id=++s.generation
        val records=latest?.records.orEmpty()
        val briefRecords=NativeRoadCatalog.tripPoints()
        s.busy=true
        s.text=if(deviation==null)s.lang.text("Conferindo restrições…","Checking restrictions…","Comprobando restricciones…") else s.lang.text("Desvio • recalculando para caminhão…","Off route • recalculating truck route…","Desvío • recalculando para camión…")
        val current=nav.route
        val cursor=nav.cursor
        val truck=requireNotNull(current.guidance).profile
        val stops=deviation?.let { nav.remaining(it.point) }
        val endpoint=app.getString(R.string.truck_route_url)
        worker.execute {
            if(s.generation!=id)return@execute
            var reason=s.lang.text("Nenhuma rota de caminhão confirmada.","No truck route confirmed.","No se confirmó una ruta para camión.")
            var localMissing=false
            var unpaved=false
            var alert:String?=null
            val selected=runCatching {
                val options=if(stops==null)listOf(current)
                    else TruckRouting.request(endpoint,stops,truck,deviation.heading,requireNotNull(current.guidance).language)
                val sp=runCatching {
                    app.assets.open("restricoes-caminhoes-sp.json").bufferedReader().use {
                        NativeSaoPaulo(JSONObject(it.readText()))
                    }
                }.getOrNull()
                localMissing=sp==null
                var best=Int.MAX_VALUE
                var chosen:NativeRoute?=null
                val now=System.currentTimeMillis()
                // Review conflicts first. Break ties in favour of the suggested truck route.
                val suggested=CurveFilter.preferredIndex(options)
                for(index in options.indices.sortedBy { it!=suggested }) {
                    val candidate=options[index]
                    val road=if(candidate===current)cursor?.remainingForReview(current)?:current else candidate
                    val review=runCatching { TruckSafety.review(road,records,now) }.getOrNull()
                    val municipal=runCatching { sp?.warnings(road,now)?.firstOrNull() }
                    val missing=review==null || municipal.isFailure
                    val conflict=review?.conflict ?: municipal.getOrNull()?.let { "Restrição municipal de SP • $it" }
                    val score=(if(conflict!=null)8 else 0)+(if(missing)4 else 0)+
                        (if(candidate.caution!=null)2 else 0)+(if(review?.unpaved==true)1 else 0)
                    if(score<best) {
                        chosen=candidate
                        best=score
                        alert=conflict
                        unpaved=review?.unpaved==true
                        localMissing=sp==null || missing
                    }
                    if(best==0)break
                }
                chosen
            }.onFailure {
                localMissing=true
                reason=s.lang.text("Falha na consulta de rota.","Route request failed.","Falló el cálculo de ruta.")
            }.getOrElse { if(stops==null)current else null }
            val refreshedBrief=selected?.takeIf { briefRecords.isNotEmpty() }?.let {
                runCatching { TripBrief.build(it,briefRecords,truck) }.getOrNull()
            }
            main.post {
                if(session!==s || id!=s.generation)return@post
                checkOwner(app)
                if(session!==s || id!=s.generation)return@post
                s.busy=false
                val elapsed=deviation?.let { SystemClock.elapsedRealtime()-it.time }
                if(elapsed!=null && elapsed !in 0..15000) {
                    s.text=s.lang.text("Recálculo atrasado • aguardando nova posição","Recalculation delayed • waiting for location","Recálculo demorado • esperando ubicación")
                    s.retryAt=SystemClock.elapsedRealtime()+10000
                } else if(selected==null) {
                    s.text=s.lang.text("Orientação suspensa • $reason","Guidance paused • $reason","Guía en pausa • $reason")
                    s.retryAt=SystemClock.elapsedRealtime()+30000
                } else {
                    s.localCheckFailed=localMissing
                    s.unpaved=unpaved
                    s.conflict=alert
                    if(alert==null)s.announced=null
                    if(selected!==current) {
                        s.brief=null
                        s.nav=TruckNavigator(selected,deviation?.time,s.voiceGate)
                        s.lastUpdate=null
                        s.pending=null
                    }
                    if(refreshedBrief!=null)s.brief=refreshedBrief
                    s.text=s.lang.text("Aguardando posição na rota","Waiting for location on route","Esperando ubicación en la ruta")
                    s.retryAt=0L
                    onGuidanceReady?.invoke()
                }
            }
        }
    }

    fun setBrief(route:NativeRoute,brief:TripBrief) {
        session?.takeIf { it.route===route }?.brief=brief
    }

    fun pendingVoice():TruckSpeech? {
        val s=session?:return null
        if(s.busy || s.guidanceMuted || SystemClock.elapsedRealtime()-s.fixTime !in 0..5000)return null
        val conflict=s.conflict
        if(conflict!=null && conflict!=s.announced && !s.done)
            return TruckSpeech("Atenção. $conflict. Respeite a sinalização. Não avance se houver impedimento.") { s.announced=conflict }
        s.pending?.let { return it }
        // Fixed-base announcements use the selected distance and are secondary to maneuvers.
        // No long-distance summary on reconnect, and no voice during a junction or uncertain fix.
        if(s.done || (s.panel?.turnMeters?:0.0)<=300.0)return null
        val base=s.brief?.approachingBase(cursor?.meters?:return null,s.baseMode,s.baseGate)?:return null
        return TruckSpeech(base.text) { s.baseGate.accept(base.point,base.stage) }
    }

    private fun Location.truckFix()=TruckFix(RoadPoint(latitude,longitude),
        if(hasBearing())bearing.toDouble() else null,
        if(hasSpeed())speed.toDouble() else 0.0,
        accuracy.toDouble(),elapsedRealtimeNanos/1000000)

    private fun remember(s:Session,nav:TruckNavigator,f:TruckFix,update:TruckUpdate) {
        s.lastUpdate=update
        s.fixTime=f.time
        s.pending=update.voice?.let { text -> TruckSpeech(text){
            nav.confirmVoice(update)
            if(s.lastUpdate===update)s.pending=null
        } }
    }

    fun fix(context:Context,location:Location):TruckSpeech? {
        checkOwner(context)
        val s=session?:return null
        if(s.busy || s.done)return null
        val nav=s.nav
        if(nav==null) {
            if(s.done)return null
            prepare(context,s,location)
            return null
        }
        if(location.latitude !in -85.0..85.0 || location.longitude !in -180.0..180.0) {
            s.pending=null
            s.text=s.lang.text("Posição GPS inválida","Invalid GPS location","Ubicación GPS no válida")
            return null
        }
        val now=SystemClock.elapsedRealtime()
        val f=location.truckFix()
        // Rechecking the catalog may finish before a new GNSS sample arrives.
        val previous=s.lastUpdate
        if(previous!=null && f.time==s.fixTime && now-f.time in 0..5000) {
            s.text=previous.text
            s.panel=previous.panel
            return pendingVoice()
        }
        s.pending=null
        val update=nav.update(f,now)
        if(update.reroute && now<s.retryAt)return null
        remember(s,nav,f,update)
        s.text=update.text
        s.panel=update.panel
        s.done=update.arrived
        if(update.arrived)s.arrivedAt=now
        if(update.reroute)validate(context.applicationContext,s,f)
        return pendingVoice()
    }
}

