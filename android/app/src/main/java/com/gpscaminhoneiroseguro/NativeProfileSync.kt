package com.gpscaminhoneiroseguro

import android.app.Activity
import android.view.View
import android.widget.*
import com.google.firebase.firestore.*

/** Every request is bound to the user who opened its confirmation. */
internal class NativeProfileSync(
    private val screen:Activity, root:LinearLayout,
    private val show:(Map<String,Any>)->Unit, private val save:()->NativeTruckProfile?,
    private val requireLogin:()->Unit
) {
    private var uid=NativeTruckProfile.uid(screen)
    private val status=TextView(screen).apply {
        textSize=15f
        accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
        val d=(resources.displayMetrics.density*10).toInt()
        setPadding(d,d,d,d)
    }
    private val download=Button(screen).apply { text="Carregar perfil da web";isAllCaps=false }
    private val publish=Button(screen).apply { text="Salvar no aparelho e na web";tone(ActionTone.SAVE) }
    private fun current(owner:String)=!screen.isFinishing && !screen.isDestroyed &&
        owner==uid && owner==NativeTruckProfile.uid(screen)
    private fun busy(value:Boolean,message:String,error:Boolean=false) {
        status.text=message
        status.setTextColor(if(error)screen.gpsColors.danger else screen.gpsColors.accent)
        download.isEnabled=!value
        publish.isEnabled=!value
    }
    fun bind() {
        uid=NativeTruckProfile.uid(screen)
        if(uid==null)busy(false,"Perfil local disponível. Faça login para sincronizar com a web.",true)
        else busy(false,"Use a mesma conta da web. Raio de giro, média de viagem, tipo de carga e preferência de piso ficam neste aparelho.")
    }
    init {
        root.addView(status)
        root.addView(download)
        root.addView(publish)
        bind()
        download.setOnClickListener {
            val owner=uid
            if(owner==null || !current(owner))requireLogin() else fetch(owner,null)
        }
        publish.setOnClickListener {
            val owner=uid
            if(owner==null || !current(owner))requireLogin()
            else save()?.let { profile ->
                if(profile.axles>9)busy(false,"Salvo no aparelho. O formulário da web aceita de 2 a 9 eixos.",true)
                else fetch(owner,profile)
            }
        }
    }
    private fun code(error:Exception?)=generateSequence(error as Throwable?) { it.cause }
        .filterIsInstance<FirebaseFirestoreException>().firstOrNull()?.code?.name

    private fun fetch(owner:String,profile:NativeTruckProfile?) {
        if(!current(owner))return
        val ref=FirebaseFirestore.getInstance().collection("vehicle_profiles").document(owner)
        busy(true,"Consultando perfil…")
        ref.get(Source.SERVER).addOnCompleteListener { task ->
            if(!current(owner))return@addOnCompleteListener
            val local=if(profile==null)"" else "Salvo no aparelho. "
            if(!task.isSuccessful) {
                busy(false,local+VehicleSync.failure(code(task.exception)),true)
                return@addOnCompleteListener
            }
            val old=task.result.data.orEmpty()
            val exists=VehicleSync.hasTruck(old)
            if(profile==null && !exists) {
                busy(false,"Esta conta ainda não possui um caminhão salvo na web.")
                return@addOnCompleteListener
            }
            if(profile!=null && VehicleSync.same(old,profile.sharedFields())) {
                busy(false,"Salvo no aparelho. O veículo já está atualizado na web.")
                return@addOnCompleteListener
            }
            busy(false,local)
            val summary=if(exists)"Na web • ${old["name"].orEmptyName()} • ${old["height_m"]?:"?"} m • ${old["axles"]?:"?"} eixos.\n\n" else ""
            ActionDialog(screen,ActionTone.SAVE).setTitle(if(profile==null)"Carregar da web?" else "Salvar na web?")
                .setMessage(summary+if(profile==null)"Os campos serão substituídos. Confira o tipo de carga e preencha o raio de giro opcional de novo antes de salvar."
                    else "Enviar ${profile.name.orEmptyName()} • ${profile.height} m • ${profile.axles} eixos para esta conta?")
                .setNegativeButton("Cancelar",null)
                .setPositiveButton("Confirmar"){_,_->
                    if(!current(owner))return@setPositiveButton
                    if(profile==null) {
                        show(old)
                        busy(false,"Perfil carregado. Confira os dados e salve no aparelho.")
                    } else send(owner,profile,old,false)
                }.show()
        }
    }
    private fun send(owner:String,profile:NativeTruckProfile,old:Map<String,Any>,reconfirm:Boolean) {
        if(!current(owner))return
        val db=FirebaseFirestore.getInstance()
        val ref=db.collection("vehicle_profiles").document(owner)
        val fields=profile.sharedFields()
        val patch=fields.toMutableMap()
        patch["updated_at"]=FieldValue.serverTimestamp()
        if(profile.length==null && old.containsKey("length_m"))patch["length_m"]=FieldValue.delete()
        if(reconfirm)patch["whatsapp_preference_updated_at"]=FieldValue.serverTimestamp()
        busy(true,"Sincronizando com a web…")
        db.runTransaction { tx ->
            if(NativeTruckProfile.uid(screen)!=owner)throw FirebaseFirestoreException("Sessão alterada",FirebaseFirestoreException.Code.UNAUTHENTICATED)
            val latest=tx.get(ref).data.orEmpty()
            if(!VehicleSync.same(latest,old,reconfirm))false
            else { tx.set(ref,patch,SetOptions.merge());true }
        }.addOnCompleteListener { result->
            if(!current(owner))return@addOnCompleteListener
            val reason=code(result.exception)
            when {
                !result.isSuccessful -> {
                    busy(false,"Salvo apenas no aparelho. "+VehicleSync.failure(reason),true)
                    // Earlier server rules validate both timestamps whenever either setting changes.
                    // Only refresh the preference timestamp with the owner's express confirmation.
                    if(!reconfirm && reason=="PERMISSION_DENIED" && VehicleSync.canReconfirm(old)) {
                        val state=if(old["whatsapp_police_alerts_opt_in"]==true)"ativada" else "desativada"
                        ActionDialog(screen,ActionTone.SAVE).setTitle("Confirmar preferência e tentar de novo?")
                            .setMessage("A web recusou o envio. Versões anteriores podem exigir uma nova confirmação do WhatsApp. Sua preferência continuará $state. Só a data da confirmação e o veículo serão atualizados.")
                            .setNegativeButton("Cancelar",null)
                            .setPositiveButton("Confirmar"){_,_-> send(owner,profile,old,true) }.show()
                    }
                }
                !result.result -> busy(false,"O perfil mudou na web. Recarregue antes de enviar.",true)
                else -> {
                    busy(true,"Conferindo os dados gravados…")
                    ref.get(Source.SERVER).addOnCompleteListener verify@{ check->
                        if(!current(owner))return@verify
                        when {
                            !check.isSuccessful -> busy(false,"Envio aceito, mas não foi possível conferir a cópia da web. Carregue novamente.",true)
                            !VehicleSync.same(fields,check.result.data.orEmpty()) -> busy(false,"Os valores na web mudaram. Carregue e confira o perfil.",true)
                            else -> busy(false,"Veículo salvo no aparelho e confirmado na web. Se a página já estiver aberta, recarregue-a.")
                        }
                    }
                }
            }
        }
    }
    private fun Any?.orEmptyName()=(this as? String)?.takeIf { it.isNotBlank() }?:"Caminhão"
}
