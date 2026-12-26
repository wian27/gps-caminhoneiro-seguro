package com.gpscaminhoneiroseguro
import org.junit.Assert.*
import org.junit.Test
class NativeCityIndexTest {
    private val cities=listOf(NativeCityIndex.City("1","Paranaíba","MS"),NativeCityIndex.City("2","Paranaiguara","GO"),NativeCityIndex.City("3","São Paulo","SP"),NativeCityIndex.City("4","São Paulo das Missões","RS"))
    @Test fun exactCityBeforeOtherMatches() {
        assertEquals("1",NativeCityIndex.search(cities,"paranaiba").first().code)
        assertEquals("3",NativeCityIndex.search(cities,"sao paulo").first().code)
    }
    @Test fun stateAndAccents() {
        assertEquals(listOf("1"),NativeCityIndex.search(cities,"Paranaíba MS").map { it.code })
        assertEquals(listOf("2"),NativeCityIndex.search(cities,"GO").map { it.code })
    }
    @Test fun consultOnlyAfterExplicitLocalMiss() {
        val q="Empresa de carga"
        assertTrue(NativeCityIndex.shouldConsultPlaces(true,q,0,true))
        assertFalse(NativeCityIndex.shouldConsultPlaces(false,q,0,true))
        assertFalse(NativeCityIndex.shouldConsultPlaces(true,q,1,true))
        assertFalse(NativeCityIndex.shouldConsultPlaces(true,q,0,false))
        assertFalse(NativeCityIndex.shouldConsultPlaces(true,"SP",0,true))
        assertFalse(NativeCityIndex.shouldConsultPlaces(true,"a".repeat(201),0,true))
        assertTrue(NativeCityIndex.matchesPoint(listOf("posto","sao","123"),"Posto São Jorge, Rua X 123"))
        assertFalse(NativeCityIndex.matchesPoint(listOf("posto","abc"),"Posto São Jorge"))
    }
    @Test fun shortQueryReturnsNothing() { assertTrue(NativeCityIndex.search(cities,"s").isEmpty()) }
}
