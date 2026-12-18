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
    fun close(){worker.shutdownNow()}
    fun calculate(button:Button,cities:List<NativeCityIndex.City>,stops:List<NativeCityIndex.City>,profile:NativeTruckProfile) {
        val endpoint=screen.getString(R.string.truck_route_url)
        if(endpoint.isBlank())return toast("O servidor de rotas de caminhão não está configurado.")
        val prefs=NativeTruckProfile.local(screen,"native_trip_draft")
        val gps=prefs.getString("origin_mode","")=="gps"
        val fix=if(gps)NativeGnss.currentFix() else null
        if(gps && (fix==null || fix.accuracy !in 0.1f..20f))return toast("Ative o monitoramento e aguarde precisão de até 20 m.")
        val first=cities.find { it.code==prefs.getString("origin",null) }
        val last=cities.find { it.code==prefs.getString("destination",null) }
        if((!gps && first==null)||last==null)return toast("Selecione origem e destino.")
        val itinerary=listOfNotNull(if(gps)null else first)+stops+last
        if(itinerary.zipWithNext().any { it.first==it.second })return toast("Remova os municípios repetidos em sequência.")
        val names=(if(gps)listOf("Minha localização") else emptyList())+itinerary.map { it.toString() }
        val dialog=AlertDialog.Builder(screen).setTitle("Rota de caminhão • piloto")
            .setMessage(names.joinToString(" → ")+
                "\n\n${java.net.URL(endpoint).host} receberá as coordenadas, inclusive o GPS se selecionado, e os dados do perfil salvo, incluindo medidas, peso, eixos e tipo de carga. Os pontos municipais são aproximados. Dados de restrições podem estar incompletos. Uso em teste controlado.\n\n© OpenStreetMap • ODbL\nhttps://www.openstreetmap.org/fixthemap")
            .setNegativeButton("Cancelar",null).setPositiveButton("Calcular"){_,_->
                if(!active())return@setPositiveButton
                val origin=if(gps)NativeGnss.currentFix() else null
                if(gps && (origin==null || origin.accuracy !in 0.1f..20f || fix==null || fix.distanceTo(origin)>60)) {
                    toast("A posição mudou ou ficou desatualizada. Calcule novamente.")
                    return@setPositiveButton
                }
                button.isEnabled=false
                button.text="Calculando…"
                worker.execute {
                    val result=runCatching {
                        val byCode=screen.assets.open("municipios-coordenadas.csv").bufferedReader().useLines { lines ->
                            lines.associate { line ->
                                val (id,lat,lon)=line.split(',')
                                id to RoadPoint(lat.toDouble(),lon.toDouble())
                            }
                        }
                        val points=itinerary.map { TripStop(it.toString(),byCode.getValue(it.code)) }
                        val start=origin?.let { TripStop("Minha localização",RoadPoint(it.latitude,it.longitude)) }
                        TruckRouting.request(endpoint,listOfNotNull(start)+points,profile)
                    }
                    screen.runOnUiThread {
                        if(!active())return@runOnUiThread
                        button.isEnabled=true
                        button.text="Calcular rota de caminhão"
                        val routes=result.getOrNull()
                        when {
                            routes==null -> toast("Serviço de rotas indisponível. Confira a conexão e tente novamente.")
                            routes.isEmpty() -> toast("Nenhuma rota de caminhão confirmada. Revise os pontos.")
                            else -> RouteResult.deliver(screen,routes)
                        }
                    }
                }
            }.show()
        dialog.findViewById<TextView>(android.R.id.message)?.let {
            android.text.util.Linkify.addLinks(it,android.text.util.Linkify.WEB_URLS)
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
        AlertDialog.Builder(screen).setTitle("Salvar no histórico da conta?")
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
