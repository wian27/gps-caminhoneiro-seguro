package com.gpscaminhoneiroseguro

/** Discard geocoder suggestions that contradict an explicitly supplied municipality/UF.
 * Never guess a unique destination when genuinely ambiguous. */
internal object AddressDestinationFilter {
    private val states="AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ")
    private val statePattern=Regex(
        "(?i)(?:[,\\-]\\s*|\\s+)("+states.joinToString("|")+")(?=\\s*(?:[,\\-]|[0-9]{5}|brasil\\b|brazil\\b|$))")
    private val connectors=setOf("de","da","do","das","dos","e")
    private fun aliases(city:NativeCityIndex.City):Set<String> {
        val words=city.normalizedName.split(" ").filterNot { it in connectors }
        // Accept common municipality abbreviations, e.g. S. J. Rio Preto - SP.
        return buildSet {
            add(city.normalizedName)
            if(words.size>=3) {
                add(words.joinToString(" "))
                for(n in 1..minOf(2,words.size-2))
                    add((words.take(n).map { it.take(1) }+words.drop(n)).joinToString(" "))
            }
        }
    }
    private fun containsPhrase(haystack:String,phrase:String)=" $haystack ".contains(" $phrase ")

    fun scope(query:String,cities:List<NativeCityIndex.City>):Pair<String?,NativeCityIndex.City?> {
        val uf=statePattern.findAll(query).lastOrNull()?.groupValues?.get(1)?.uppercase(java.util.Locale.ROOT)
        val normalized=NativeCityIndex.normalize(query)
        val fields=query.split(',','-').map(NativeCityIndex::normalize).filter { it.isNotBlank() }
        val matches=cities.asSequence().filter { uf==null || it.uf==uf }.mapNotNull { city ->
            val match=aliases(city).filter { alias ->
                if(uf!=null)containsPhrase(normalized,"$alias ${uf.lowercase(java.util.Locale.ROOT)}")
                else alias==city.normalizedName && fields.drop(1).contains(alias)
            }.maxByOrNull { it.length }
            match?.let { city to it.length }
        }.toList()
        val best=matches.maxOfOrNull { it.second }
        return uf to matches.filter { it.second==best }.singleOrNull()?.first
    }

    fun filter(query:String,cities:List<NativeCityIndex.City>,places:List<ImportedPlace>):List<ImportedPlace> {
        val (uf,city)=scope(query,cities)
        val scoped=places.filter { (uf==null || it.city.uf==uf) && (city==null || it.city.code==city.code) }
        if(scoped.size<=1)return scoped
        // Narrow only when both the street and house number agree, not just
        // the number. A different street with the same number is not evidence.
        val house=Regex(",\\s*([0-9]{1,5})(?=\\s*(?:[,\\-]|$))").find(query)
        if(city!=null && house!=null) {
            val number=house.groupValues[1]
            val street=NativeCityIndex.normalize(query.substring(0,house.range.first))
                .split(" ").filter { it.length>=3 && it !in setOf("rua","avenida","rodovia","estrada","travessa","alameda","doutor","marginal") }
            if(street.size>=2) {
                val matching=scoped.filter { place ->
                    val hint=place.hint?.let(NativeCityIndex::normalize).orEmpty()
                    containsPhrase(hint,number) && street.all { containsPhrase(hint,it) }
                }
                if(matching.isNotEmpty())return matching
            }
        }
        return scoped
    }
}
