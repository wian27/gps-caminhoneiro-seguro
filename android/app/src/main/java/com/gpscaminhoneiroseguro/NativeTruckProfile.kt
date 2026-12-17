package com.gpscaminhoneiroseguro

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth

data class NativeTruckProfile(
    val kind:String, val height:Double, val width:Double, val weight:Double,
    val axles:Int, val speed:Int, val avoidDirt:Boolean,
    val name:String="", val length:Double?=null, val margin:Double=0.15,
    val axleLoad:Double?=null, val hazardous:Boolean?=null
) {
    fun valid()=kind in TYPES && height in 1.0..6.0 && width in 1.0..4.0 &&
        weight in 1.0..150.0 && axles in 2..15 && speed in 1..200 &&
        name.length<=80 && (length==null || length>0 && length<=40) && margin in 0.0..2.0 &&
        (axleLoad==null || (axleLoad>0.0 && axleLoad<=weight && axleLoad<=40 && axleLoad*axles+0.000001>=weight))

    val routingHeight get()=java.math.BigDecimal.valueOf(height)
        .add(java.math.BigDecimal.valueOf(maxOf(margin,0.10))).toDouble()

    fun routingProblem():String?=when {
        webType.isEmpty() -> "Escolha caminhão rígido, carreta, bitrem ou rodotrem."
        !valid() -> "Confira os dados do caminhão e o peso no eixo mais carregado."
        length==null || length<width -> "Informe o comprimento total do conjunto."
        axleLoad==null -> "Informe o peso no eixo mais carregado. Não use a média dos eixos."
        hazardous==null -> "Informe se transporta carga perigosa."
        weight>100.0 || speed !in 10..140 -> "Este motor aceita até 100 t e velocidade de 10 a 140 km/h. Não diminua o peso para calcular."
        else -> null
    }
    fun description()="$kind • $axles eixos • $weight t • ${axleLoad} t no eixo mais carregado\n"+
        "Altura $height m + ${maxOf(0.10,margin)} m de margem • largura $width m • comprimento $length m\n"+
        (if(hazardous==true)"Carga perigosa" else "Sem carga perigosa")+" • $speed km/h"

    val webType get()=when(kind) {
        "Caminhão rígido" -> "rigid"
        "Carreta","Bitrem","Rodotrem" -> "articulated"
        else -> ""
    }

    // Only truck fields. Never replace WhatsApp consent or the web audio preferences.
    fun sharedFields():Map<String,Any> {
        require(valid() && axles<=9)
        return buildMap {
            put("name",name)
            put("height_m",height)
            put("width_m",width)
            length?.let { put("length_m",it) }
            put("pbtc_t",weight)
            put("axles",axles)
            put("vehicle_type",webType)
            put("safety_margin_m",margin)
            put("speed_limit_kmh",speed)
        }
    }
    companion object {
        val TYPES=listOf("Caminhão rígido","Carreta","Bitrem","Rodotrem","Outro")
        fun uid(c:Context):String? = if(FirebaseApp.getApps(c).isEmpty()) null else FirebaseAuth.getInstance().currentUser?.uid
        fun local(c:Context,key:String)=c.getSharedPreferences(uid(c)?.let {
            key+"_"+android.util.Base64.encodeToString(it.toByteArray(),android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP)
        } ?: key, Context.MODE_PRIVATE)
        private fun prefs(c:Context)=local(c,"native_truck_profile")
        fun load(context:Context):NativeTruckProfile? {
            val p=prefs(context)
            if(!p.contains("kind")) return null
            return NativeTruckProfile(p.getString("kind","").orEmpty(),p.getString("height","")?.toDoubleOrNull()?:Double.NaN,
                p.getString("width","")?.toDoubleOrNull()?:Double.NaN,p.getString("weight","")?.toDoubleOrNull()?:Double.NaN,
                p.getInt("axles",0),p.getInt("speed",0),p.getBoolean("avoidDirt",true),
                p.getString("name","").orEmpty(),p.getString("length","")?.toDoubleOrNull(),
                p.getString("margin","")?.toDoubleOrNull()?:0.15,
                p.getString("axleLoad",null)?.toDoubleOrNull(),p.getString("hazardous",null)?.toBooleanStrictOrNull()).takeIf { it.valid() }
        }
        fun save(context:Context,value:NativeTruckProfile):Boolean {
            if(!value.valid()) return false
            return prefs(context).edit()
                .putString("axleLoad",value.axleLoad?.toString()).putString("hazardous",value.hazardous?.toString())
                .putString("name",value.name).putString("length",value.length?.toString())
                .putString("margin",value.margin.toString())
                .putString("kind",value.kind).putString("height",value.height.toString())
                .putString("width",value.width.toString()).putString("weight",value.weight.toString())
                .putInt("axles",value.axles).putInt("speed",value.speed).putBoolean("avoidDirt",value.avoidDirt).commit()
        }
    }
}
