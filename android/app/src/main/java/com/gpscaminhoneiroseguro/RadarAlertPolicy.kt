package com.gpscaminhoneiroseguro

internal object RadarAlertPolicy {
    const val FIRST_WARNING_METERS = 1500
    const val PERSISTENT_SOUND_METERS = 500
    const val MIN_APPROACH_DISTANCE_METERS = 15
    const val SOUND_REPEAT_INTERVAL_MILLIS = 2500L
    fun repeatInterval(distanceMeters:Int):Long=when {
        distanceMeters<=150 -> 1000L
        distanceMeters<=300 -> 1600L
        else -> SOUND_REPEAT_INTERVAL_MILLIS
    }

    fun shouldAnnounceFirstWarning(distanceMeters: Int, previousStage: Int): Boolean =
        distanceMeters <= FIRST_WARNING_METERS && distanceMeters >= MIN_APPROACH_DISTANCE_METERS &&
            previousStage < 0

    fun isPersistentSoundActive(distanceMeters: Int): Boolean =
        distanceMeters <= PERSISTENT_SOUND_METERS && distanceMeters >= MIN_APPROACH_DISTANCE_METERS

    fun shouldPlayPersistentSound(distanceMeters: Int, nowMillis: Long, lastPlayedAtMillis: Long?): Boolean {
        if (!isPersistentSoundActive(distanceMeters)) return false
        if (lastPlayedAtMillis == null) return true
        return nowMillis >= lastPlayedAtMillis &&
            nowMillis - lastPlayedAtMillis >= repeatInterval(distanceMeters)
    }

    fun radarVoiceMessage(referenceLimitKmh: Int?, currentSpeedKmh: Int?, distanceMeters: Int = FIRST_WARNING_METERS): String {
        val limitText = referenceLimitKmh?.let {
            "Velocidade de referência: $it quilômetros por hora."
        } ?: "O limite informado para este radar não está disponível."
        val currentSpeedText = if (referenceLimitKmh != null && currentSpeedKmh != null &&
            currentSpeedKmh > referenceLimitKmh) {
            " Velocidade atual: $currentSpeedKmh quilômetros por hora. Reduza a velocidade."
        } else ""
        val distanceText = if (distanceMeters == FIRST_WARNING_METERS) "1.500" else distanceMeters.toString()
        return "Radar a aproximadamente $distanceText metros. $limitText$currentSpeedText"
    }
}
