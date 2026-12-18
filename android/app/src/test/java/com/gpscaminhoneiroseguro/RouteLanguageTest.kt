package com.gpscaminhoneiroseguro

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.util.Locale

class RouteLanguageTest {
    private fun move(label:String,type:Int=26)=JSONObject().put("type",type).put("instruction",label)
    private fun pt(label:String,type:Int=26)=ManeuverText.read(move(label,type),RouteLanguage.PT)

    @Test fun mixedRoundaboutTemplatesKeepExitAndRoadNames() {
        assertEquals("Na rotatória, pegue a 1ª saída para GO-341/BR-359.",
            pt("Enter the roundabout and take the 1ª exit onto GO-341/BR-359."))
        assertEquals("Na rotatória, pegue a 3ª saída para BR-359/GO-341.",
            pt("Enter the roundabout and take the 3ª exit onto BR-359/GO-341."))
        assertEquals("Na rotatória de Rodovia GO-341, pegue a 2ª saída.",
            pt("Enter Rodovia GO-341 and take the 2ª exit."))
        val m=move("Enter the roundabout and take the 1st exit toward Jataí.").put("roundabout_exit_count",3)
        assertEquals("Na rotatória, pegue a 3ª saída em direção a Jataí.",ManeuverText.read(m,RouteLanguage.PT))
        assertEquals("Entre na rotatória.",pt("Enter the roundabout."))
    }

    @Test fun correctsMixedTurnsWithoutRewritingValidDirections() {
        assertEquals("Mantenha-se à direita em direção a GO-174.",pt("Bear à direita toward GO-174.",9))
        assertEquals("Vire à direita em direção a GO-174.",pt("Turn à direita toward GO-174.",10))
        assertEquals("Saia da rotatória para GO-341.",pt("Saia da rotatória para GO-341.",27))
        assertEquals("Vire à esquerda na Rua São Luís.",pt("Vire à esquerda na Rua São Luís.",15))
    }

    @Test fun routingLocaleAndSpeechMatch() {
        val truck=NativeTruckProfile("Bitrem",4.4,2.6,57.0,7,80,true,"",25.0,0.15,false)
        val stops=listOf(TripStop("A",RoadPoint(-19.0,-49.0)),TripStop("B",RoadPoint(-19.5,-49.0)))
        for((tag,expected) in listOf("pt-PT" to "pt-BR","es-AR" to "es-ES","en-GB" to "en-US","fr-CA" to "pt-BR")) {
            val lang=RouteLanguage.from(Locale.forLanguageTag(tag))
            assertEquals(expected,TruckRouting.body(stops,truck,language=lang).getString("language"))
        }
        val original="Enter the roundabout and take the 3rd exit."
        assertEquals(original,ManeuverText.read(move(original),RouteLanguage.EN))
        assertEquals("In 200 meters. $original",RouteLanguage.EN.prompt(200,original))
        assertEquals("En 80 metros. Gire.",RouteLanguage.ES.prompt(80,"Gire."))
    }
}
