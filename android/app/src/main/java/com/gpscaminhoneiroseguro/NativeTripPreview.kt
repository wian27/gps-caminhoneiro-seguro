package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.widget.*
import com.google.firebase.firestore.*
import java.io.File
import java.util.concurrent.Executors

/** Transfer large geometry in memory, never through Binder or an exported intent. */
internal object RouteResult {
    const val REQUEST=615
    private var pending:Pair<String?,List<NativeRoute>>?=null
    fun deliver(screen:Activity,routes:List<NativeRoute>) {
        pending=NativeTruckProfile.uid(screen) to routes
        screen.setResult(Activity.RESULT_OK,Intent())
        screen.finish()
    }
    fun take(screen:Activity)=pending.also { pending=null }?.takeIf { it.first==NativeTruckProfile.uid(screen) }?.second
}

internal class NativeTripPreview(private val screen:Activity) {
    private val worker=Executors.newSingleThreadExecutor()
    private val owner=NativeTruckProfile.uid(screen)
    private fun active()=!screen.isDestroyed && !screen.isFinishing && owner==NativeTruckProfile.uid(screen)
    private var progress:AlertDialog?=null
    fun close(){
        progress?.dismiss()
        progress=null
        worker.shutdownNow()
    }
    fun calculate(trip:TripItinerary,profile:NativeTruckProfile,
                  location:()->PlanningOrigin?,chooseCity:()->Unit) {
        val endpoint=screen.getString(R.string.truck_route_url)
        if(endpoint.isBlank())return toast("O servidor de rotas de caminhão não está configurado.")
        trip.problem()?.let { return toast(it) }
        val dialog=ActionDialog(screen,ActionTone.SAVE).setTitle("Rota de caminhão • piloto")
            .setMessage(trip.labels.joinToString(" → ")+
                (trip.gate?.let { "\nPortaria informada em "+it.lat+", "+it.lon+". Confira o município e o acesso de caminhões. O ponto final pode ser ajustado à via próxima." }?:"")+
                (if(trip.gps)"\n\nAo confirmar, o app busca sua posição mais recente. Se faltar precisão, você pode escolher a origem." else "")+
                "\n\nOs avisos de curvas e restrições não impedem abrir a rota. Confira a sinalização e o espaço para a carreta."+
                "\n\n${java.net.URL(endpoint).host} receberá as coordenadas e os dados do perfil salvo, incluindo medidas, peso total, número de eixos e tipo de carga. Vamos comparar as rotas em duas consultas. Os pontos municipais são aproximados. Uso em teste controlado.\n\n© OpenStreetMap • ODbL\nhttps://www.openstreetmap.org/fixthemap")
            .setNegativeButton("Cancelar",null).setPositiveButton("Traçar rotas"){_,_->
                if(!active())return@setPositiveButton
                if(!trip.gps)request(endpoint,trip,profile,null)
                else resolveOrigin(location,chooseCity){ request(endpoint,trip,profile,it) }
            }.show()
        dialog.findViewById<TextView>(android.R.id.message)?.let {
            android.text.util.Linkify.addLinks(it,android.text.util.Linkify.WEB_URLS)
        }
    }

    /** Consult the latest position at confirmation time. Movement since opening is expected. */
    internal fun resolveOrigin(location:()->PlanningOrigin?,chooseCity:()->Unit,ready:(android.location.Location)->Unit) {
        val best=location()
        if(best?.precise==true) { ready(best.fix);return }
        val dialog=ActionDialog(screen,ActionTone.SAVE)
            .setTitle("Origem da viagem")
            .setMessage("Buscando localização…")
            .setPositiveButton("Usar posição",null)
            .setNeutralButton("Cidade"){_,_-> if(active())chooseCity() }
            .setNegativeButton("Cancelar",null).show()
        progress=dialog
        val handler=android.os.Handler(screen.mainLooper)
        val use=dialog.getButton(AlertDialog.BUTTON_POSITIVE)
        val wait=object:Runnable {
            override fun run() {
                if(!dialog.isShowing || !active())return
                val candidate=location()
                if(candidate?.precise==true) {
                    dialog.dismiss()
                    ready(candidate.fix)
                    return
                }
                use.isEnabled=candidate!=null
                use.visibility=if(candidate==null)android.view.View.GONE else android.view.View.VISIBLE
                dialog.setMessage(if(candidate==null)
                    "Assim que o GPS localizar você, o cálculo começa automaticamente. Se preferir, escolha uma cidade de origem agora."
                    else candidate.description()+"\n\nA partida pode ficar em outra via. Use esta posição para planejar, aguarde o GPS ou escolha uma cidade. A orientação por voz começa com o GPS preciso.")
                use.setOnClickListener {
                    if(!active() || candidate==null)return@setOnClickListener
                    val latest=location()
                    if(latest?.precise==true) {
                        dialog.dismiss()
                        ready(latest.fix)
                    } else if(latest!=null && PlanningOrigin.best(listOf(candidate.fix))!=null) {
                        dialog.dismiss()
                        ready(candidate.fix)
                    }
                }
                handler.postDelayed(this,750)
            }
        }
        dialog.setOnDismissListener { handler.removeCallbacks(wait);if(progress===dialog)progress=null }
        wait.run()
    }

    private fun request(endpoint:String,trip:TripItinerary,profile:NativeTruckProfile,origin:android.location.Location?) {
        if(!active() || (trip.gps && origin==null))return
        val pending=ActionDialog(screen).setMessage("Calculando rotas…")
            .setNegativeButton("Cancelar"){_,_->screen.finish()}
            .setOnCancelListener { screen.finish() }.show()
        progress=pending
        val language=RouteLanguage.from(screen.resources.configuration.locales[0])
        worker.execute {
            val result=runCatching {
                val byCode=screen.assets.open("municipios-coordenadas.csv").bufferedReader().useLines { lines ->
                    lines.associate { line ->
                        val (id,lat,lon)=line.split(',')
                        id to RoadPoint(lat.toDouble(),lon.toDouble())
                    }
                }
                val points=trip.routeStops(byCode)
                val start=origin?.let { TripStop(language.myLocation,RoadPoint(it.latitude,it.longitude)) }
                TruckRouting.preview(endpoint,listOfNotNull(start)+points,profile,language).map { route ->
                    val gate=trip.gate?:return@map route
                    val offset=route.path.last().metersTo(gate)
                    if(offset<=50.0)route else route.copy(caution=listOfNotNull(route.caution,
                        "O traçado termina a cerca de "+TruckPanelData.distance(offset)+" da portaria. Confira o acesso.").joinToString("\n"))
                }
            }
            screen.runOnUiThread {
                if(!active())return@runOnUiThread
                pending.dismiss()
                progress=null
                val routes=result.getOrNull()
                when {
                    routes==null -> toast("Serviço de rotas indisponível. Confira a conexão e tente novamente.")
                    routes.isEmpty() -> toast("O servidor não retornou um traçado de caminhão. Confira a origem, as paradas e o destino.")
                    else -> RouteResult.deliver(screen,routes)
                }
            }
        }
    }
    private fun toast(text:String)=Toast.makeText(screen,text,Toast.LENGTH_LONG).show()
}

internal object TripHistory {
    fun file(screen:Activity):File {
        val uid=NativeTruckProfile.uid(screen)
        val key=if(uid==null)"guest" else "user-"+android.util.Base64.encodeToString(uid.toByteArray(),
            android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP)
        return File(screen.filesDir,"route-$key.json")
    }
    fun store(screen:Activity,r:NativeRoute) {
        val uid=NativeTruckProfile.uid(screen)?:return message(screen,"Entre na conta para salvar o histórico.")
        val seconds=r.seconds?:return
        if(r.meters>5000000 || seconds>604800)return message(screen,"Viagem fora dos limites do histórico.")
        ActionDialog(screen,ActionTone.SAVE).setTitle("Salvar no histórico da conta?")
            .setMessage(r.title+"\n"+r.summary()+"\nSerão salvos os nomes da origem e destino, a distância, a duração e a data. O traçado não será enviado.")
            .setNegativeButton("Cancelar",null).setPositiveButton("Salvar"){_,_->
                if(uid!=NativeTruckProfile.uid(screen))return@setPositiveButton
                collection(uid).add(mapOf("origin" to r.stops.first().label.take(160),
                    "destination" to r.stops.last().label.take(160),"distance_m" to r.meters,"duration_s" to seconds,
                    "created_at" to FieldValue.serverTimestamp())).addOnCompleteListener(screen) {
                    if(uid==NativeTruckProfile.uid(screen))message(screen,if(it.isSuccessful)"Viagem salva." else "Falha ao salvar viagem.")
                }
            }.show()
    }
    private fun collection(uid:String)=FirebaseFirestore.getInstance().collection("vehicle_profiles")
        .document(uid).collection("trip_history")
    private fun message(screen:Activity,text:String)=Toast.makeText(screen,text,Toast.LENGTH_LONG).show()
    fun show(screen:Activity) {
        val uid=NativeTruckProfile.uid(screen)?:return message(screen,"Entre para ver o histórico da conta.")
        collection(uid).orderBy("created_at",Query.Direction.DESCENDING).limit(50).get().addOnCompleteListener(screen) { task ->
            if(uid!=NativeTruckProfile.uid(screen))return@addOnCompleteListener
            if(!task.isSuccessful)return@addOnCompleteListener message(screen,"Histórico indisponível.")
            val rows=task.result.documents.map { doc ->
                val date=doc.getTimestamp("created_at")?.toDate()?.let { android.text.format.DateFormat.format("dd/MM/yyyy",it) }
                "${doc.getString("origin")} → ${doc.getString("destination")}\n${date?:""} • %.1f km • %.0f min".format(
                    (doc.getDouble("distance_m")?:0.0)/1000,(doc.getDouble("duration_s")?:0.0)/60)
            }
            AlertDialog.Builder(screen).setTitle(if(task.result.metadata.isFromCache)"Histórico em cache" else "Histórico da conta")
                .setItems(rows.ifEmpty { listOf("Nenhuma viagem salva.") }.toTypedArray(),null)
                .setPositiveButton("Fechar",null).show()
        }
    }
}
