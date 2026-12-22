package com.gpscaminhoneiroseguro

/** Compare shared vehicle fields only. Web numbers can come back as Long or Double. */
internal object VehicleSync {
    private val truckKeys=setOf("name","height_m","width_m","length_m","pbtc_t","axles",
        "vehicle_type","speed_limit_kmh","safety_margin_m")
    private val preferenceKeys=setOf("whatsapp_preference_updated_at","whatsapp_business_number",
        "whatsapp_alerts_status","whatsapp_police_alerts_opt_in")
    fun same(a:Map<String,Any>,b:Map<String,Any>,withPreference:Boolean=false):Boolean {
        val keys=if(withPreference)truckKeys+preferenceKeys else truckKeys
        return keys.all { key->
            val x=a[key]
            val y=b[key]
            if(x is Number && y is Number)x.toDouble()==y.toDouble() else x==y
        }
    }
    fun hasTruck(fields:Map<String,Any>)=truckKeys.any { fields[it]!=null }
    fun canReconfirm(fields:Map<String,Any>)=fields["whatsapp_preference_updated_at"]!=null &&
        fields["whatsapp_police_alerts_opt_in"] is Boolean
    fun value(value:Any?,whole:Boolean=false):String {
        val n=value?.toString()?.trim()?.replace(',','.')?.toDoubleOrNull()?.takeIf { it.isFinite() }?:return ""
        return if(whole) {
            if(n%1.0==0.0 && n in 0.0..10000.0)n.toInt().toString() else ""
        } else n.toString()
    }
    fun failure(code:String?)=when(code) {
        "UNAUTHENTICATED" -> "A sessão expirou. Faça login novamente em Meu perfil."
        "PERMISSION_DENIED" -> "O Firebase negou a sincronização. Confira a conta e as regras de vehicle_profiles."
        "UNAVAILABLE","DEADLINE_EXCEEDED" -> "Servidor indisponível. Confira a conexão e tente outra vez."
        "ABORTED","FAILED_PRECONDITION" -> "Os dados mudaram. Carregue o perfil da web e confira antes de salvar."
        "RESOURCE_EXHAUSTED" -> "Limite do Firebase atingido. Tente novamente mais tarde."
        else -> "Não foi possível confirmar a sincronização."+(code?.let { " Código • $it" }?:"")
    }
}
