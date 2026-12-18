package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import androidx.core.content.edit

/** Dismissing the invitation never bypasses the truck checks in the route planner. */
internal object TruckSetup {
    fun offer(screen:Activity,profile:NativeTruckProfile?,configure:()->Unit):AlertDialog? {
        if(profile!=null && profile.routingProblem()==null)return null
        val owner=NativeTruckProfile.uid(screen)
        val prefs=NativeTruckProfile.local(screen,"truck_setup")
        if(prefs.getBoolean("offered",false))return null
        fun acknowledge()=prefs.edit { putBoolean("offered",true) }
        return AlertDialog.Builder(screen)
            .setTitle(R.string.truck_settings)
            .setMessage(R.string.truck_setup_intro)
            .setPositiveButton(R.string.truck_setup_now){_,_->
                if(owner==NativeTruckProfile.uid(screen)) {
                    acknowledge()
                    configure()
                }
            }
            .setNegativeButton(R.string.truck_setup_later){_,_->acknowledge()}
            .setOnCancelListener { acknowledge() }
            .show()
    }
}
