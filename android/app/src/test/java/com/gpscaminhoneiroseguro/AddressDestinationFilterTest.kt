package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class AddressDestinationFilterTest {
    private val rio=NativeCityIndex.City("3549805","São José do Rio Preto","SP")
    private val panama=NativeCityIndex.City("5216007","Panamá","GO")
    private val otherSp=NativeCityIndex.City("3550308","São Paulo","SP")
    private val cities=listOf(rio,panama,otherSp)
    private val right=ImportedPlace(rio,RoadPoint(-20.8222999,-49.3571914),"Avenida Marginal Lineu Alcântara Gil, 5351, São José do Rio Preto - SP")
    private val wrong=ImportedPlace(panama,RoadPoint(-18.1830335,-49.2906189),"BR-153, Brasil")
    private val wrongSp=ImportedPlace(otherSp,RoadPoint(-23.5,-46.6),"Avenida Lineu Alcântara Gil, 5351, São Paulo - SP")

    @Test fun fullAddressRejectsSameHighwayInAnotherState() {
        val query="Av Dr Lineu De Alcântara Gil, 5351 - Parque Industrial Campo Verde - São José do Rio Preto - SP, Brasil"
        assertEquals(listOf(right),AddressDestinationFilter.filter(query,cities,listOf(wrong,right,wrongSp)))
        assertTrue(AddressDestinationFilter.filter(query,cities,listOf(wrong,wrongSp)).isEmpty())
    }
    @Test fun whatsappAbbreviatedMunicipality() {
        val query="Av Dr Lineu De Alcântara Gil, 5351 - Parque Industrial Campo Verde Cep 15076-090 - Marginal da BR 153 - S. J. Rio Preto - SP"
        assertEquals("SP" to rio,AddressDestinationFilter.scope(query,cities))
        assertEquals(listOf(right),AddressDestinationFilter.filter(query,cities,listOf(wrongSp,wrong,right)))
    }
    @Test fun ambiguousAddressWithoutMunicipalityIsNotGuessed() {
        assertEquals(listOf(right,wrong),AddressDestinationFilter.filter("BR-153, Brasil",cities,listOf(right,wrong)))
    }
    @Test fun matchingStreetAndNumberNarrowSuggestionsInSameCity() {
        val wrongStreet=right.copy(hint="Rua Outra Silva, 5351, São José do Rio Preto - SP")
        assertEquals(listOf(right),AddressDestinationFilter.filter(
            "Av Lineu Alcântara Gil, 5351, São José do Rio Preto - SP",cities,listOf(wrongStreet,right)))
    }
    @Test fun noReliableHouseMatchPreservesAmbiguity() {
        val other=right.copy(hint="Avenida Marginal Lineu Alcântara Gil, 5300, São José do Rio Preto - SP")
        assertEquals(listOf(right,other),AddressDestinationFilter.filter(
            "Av Lineu Alcântara Gil, 5400, São José do Rio Preto - SP",cities,listOf(right,other)))
    }
}
