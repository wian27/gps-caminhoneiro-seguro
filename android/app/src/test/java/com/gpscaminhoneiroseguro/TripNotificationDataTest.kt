package com.gpscaminhoneiroseguro

import org.junit.Assert.*
import org.junit.Test

class TripNotificationDataTest {
    private val panel=TruckPanelData(10,500.0,"Vire à direita na BR-163",42000.0,3600.0)
    private fun render(state:TripEstimate.State,maneuver:TruckPanelData?=panel)=TripNotificationData.from(
        TripEstimate(42000.0,3600.0,state),maneuver,"Recalculando rota",5400000L,0L,RouteLanguage.PT)

    @Test fun liveShowsManeuverDistanceRemainingDurationArrivalAndElapsed() {
        val notice=render(TripEstimate.State.LIVE)
        assertEquals("500 m · Vire à direita",notice.title)
        assertTrue(notice.summary.contains("42,0 km"))
        assertTrue(notice.summary.contains("1 h"))
        assertTrue(notice.details.contains("Vire à direita na BR-163"))
        assertTrue(notice.details.contains("Chegada prevista:"))
        assertTrue(notice.details.contains("Viagem: 1h 30min"))
    }

    @Test fun leftTurnUsesConfirmedManeuverType() {
        val notice=render(TripEstimate.State.LIVE,panel.copy(type=15,instruction="Vire à esquerda"))
        assertTrue(notice.title.contains("Vire à esquerda"))
    }

    @Test fun noConfirmedManeuverHidesDirectionAndArrivalEvenWithRecentEstimate() {
        val notice=render(TripEstimate.State.LIVE,null)
        assertTrue(notice.summary.contains("Última estimativa"))
        assertTrue(notice.details.contains("Recalculando rota"))
        assertFalse(notice.details.contains("Chegada prevista:"))
        assertFalse(notice.details.contains("Vire à direita"))
    }

    @Test fun staleEstimateNeverShowsOldManeuver() {
        val notice=render(TripEstimate.State.LAST)
        assertTrue(notice.summary.contains("Última estimativa"))
        assertFalse(notice.details.contains("Vire à direita"))
        assertFalse(notice.details.contains("Chegada prevista:"))
    }

    @Test fun unstartedGuidanceLabelsTotalRatherThanRemaining() {
        val notice=render(TripEstimate.State.TOTAL,null)
        assertTrue(notice.summary.contains("Total da rota"))
    }

    @Test fun arrivalDoesNotRetainDirectionOrRemainingEstimate() {
        val notice=render(TripEstimate.State.ARRIVED)
        assertEquals("Destino alcançado",notice.title)
        assertTrue(notice.details.contains("Viagem: 1h 30min"))
        assertFalse(notice.details.contains("Vire à direita"))
    }
}
