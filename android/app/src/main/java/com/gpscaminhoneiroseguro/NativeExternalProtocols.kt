package com.gpscaminhoneiroseguro

/** Strict parsers for future user-selected external receivers. No connection or vehicle writes. */
object NativeExternalProtocols {
    data class GnssFix(val lat: Double,val lon: Double,val quality: Int,val satellites: Int,val hdop: Double?)
    fun parseGga(line: String): GnssFix? {
        val s=line.trim()
        val star=s.lastIndexOf('*')
        if (!s.startsWith('$') || star<1 || star!=s.length-3 || s.length>128) return null
        val payload=s.substring(1,star)
        val check=payload.fold(0){ acc,ch -> acc xor ch.code }
        if(s.substring(star+1).toIntOrNull(16)!=check) return null
        val p=payload.split(',')
        if(p.size<9 || p[0].length!=5 || !p[0].endsWith("GGA")) return null
        val q=p[6].toIntOrNull()?.takeIf { it in setOf(1,2,4,5) } ?: return null
        fun coord(raw:String,dir:String,max:Int):Double? {
            val n=raw.toDoubleOrNull()?.takeIf { it.isFinite() && it>=0 } ?: return null
            val deg=(n/100).toInt(); val min=n-deg*100
            if(min !in 0.0..<60.0 || deg>max || (deg==max && min>0)) return null
            val allowed=if(max==90) setOf("N","S") else setOf("E","W")
            if(dir !in allowed) return null
            return (deg+min/60)*(if(dir=="S"||dir=="W") -1 else 1)
        }
        val lat=coord(p[2],p[3],90) ?: return null
        val lon=coord(p[4],p[5],180) ?: return null
        val sat=p[7].toIntOrNull()?.takeIf { it in 1..99 } ?: return null
        return GnssFix(lat,lon,q,sat,p[8].toDoubleOrNull()?.takeIf { it.isFinite() && it>0 })
    }
    data class ObdReading(val name:String,val value:Double,val unit:String)
    /** Parses only explicit OBD-II mode 01 replies, no command transmission. */
    fun parseObd(line:String):ObdReading? {
        val s=line.trim().replace(" ","").uppercase(java.util.Locale.ROOT)
        if(s.length !in 6..8 || !s.matches(Regex("[0-9A-F]+")) || !s.startsWith("41")) return null
        val pid=s.substring(2,4); val a=s.substring(4,6).toInt(16)
        if(pid=="0C" && s.length==8) return ObdReading("rpm",(a*256+s.substring(6,8).toInt(16))/4.0,"rpm")
        if(s.length!=6) return null
        return when(pid) {
            "0D" -> ObdReading("velocidade",a.toDouble(),"km/h")
            "05" -> ObdReading("temperatura_motor",a-40.0,"°C")
            "11" -> ObdReading("acelerador",a*100.0/255,"%")
            else -> null
        }
    }
}
