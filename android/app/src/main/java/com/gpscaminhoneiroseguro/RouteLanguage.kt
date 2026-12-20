package com.gpscaminhoneiroseguro

import org.json.JSONObject
import java.util.Locale

/** Use the same language for the request, the maneuver list and spoken directions. */
internal enum class RouteLanguage(val tag:String) {
    PT("pt-BR"), EN("en-US"), ES("es-ES");

    val locale:Locale=Locale.forLanguageTag(tag)
    fun text(pt:String,en:String,es:String)=when(this) { PT->pt; EN->en; ES->es }
    val myLocation get()=text("Minha localização","My location","Mi ubicación")
    fun prompt(meters:Int,turn:String):String {
        if(meters<1000)return text("Em $meters metros. $turn","In $meters meters. $turn","En $meters metros. $turn")
        val km="%.1f".format(locale,meters/1000.0).removeSuffix(",0").removeSuffix(".0")
        return if(km=="1")text("Em um quilômetro. $turn","In one kilometer. $turn","En un kilómetro. $turn")
        else text("Em $km quilômetros. $turn","In $km kilometers. $turn","En $km kilómetros. $turn")
    }

    companion object {
        fun from(locale:Locale)=when(locale.language) {"en"->EN;"es"->ES;else->PT}
    }
}

/** Some pt-BR templates arrive in English even when the response reports pt-BR. */
internal object ManeuverText {
    private val enter=Regex("""^Enter (.+?) and take the (\d+)(?:ª|a|st|nd|rd|th)? exit(?: (onto|toward|towards) (.+?))?\.?$""",RegexOption.IGNORE_CASE)
    private val turn=Regex("""^(Bear|Turn|Keep|Stay|Make a sharp turn) (à direita|à esquerda|right|left)(?: (toward|towards|onto|on) (.+?))?\.?$""",RegexOption.IGNORE_CASE)
    private val english=Regex("""^(?:Enter|Exit|Take|Head|Drive|Go|Bear|Turn|Keep|Stay|Make|Merge|Proceed|Follow|Use|Your destination|You have arrived)\b|(?:\btowards?\b|\bonto\b|\bthe roundabout\b)""",RegexOption.IGNORE_CASE)

    fun read(move:JSONObject,language:RouteLanguage):String {
        val raw=move.getString("instruction").trim()
        require(raw.isNotBlank() && raw.length<=1500)
        if(language!=RouteLanguage.PT)return raw
        val type=move.optInt("type",0)
        if(type==26 || raw.startsWith("Enter ",true)) {
            val match=enter.matchEntire(raw)
            if(type==26 || match!=null) {
                val number=move.optInt("roundabout_exit_count",0).takeIf { it>0 }
                    ?:match?.groupValues?.get(2)?.toIntOrNull()?.takeIf { it>0 }
                if(match==null && !english.containsMatchIn(raw))return raw
                val name=match?.groupValues?.get(1)?.takeUnless { it.equals("the roundabout",true) }
                val place=if(name==null)"Na rotatória" else "Na rotatória de $name"
                val via=match?.groupValues?.get(4).orEmpty()
                val destination=if(via.isBlank())"" else if(match?.groupValues?.get(3)=="onto")" para $via" else " em direção a $via"
                if(number!=null)return "$place, pegue a ${number}ª saída$destination."
                return "Entre na rotatória$destination."
            }
        }
        turn.matchEntire(raw)?.let { result ->
            val (action,side,preposition,road)=result.destructured
            val lead=when(action.lowercase(Locale.ROOT)) {
                "bear","keep","stay" -> "Mantenha-se"
                "make a sharp turn" -> "Faça uma curva fechada"
                else -> "Vire"
            }
            val direction=if(side.equals("right",true) || side.equals("à direita",true))"à direita" else "à esquerda"
            val suffix=if(road.isBlank())"" else if(preposition.startsWith("toward"))" em direção a $road" else " para $road"
            return "$lead $direction$suffix."
        }
        if(!english.containsMatchIn(raw))return raw
        // Use the verified maneuver type if a server template is untranslated.
        val road=move.optJSONArray("street_names")?.optString(0).orEmpty()
        val via=if(road.isBlank())"" else " para $road"
        return when(type) {
            1,2,3 -> if(road.isBlank())"Inicie o trajeto." else "Inicie o trajeto em $road."
            7,8 -> "Siga em frente$via."
            4 -> "Você chegou ao destino."
            5 -> "Seu destino fica à direita."
            6 -> "Seu destino fica à esquerda."
            9,23 -> "Mantenha-se à direita$via."
            10 -> "Vire à direita$via."
            11 -> "Faça uma curva fechada à direita$via."
            12 -> "Faça o retorno à direita$via."
            13 -> "Faça o retorno à esquerda$via."
            14 -> "Faça uma curva fechada à esquerda$via."
            15 -> "Vire à esquerda$via."
            16,24 -> "Mantenha-se à esquerda$via."
            17 -> "Pegue a rampa$via."
            18 -> "Pegue a rampa à direita$via."
            19 -> "Pegue a rampa à esquerda$via."
            20 -> "Pegue a saída à direita$via."
            21 -> "Pegue a saída à esquerda$via."
            22 -> "Mantenha-se em frente$via."
            25 -> "Entre na via$via."
            27 -> "Saia da rotatória$via."
            28 -> "Embarque na balsa."
            29 -> "Saia da balsa$via."
            37 -> "Entre na via à direita$via."
            38 -> "Entre na via à esquerda$via."
            else -> "Confira o trajeto e a sinalização."
        }
    }
}
