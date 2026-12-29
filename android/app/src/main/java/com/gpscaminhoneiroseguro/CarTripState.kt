package com.gpscaminhoneiroseguro

/** The car display never invents a next turn or a live ETA from a stale or unmatched fix. */
internal enum class CarTripMode { IDLE, PAUSED, LIVE, ARRIVED }

internal fun carTripMode(active:Boolean, gpsUsable:Boolean, estimate:TripEstimate?, panel:TruckPanelData?):CarTripMode =
    when {
        !active -> CarTripMode.IDLE
        estimate?.state==TripEstimate.State.ARRIVED -> CarTripMode.ARRIVED
        gpsUsable && estimate?.state==TripEstimate.State.LIVE &&
            panel!=null && panel.turnMeters.isFinite() && panel.turnMeters>=0 &&
            panel.leftMeters.isFinite() && panel.leftMeters>=0 &&
            panel.seconds.isFinite() && panel.seconds>=0 -> CarTripMode.LIVE
        else -> CarTripMode.PAUSED
    }
