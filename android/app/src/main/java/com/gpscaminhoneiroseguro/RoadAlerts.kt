package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.app.NotificationManager
import android.content.Context
import android.text.format.DateFormat

enum class RoadDelivery(val label:String) {
    VOICE("Só voz"),
    BEEPS("Voz e bipes"),
    BELL("Só no sininho do app"),
    SYSTEM("Voz e notificação do Android");

    companion object {
        fun fromStored(value:String?,previousVoice:Boolean):RoadDelivery =
            entries.firstOrNull { it.name==value } ?: if(previousVoice)VOICE else BELL
    }
}

/** Session only. No tracking history or GPS coordinates are written to storage. */
internal object RoadAlerts {
    data class Entry(val time:Long,val title:String,val text:String)
    private val recent=linkedMapOf<String,Entry>()
    fun record(id:String,title:String,text:String) {
        recent.remove(id)
        recent[id]=Entry(System.currentTimeMillis(),title,text)
        if(recent.size>20)recent.remove(recent.keys.first())
    }
    fun entries()=recent.values.toList().asReversed()
    fun clear()=recent.clear()

    fun show(activity:Activity) {
        val clock=DateFormat.getTimeFormat(activity)
        val message=entries().joinToString("\n\n") {
            "${clock.format(java.util.Date(it.time))}  ·  ${it.title}\n${it.text}"
        }
        AlertDialog.Builder(activity).setTitle("🔔 Avisos da estrada")
            .setMessage(message.ifEmpty {
                "Nenhum aviso nesta sessão. Para guardar até 20 avisos enquanto o GPS estiver ativo, escolha “Só no sininho do app” em Alertas e sons."
            })
            .setPositiveButton("Fechar",null)
            .apply { if(message.isNotEmpty())setNeutralButton("Limpar"){_,_->clear()} }
            .show()
    }

    // Remove alerts left by older builds without touching the GPS service or other channels.
    fun dismissSystem(context:Context) {
        val manager=context.getSystemService(NotificationManager::class.java)
        runCatching {
            manager.activeNotifications.filter {
                it.tag==null && it.id in 5400..105399 &&
                    it.notification.channelId?.startsWith(NavigationLocationService.CHANNEL_ALERTS)==true
            }.forEach { manager.cancel(it.id) }
        }
    }
}
