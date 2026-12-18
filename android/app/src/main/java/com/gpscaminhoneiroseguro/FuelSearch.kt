package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.widget.Toast
import java.net.URL
import kotlinx.coroutines.*

internal class FuelSearch(private val screen:Activity) {
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
    private var dialog:AlertDialog?=null
    private var job:Job?=null
    private val endpoint get()=screen.getString(R.string.truck_route_url)

    fun close() {
        job?.cancel()
        dialog?.dismiss()
        scope.cancel()
    }

    private fun show(builder:AlertDialog.Builder) {
        dialog?.dismiss()
        dialog=builder.show()
    }

    private fun <T> query(truck:NativeTruckProfile,load:()->T,done:(T?)->Unit) {
        val owner=NativeTruckProfile.uid(screen)
        job?.cancel()
        show(AlertDialog.Builder(screen).setMessage("Calculando distâncias por rodovia…")
            .setNegativeButton("Cancelar",null))
        val pending=dialog!!
        val task=scope.launch {
            val value=try { runInterruptible(Dispatchers.IO) { load() } }
                catch(e:CancellationException) { throw e }
                catch(_:Exception) { null }
            if(!pending.isShowing || screen.isFinishing || screen.isDestroyed)return@launch
            pending.dismiss()
            if(owner==NativeTruckProfile.uid(screen) && truck==NativeTruckProfile.load(screen))done(value)
        }
        pending.setOnDismissListener { task.cancel() }
        job=task
    }

    fun open(places:List<MapPlace>,center:RoadPoint,preview:RoadPoint?,region:String,
             refresh:()->Unit,layers:()->Unit,focus:(MapPlace)->Unit) {
        val owner=NativeTruckProfile.uid(screen)
        val truck=NativeTruckProfile.load(screen)
        val fix=NativeGnss.currentFix()?.takeIf { it.accuracy in 0.1f..20f && it.latitude in -85.0..85.0 }
        val origin=fix?.let { RoadPoint(it.latitude,it.longitude) }?:preview?:center
        val source=when {
            fix!=null -> "Meu local (GPS)"
            preview!=null -> "origem da prévia"
            else -> "centro do mapa"
        }
        val candidates=MapPlace.nearest(places.asSequence(),origin,region).map { it.first }
        val distances=mutableMapOf<MapPlace,Double>()
        fun active()=owner==NativeTruckProfile.uid(screen) && !screen.isFinishing && !screen.isDestroyed
        fun originStillValid():Boolean {
            if(fix==null)return true
            val now=NativeGnss.currentFix()
            if(now!=null && now.accuracy in 0.1f..20f && now.distanceTo(fix)<=60)return true
            Toast.makeText(screen,"Posição alterada ou sem sinal recente. Abra Postos novamente.",Toast.LENGTH_LONG).show()
            return false
        }
        fun results(consent:Boolean) {
            if(!active())return
            val ordered=FuelRoads.ordered(candidates,distances)
            val labels=ordered.map { station ->
                if(consent)FuelRoads.label(station,distances[station])
                else station.name+"\n"+if(station.verified)"Verificado" else "Ref. ANP"
            }
            val title=if(consent)"Postos • $source" else "Postos • sem distâncias"
            show(AlertDialog.Builder(screen).setTitle(title)
                .setItems(labels.toTypedArray()){_,index->
                    if(!active())return@setItems
                    val station=ordered[index]
                    if(!consent || station in distances || truck==null) {
                        focus(station)
                        return@setItems
                    }
                    if(truck!=NativeTruckProfile.load(screen) || !originStillValid())return@setItems
                    query(truck,{
                        val stops=listOf(TripStop(source,origin),TripStop(station.name,station.point))
                        TruckRouting.request(endpoint,stops,truck).firstOrNull()?.meters?.div(1000)
                    }){ km ->
                        if(km!=null)distances[station]=km
                        val info=km?.let { FuelRoads.label(station,it).substringAfter('\n') }
                            ?:"Distância por rodovia indisponível. Confira o acesso e a conexão."
                        show(AlertDialog.Builder(screen).setTitle(station.name).setMessage("$info\n\n${station.details}")
                            .setPositiveButton("Ver no mapa"){_,_->focus(station)}
                            .setNegativeButton("Voltar"){_,_->results(true)})
                    }
                }
                .setNeutralButton("Atualizar"){_,_->refresh()}
                .setNegativeButton("Fechar",null)
                .setPositiveButton("Camadas"){_,_->layers()})
        }

        if(truck==null || truck.routingProblem()!=null || endpoint.isBlank()) {
            val message=if(endpoint.isBlank())"Serviço de rotas indisponível."
                else "Complete a configuração do caminhão no menu para calcular as distâncias por rodovia."
            Toast.makeText(screen,message,Toast.LENGTH_LONG).show()
            results(false)
            return
        }
        val host=URL(endpoint).host
        show(AlertDialog.Builder(screen).setTitle("Postos por rodovia")
            .setMessage("Origem escolhida • $source.\n\nPara estimar a distância de caminhão, $host receberá a origem, as posições dos postos e os parâmetros do veículo. Para postos fora do cálculo em lote, toque em Consultar por rodovia.\n\nConfira o acesso ao posto. A cobertura de restrições é parcial.\n© OpenStreetMap • ODbL")
            .setPositiveButton("Calcular"){_,_->
                if(!active() || truck!=NativeTruckProfile.load(screen) || !originStillValid())return@setPositiveButton
                query(truck,{FuelRoads.lookup(endpoint,origin,candidates,truck)}){ values ->
                    if(values.isNullOrEmpty())Toast.makeText(screen,
                        "Sem distâncias em lote. Toque no posto para consultar a rota.",Toast.LENGTH_LONG).show()
                    else distances.putAll(values)
                    results(true)
                }
            }
            .setNegativeButton("Só listar"){_,_->results(false)})
    }
}
