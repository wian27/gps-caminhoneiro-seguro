package com.gpscaminhoneiroseguro

import android.content.Context
import android.location.Address
import android.location.Geocoder
import android.os.Build
import kotlinx.coroutines.*
import java.util.Locale
import kotlin.coroutines.resume

internal data class ImportedPlace(val city:NativeCityIndex.City,val point:RoadPoint?,val hint:String?=null) {
    fun summary()=listOfNotNull(city.toString(),hint?.takeIf { it.isNotBlank() && it!=city.toString() },
        point?.let(SharedTripDraft::text)?:"Referência do município (aproximada)").joinToString("\n")
}

/** Address lookup suggests candidates only. The trip always requires user confirmation. */
internal object ExternalTripLookup {
    suspend fun candidates(context:Context,cities:List<NativeCityIndex.City>,target:SharedTarget):List<ImportedPlace> {
        suspend fun locate(p:RoadPoint,hint:String?=null):ImportedPlace? = withContext(Dispatchers.IO) {
            val municipality=runCatching { PointAutofill.municipality(context,p) }.getOrNull()?:return@withContext null
            val city=cities.singleOrNull { it.uf==municipality.uf && it.normalizedName==NativeCityIndex.normalize(municipality.city) }
                ?:return@withContext null
            ImportedPlace(city,p,hint)
        }
        return when(target) {
            is SharedTarget.Coordinates -> listOfNotNull(locate(target.point))
            is SharedTarget.Address -> {
                val normalized=NativeCityIndex.normalize(target.query).removeSuffix(" brasil").removeSuffix(" brazil")
                val exact=cities.filter { it.normalizedName==normalized || it.normalizedLabel==normalized }
                if(exact.isNotEmpty())return exact.take(15).map { ImportedPlace(it,null) }
                val addresses=try { geocode(context,target.query) }
                    catch(e:CancellationException){throw e}
                    catch(_:Exception){emptyList()}
                val results=mutableListOf<ImportedPlace>()
                for(address in addresses) {
                    if(!address.countryCode.equals("BR",true) || !address.hasLatitude() || !address.hasLongitude())continue
                    val lat=address.latitude;val lon=address.longitude
                    if(lat !in -34.0..6.0 || lon !in -74.0..-28.0)continue
                    val p=RoadPoint(lat,lon)
                    if(results.any { it.point?.metersTo(p)?.let { distance->distance<10.0 }==true })continue
                    val label=address.getAddressLine(0)?.replace(Regex("[\\r\\n]")," ")?.take(220)
                    locate(p,label)?.let(results::add)
                }
                withContext(Dispatchers.Default) { AddressDestinationFilter.filter(target.query,cities,results) }
            }
        }
    }

    @Suppress("DEPRECATION")
    private suspend fun geocode(context:Context,query:String):List<Address> {
        if(!Geocoder.isPresent())return emptyList()
        val coder=Geocoder(context,Locale.forLanguageTag("pt-BR"))
        return withTimeoutOrNull(15000L) {
            if(Build.VERSION.SDK_INT>=33) {
                suspendCancellableCoroutine<List<Address>> { continuation ->
                    coder.getFromLocationName(query,5,-34.0,-74.0,6.0,-28.0,
                        object:Geocoder.GeocodeListener {
                            override fun onGeocode(addresses:MutableList<Address>) {
                                if(continuation.isActive)continuation.resume(addresses)
                            }
                            override fun onError(errorMessage:String?) {
                                if(continuation.isActive)continuation.resume(emptyList())
                            }
                        })
                }
            } else withContext(Dispatchers.IO) {
                coder.getFromLocationName(query,5,-34.0,-74.0,6.0,-28.0).orEmpty()
            }
        }.orEmpty()
    }
}
