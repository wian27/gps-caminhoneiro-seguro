package com.gpscaminhoneiroseguro

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth

data class NativeTruckProfile(
    val kind:String, val height:Double, val width:Double, val weight:Double,
    val axles:Int, val speed:Int, val avoidDirt:Boolean,
    val name:String="", val length:Double?=null, val margin:Double=0.15,
    val hazardous:Boolean?=null, val turnRadius:Double?=null
) {
    fun invalidField():String?=when {
        kind !in TYPES -> "kind"
        name.length>80 -> "name"
        height !in 1.0..6.0 -> "height"
        width !in 1.0..4.0 -> "width"
        length!=null && !(length>0 && length<=40) -> "length"
        turnRadius!=null && !(turnRadius.isFinite() && turnRadius>width/2 && turnRadius<=1000) -> "radius"
        margin !in 0.0..2.0 -> "margin"
        weight !in 1.0..150.0 -> "weight"
        axles !in 2..15 -> "axles"
        speed !in 1..200 -> "speed"
        else -> null
    }
    fun valid()=invalidField()==null
    fun validationProblem():String?=when(invalidField()) {
        "kind" -> "Escolha o tipo de caminhão."
        "name" -> "O nome deve ter até 80 caracteres."
        "height" -> "Informe a altura em metros, entre 1 e 6."
        "width" -> "Informe a largura em metros, entre 1 e 4."
        "length" -> "Informe o comprimento total em metros, até 40."
        "radius" -> "Confira o raio de giro ou deixe em branco."
        "margin" -> "Informe a margem entre 0 e 2 metros."
        "weight" -> "Confira o PBTC: 74 t = 74000 kg. Escolha a unidade correta."
        "axles" -> "Informe de 2 a 15 eixos."
        "speed" -> "Informe o limite de referência entre 1 e 200 km/h."
        else -> null
    }

    // The total is an upper bound, never an estimate of the load on a specific axle.
    fun coversAxleLimit(limit:Double)=limit.isFinite() && limit>=weight

    val routingHeight get()=java.math.BigDecimal.valueOf(height)
        .add(java.math.BigDecimal.valueOf(maxOf(margin,0.10))).toDouble()

    fun routingProblem():String?=when {
        webType.isEmpty() -> "Escolha caminhão rígido, carreta, bitrem ou rodotrem."
        !valid() -> validationProblem()
        length==null || length<width -> "Informe o comprimento total do conjunto."
        hazardous==null -> "Informe se transporta carga perigosa."
        weight>100.0 || speed !in 10..140 -> "Este motor aceita até 100 t e velocidade de 10 a 140 km/h. Não diminua o peso para calcular."
        else -> null
    }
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
                p.getString("hazardous",null)?.toBooleanStrictOrNull(),
                p.getString("turnRadius",null)?.toDoubleOrNull()).takeIf { it.valid() }
        }
        fun save(context:Context,value:NativeTruckProfile):Boolean {
            if(!value.valid()) return false
            return prefs(context).edit()
                .putString("turnRadius",value.turnRadius?.toString())
                .remove("axleLoad").putString("hazardous",value.hazardous?.toString())
                .putString("name",value.name).putString("length",value.length?.toString())
                .putString("margin",value.margin.toString())
                .putString("kind",value.kind).putString("height",value.height.toString())
                .putString("width",value.width.toString()).putString("weight",value.weight.toString())
                .putInt("axles",value.axles).putInt("speed",value.speed).putBoolean("avoidDirt",value.avoidDirt).commit()
        }
    }
}

/** Unit selection is explicit. A possible kg entry in the tonne field is only a suggestion. */
internal object PbtcInput {
    data class Result(val tonnes:Double?=null,val suggestedKg:Double?=null,val error:String?=null)
    fun parse(raw:String,kg:Boolean):Result {
        val n=raw.trim().replace(',','.').toDoubleOrNull()
        if(n==null || !n.isFinite() || n<=0)return Result(error="Informe o PBTC real.")
        val tonnes=if(kg)n/1000 else n
        if(tonnes in 1.0..100.0)return Result(tonnes=tonnes)
        if(!kg && n in 1000.0..100000.0)return Result(suggestedKg=n/1000)
        if(tonnes<1)return Result(error="Confira a unidade. Para kg, digite sem separador de milhar (ex.: 74000).")
        return Result(error="O motor aceita até 100 t. Não reduza o peso real para calcular.")
    }
}
