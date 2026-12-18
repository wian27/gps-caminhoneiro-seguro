package com.gpscaminhoneiroseguro

import kotlinx.coroutines.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class PointInterpreterTest {
    private fun response(type:String,vararg data:Pair<String,Any>):String {
        val obj=JSONObject().put("type",type)
        for(key in PointInterpreter.literals.keys)obj.put(key,"")
        data.forEach { (k,v)->obj.put(k,v) }
        return obj.toString()
    }
    @Test fun optionalProviderIsNeverCalledInLocalMode()=runBlocking {
        var calls=0
        val ai=PointInterpreter({ calls++;response("radar") })
        assertEquals(60,ai.interpret("radar de sessenta",false).command?.speed)
        assertNull(ai.interpret("tem água cobrindo o asfalto",false).command)
        assertEquals(0,calls)
    }
    @Test fun naturalRequestPreservesExactSpellingAndOnlySendsTheCommand()=runBlocking {
        val raw="OK, Águia Azul! Tem um lugar que conserta pneus, Pneus Sul, na BR-277 km 40 em São José PR"
        val request=PointCommand.rawAfterWake(raw,"Águia Azul")!!
        var sent=""
        val ai=PointInterpreter({ sent=it;response("tire_shop","name" to "Pneus Sul","road_name" to "BR-277",
            "km" to "40","city" to "São José","state_code" to "PR") })
        assertNull(PointCommand.parse(request))
        val draft=ai.interpret(request,true).command!!
        assertEquals("tire_shop",draft.type)
        assertEquals("Pneus Sul",draft.details["name"])
        assertEquals("São José",draft.details["city"])
        assertEquals("40",draft.details["km"])
        assertEquals(raw.substringAfter("! "),sent)
        assertNull(PointCommand.rawAfterWake(raw,"Águia Verde"))
    }
    @Test fun informalAlertStaysCommunityOnly()=runBlocking {
        val ai=PointInterpreter({ response("veiculo_parado") })
        val answer=ai.interpret("Tem uma carreta quebrada no acostamento",true)
        assertEquals("veiculo_parado",answer.command?.communityKind)
        assertTrue(answer.command!!.reportOnly)
        val radar=PointInterpreter({response("radar")}).interpret("Avise a comunidade do radar de 60",true).command!!
        assertTrue(radar.reportOnly)
        assertEquals(60,radar.speed)
    }
    @Test fun neverDerivesTrafficLimitsFromGeneratedFields() {
        assertNull(PointInterpreter.decode(response("viaduto","height" to 5.4),"viaduto"))
        assertNull(PointInterpreter.decode(response("radar","speed_limit_kmh" to 120),"radar de 60"))
        assertEquals(4.3,PointInterpreter.decode(response("viaduto"),"Viaduto de 4,30 m")?.height)
        assertNull(PointInterpreter.decode(response("radar"),"Radar sem limite informado")!!.speed)
        assertNull(PointInterpreter.decode(response("radar","km" to "27"),"Radar na BR-277 km 270"))
    }
    @Test fun invalidOrRefusedResponsesNeverTriggerLocalDraft()=runBlocking {
        val denied=listOf("", "[]", "{}", "null", response("indefinido"),response("admin_users"),
            response("radar","cidade" to "Maringá"),response("radar","city" to "Curitiba"),
            response("radar","state_code" to "XX"),response("radar","name" to 123),
            response("radar","role" to "master"),response("radar","location" to "-23,-46"),
            response("radar")+" trailing",response("toll"))
        for(raw in denied)assertNull(raw,PointInterpreter({raw}).interpret("Radar de 60",true).command)
    }
    @Test fun negativeAmbiguousAndSensitiveRequestsNeverLeaveDevice()=runBlocking {
        var calls=0
        val ai=PointInterpreter({calls++;response("radar")})
        for(text in listOf("Não registrar radar","Cancele o pedido","Lombada e radar","Radar na placa ABC1D23",
            "Radar meuemail@empresa.org","Radar em -23.12345, -46.33333","Radar 11999999999","x".repeat(241))) {
            assertNull(text,ai.interpret(text,true).command)
        }
        assertEquals(0,calls)
    }
    @Test fun timeoutOrTransportFailureUsesLocalCommand()=runBlocking {
        val failure=PointInterpreter({throw java.io.IOException()})
        val timeout=PointInterpreter({ delay(30000);response("toll") },20)
        for(ai in listOf(failure,timeout)) {
            val result=ai.interpret("Lombada",true)
            assertEquals("speed_bump",result.command?.type)
            assertTrue(result.message!!.contains("local"))
        }
    }
    @Test fun cancellationIsNotAFallback()=runBlocking {
        val waiting=CompletableDeferred<Unit>()
        val ai=PointInterpreter({waiting.complete(Unit);awaitCancellation()})
        var returned=false
        val job=launch { ai.interpret("Lombada",true);returned=true }
        waiting.await()
        job.cancelAndJoin()
        assertFalse(returned)
    }
}
