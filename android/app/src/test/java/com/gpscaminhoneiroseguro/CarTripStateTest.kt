package com.gpscaminhoneiroseguro

import org.junit.Assert.assertEquals
import org.junit.Test

class CarTripStateTest {
    private val panel=TruckPanelData(10,500.0,"Vire à direita",1200.0,90.0)
    private val live=TripEstimate(1200.0,90.0,TripEstimate.State.LIVE)

    @Test fun noSession() = assertEquals(CarTripMode.IDLE,carTripMode(false,true,live,panel))
    @Test fun timelyConfirmedGuidance() = assertEquals(CarTripMode.LIVE,carTripMode(true,true,live,panel))
    @Test fun noRecentGps() = assertEquals(CarTripMode.PAUSED,carTripMode(true,false,live,panel))
    @Test fun noMatchedManeuver() = assertEquals(CarTripMode.PAUSED,carTripMode(true,true,live,null))
    @Test fun staleEstimate() = assertEquals(CarTripMode.PAUSED,
        carTripMode(true,true,live.copy(state=TripEstimate.State.LAST),panel))
    @Test fun arrival() = assertEquals(CarTripMode.ARRIVED,
        carTripMode(true,false,TripEstimate(0.0,0.0,TripEstimate.State.ARRIVED),null))
    @Test fun nationwideFuelCatalogIncluded() =
        org.junit.Assert.assertTrue(RoadCatalog.sources.getValue("anp").contains("postos-anp-br-adicionais"))
    @Test fun invalidEstimate() = assertEquals(CarTripMode.PAUSED,
        carTripMode(true,true,live,panel.copy(turnMeters=Double.NaN)))
}
