package com.gpscaminhoneiroseguro

import android.app.Activity
import android.widget.*
import com.google.firebase.firestore.*

/** Explicit import & publish. Offline edits stay on this device until confirmed. */
internal class NativeProfileSync(
    private val screen:Activity, root:LinearLayout,
    private val show:(Map<String,Any>)->Unit, private val save:()->NativeTruckProfile?
) {
    private val uid=NativeTruckProfile.uid(screen)
    private val status=TextView(screen)
    private val download=Button(screen).apply { text="Carregar perfil da web" }
    private val publish=Button(screen).apply { text="Salvar no aparelho e na web";tone(ActionTone.SAVE) }
    private fun current()=!screen.isFinishing && !screen.isDestroyed && uid==NativeTruckProfile.uid(screen)
    private fun busy(value:Boolean,message:String) {
        status.text=message
        download.isEnabled=!value
        publish.isEnabled=!value
    }
    init {
        root.addView(status)
        if(uid==null) status.text="Entre em Meu perfil para sincronizar com a web. Sem conta, o perfil fica neste aparelho."
        else {
            root.addView(download)
            root.addView(publish)
            status.text="Use a mesma conta da web. Média de viagem e preferência de piso ficam neste aparelho."
            download.setOnClickListener { fetch(null) }
            publish.setOnClickListener {
                if(current()) save()?.let { profile ->
                    if(profile.axles>9) status.text="Salvo no aparelho. A web aceita de 2 a 9 eixos."
                    else fetch(profile)
                }
            }
        }
    }
    private fun fetch(profile:NativeTruckProfile?) {
        if(!current() || uid==null)return
        val db=FirebaseFirestore.getInstance()
        val ref=db.collection("vehicle_profiles").document(uid)
        busy(true,"Consultando perfil…")
        ref.get(Source.SERVER).addOnCompleteListener { task ->
            if(!current())return@addOnCompleteListener
            if(!task.isSuccessful) {
                busy(false,"Sem acesso ao servidor. O perfil local continua disponível.")
                return@addOnCompleteListener
            }
            val old=task.result.data.orEmpty()
            val exists=old.containsKey("height_m")
            if(profile==null && !exists) {
                busy(false,"Esta conta ainda não possui um caminhão salvo na web.")
                return@addOnCompleteListener
            }
            busy(false,"")
            val summary=if(exists) "Na web: ${old["name"].orEmptyName()} • ${old["height_m"]} m • ${old["axles"]?:"?"} eixos.\n" else ""
            ActionDialog(screen,ActionTone.SAVE).setTitle(if(profile==null)"Carregar da web?" else "Atualizar na web?")
                .setMessage(summary+if(profile==null)"Os campos do formulário serão substituídos. Confira e salve no aparelho."
                    else "Enviar ${profile.name.orEmptyName()} • ${profile.height} m • ${profile.axles} eixos? Isso atualiza os dados do veículo nesta conta.")
                .setNegativeButton("Cancelar",null)
                .setPositiveButton("Confirmar"){_,_->
                    if(!current())return@setPositiveButton
                    if(profile==null) {
                        show(old)
                        status.text="Confira os valores, complete os campos em branco e salve no aparelho."
                    } else {
                        busy(true,"Sincronizando…")
                        val patch=profile.sharedFields().toMutableMap()
                        patch["updated_at"]=FieldValue.serverTimestamp()
                        if(profile.length==null && old.containsKey("length_m")) patch["length_m"]=FieldValue.delete()
                        db.runTransaction { tx ->
                            val latest=tx.get(ref).data.orEmpty()
                            if(patch.keys.any { latest[it]!=old[it] }) false
                            else { tx.set(ref,patch,SetOptions.merge()); true }
                        }.addOnCompleteListener { result ->
                            if(current())busy(false,when {
                                !result.isSuccessful -> "Salvo no aparelho. Falha ao sincronizar. Confira a conexão."
                                !result.result -> "O perfil mudou na web. Recarregue antes de enviar."
                                else -> "Perfil sincronizado. Reinicie o monitoramento para aplicar."
                            })
                        }
                    }
                }.show()
        }
    }
    private fun Any?.orEmptyName()=(this as? String)?.takeIf { it.isNotBlank() }?:"Caminhão"
}
