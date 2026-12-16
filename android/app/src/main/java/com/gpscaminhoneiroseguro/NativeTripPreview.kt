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
    fun calculate(button:Button,cities:List<NativeCityIndex.City>,stops:List<NativeCityIndex.City>) {
        val prefs=NativeTruckProfile.local(screen,"native_trip_draft")
        val gps=prefs.getString("origin_mode","")=="gps"
        val fix=if(gps)NativeGnss.currentFix() else null
        if(gps && fix==null)return toast("Ative o monitoramento e aguarde uma posição GPS recente.")
        val first=cities.find { it.code==prefs.getString("origin",null) }
        val last=cities.find { it.code==prefs.getString("destination",null) }
        if((!gps && first==null)||last==null)return toast("Selecione origem e destino.")
        val itinerary=listOfNotNull(if(gps)null else first)+stops+last
        if(itinerary.zipWithNext().any { it.first==it.second })return toast("Remova os municípios repetidos em sequência.")
        val names=(if(gps)listOf("Minha localização") else emptyList())+itinerary.map { it.toString() }
        AlertDialog.Builder(screen).setTitle("Calcular prévia online?")
            .setMessage(names.joinToString(" → ")+"\n\nO OSRM receberá as coordenadas dos pontos, inclusive a posição GPS se selecionada. Os municípios usam pontos centrais aproximados. A rota é para automóveis e não valida passagem de caminhões.")
            .setNegativeButton("Cancelar",null).setPositiveButton("Calcular"){_,_->
                if(!active())return@setPositiveButton
                if(fix!=null && android.os.SystemClock.elapsedRealtimeNanos()-fix.elapsedRealtimeNanos !in 0..10_000_000_000L) {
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
                        val start=fix?.let { TripStop("Minha localização",RoadPoint(it.latitude,it.longitude)) }
                        NativeRoute.request(listOfNotNull(start)+points)
                    }
                    screen.runOnUiThread {
                        if(!active())return@runOnUiThread
                        button.isEnabled=true
                        button.text="Calcular e ver no mapa"
                        val routes=result.getOrNull()
                        when {
                            routes==null -> toast("Serviço de rotas indisponível. Confira a conexão e tente novamente.")
                            routes.isEmpty() -> toast("Nenhum trajeto encontrado. Revise os pontos.")
                            else -> RouteResult.deliver(screen,routes)
                        }
                    }
                }
            }.show()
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
