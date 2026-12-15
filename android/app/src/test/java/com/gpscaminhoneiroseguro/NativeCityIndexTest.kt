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
    @Test fun shortQueryReturnsNothing() { assertTrue(NativeCityIndex.search(cities,"s").isEmpty()) }
}
