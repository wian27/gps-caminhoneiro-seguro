package com.gpscaminhoneiroseguro

import android.content.Context

data class NativeTruckProfile(val kind:String,val height:Double,val width:Double,val weight:Double,
                              val axles:Int,val speed:Int,val avoidDirt:Boolean) {
    fun valid()=kind in TYPES && height in 1.0..6.0 && width in 1.0..4.0 &&
        weight in 1.0..150.0 && axles in 2..15 && speed in 20..120
    companion object {
        val TYPES=listOf("Caminhão rígido","Carreta","Bitrem","Rodotrem","Outro")
        fun load(context:Context):NativeTruckProfile? {
            val p=context.getSharedPreferences("native_truck_profile",Context.MODE_PRIVATE)
            if(!p.contains("kind")) return null
            return NativeTruckProfile(p.getString("kind","")?:"",p.getString("height","")?.toDoubleOrNull()?:Double.NaN,
                p.getString("width","")?.toDoubleOrNull()?:Double.NaN,p.getString("weight","")?.toDoubleOrNull()?:Double.NaN,
                p.getInt("axles",0),p.getInt("speed",0),p.getBoolean("avoidDirt",true)).takeIf { it.valid() }
        }
        fun save(context:Context,value:NativeTruckProfile):Boolean {
            if(!value.valid()) return false
            return context.getSharedPreferences("native_truck_profile",Context.MODE_PRIVATE).edit()
                .putString("kind",value.kind).putString("height",value.height.toString())
                .putString("width",value.width.toString()).putString("weight",value.weight.toString())
                .putInt("axles",value.axles).putInt("speed",value.speed).putBoolean("avoidDirt",value.avoidDirt).commit()
        }
    }
}
