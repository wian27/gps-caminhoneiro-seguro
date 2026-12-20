package com.gpscaminhoneiroseguro

// These checks control turn instructions only. The trip and map are already open.
internal fun guidancePause(ageMs:Long?,profileMatches:Boolean,gpsReady:Boolean):String? = when {
    ageMs==null -> "Só mapa • trajeto sem manobras"
    !profileMatches -> "Só mapa • perfil alterado. Recalcule a rota."
    ageMs !in 0..600000 -> "Só mapa • previsão vencida. Recalcule a rota."
    !gpsReady -> "Viagem iniciada • aguardando GPS"
    else -> null
}
