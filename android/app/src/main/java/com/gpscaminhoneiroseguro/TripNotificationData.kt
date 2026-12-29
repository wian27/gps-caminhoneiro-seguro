package com.gpscaminhoneiroseguro

/** Native notification uses only the same confirmed maneuver and estimate as the map. */
internal data class TripNotificationData(val title:String,val summary:String,val details:String) {
    companion object {
        fun from(estimate:TripEstimate,panel:TruckPanelData?,status:String,elapsedMillis:Long,
                 wallTime:Long,lang:RouteLanguage):TripNotificationData {
            val minutes=elapsedMillis.coerceAtLeast(0L)/60000L
            val elapsed="Viagem: ${minutes/60}h %02dmin".format(java.util.Locale.ROOT,minutes%60)
            if(estimate.state==TripEstimate.State.ARRIVED)
                return TripNotificationData("Destino alcançado",elapsed,"Destino alcançado\n$elapsed")

            // A recent estimate alone is not enough: matching and guidance may be paused
            // during a recalculation, a profile change, or loss of accurate GPS.
            if(panel!=null && estimate.state==TripEstimate.State.LIVE) {
                val title="${panel.turnDistance} · ${panel.compactTurn(lang)}"
                val remaining="Restam ${panel.remaining} · ~${panel.duration}"
                return TripNotificationData(title,remaining,
                    "Próxima manobra: ${panel.turnDistance} · ${panel.instruction}\n"+
                    "$remaining\nChegada prevista: ${panel.arrival(wallTime)}\n$elapsed")
            }

            val label=if(estimate.state==TripEstimate.State.TOTAL)"Total da rota" else "Última estimativa"
            val remaining="$label: ${estimate.distance} · ${estimate.duration}"
            return TripNotificationData("Viagem em andamento · orientação suspensa",remaining,
                "${status.ifBlank { "Aguardando orientação confirmada" }}\n$remaining\n$elapsed")
        }
    }
}
