package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.text.InputType
import android.widget.*
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.*

/** A Master action always targets the document shown on the map, never a coordinate lookup. */
internal class MasterEditor(private val screen:Activity,private val owner:()->String?,private val refresh:()->Unit,private val removed:(RoadRecord)->Unit={}) {
    private var form:AlertDialog?=null
    private var review:AlertDialog?=null
    private var writing=false
    private fun toast(text:String)=Toast.makeText(screen,text,Toast.LENGTH_LONG).show()
    fun close() {
        form?.dismiss()
        review?.dismiss()
        form=null
        review=null
    }

    fun open(record:RoadRecord,delete:Boolean) {
        val uid=owner()?:return
        if(writing || record.target==null)return
        close()
        val change=MasterChange(record)
        if(delete)return confirm(uid,change,null)
        val body=LinearLayout(screen).apply {
            orientation=LinearLayout.VERTICAL
            val pad=(20*resources.displayMetrics.density).toInt()
            setPadding(pad,pad/2,pad,pad/2)
        }
        val readers=linkedMapOf<String,()->String>()
        for((k,v) in change.fields) {
            val label=when(k) {
                "latitude"->"Latitude"
                "longitude"->"Longitude"
                else ->AdminPoint.labels.getValue(k)
            }
            body.addView(TextView(screen).apply { text=label })
            if(k=="restricted_vehicle_type" && v in AdminPoint.vehicles) {
                val spinner=Spinner(screen).apply {
                    adapter=ArrayAdapter(screen,android.R.layout.simple_spinner_dropdown_item,AdminPoint.vehicles.values.toList())
                    setSelection(AdminPoint.vehicles.keys.indexOf(v))
                }
                body.addView(spinner)
                readers[k]={AdminPoint.vehicles.keys.elementAt(spinner.selectedItemPosition)}
            } else {
                val input=EditText(screen).apply {
                    contentDescription=label
                    inputType=when(k) {
                        "speed_limit_kmh","restricted_axles"->InputType.TYPE_CLASS_NUMBER
                        "name","city","state_code","road_name","description","km","restricted_vehicle_type"->InputType.TYPE_CLASS_TEXT
                        "blocked_hours_start","blocked_hours_end"->InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_TIME
                        else->InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
                    }
                    setText(v)
                }
                body.addView(input)
                readers[k]={input.text.toString().trim()}
            }
        }
        val dialog=ActionDialog(screen).setTitle("Editar ponto")
            .setView(ScrollView(screen).apply { addView(body) })
            .setPositiveButton("Revisar",null).setNegativeButton("Cancelar",null).show()
        form=dialog
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            if(owner()!=uid || writing)return@setOnClickListener
            val values=readers.mapValues { it.value() }
            if(values==change.fields)return@setOnClickListener toast("Nenhuma alteração.")
            try {
                change.update(values,FieldValue.serverTimestamp())
                confirm(uid,change,values)
            } catch(e:IllegalArgumentException) { toast(e.message?:"Confira os campos.") }
        }
    }

    private fun confirm(uid:String,change:MasterChange,values:Map<String,String>?) {
        val record=change.record
        val action=if(values==null)"Excluir" else "Salvar"
        val detail=if(values==null) {
            if(change.target.imported)"Ponto importado. A exclusão retira o ponto do mapa e dos alertas após a sincronização. A fonte oficial será preservada."
            else "O cadastro será excluído do banco compartilhado. Esta ação é permanente."
        } else values.filter { (k,v)->v!=change.fields[k] }.entries.joinToString("\n"){(k,v)->
            val name=AdminPoint.labels[k]?:k.replaceFirstChar { it.uppercase() }
            "$name • "+if(k=="restricted_vehicle_type")AdminPoint.vehicles[v] else v.ifBlank { "em branco" }
        }
        review=ActionDialog(screen,if(values==null)ActionTone.CANCEL else ActionTone.SAVE).setTitle(if(values==null)"Excluir ponto?" else "Salvar alterações?")
            .setMessage("${record.name}\n${record.description.take(160)}\n${record.point.pretty()}\n\n$detail\n\nA ação ficará registrada na auditoria.")
            .setNegativeButton("Cancelar",null).setPositiveButton(action){_,_->save(uid,change,values)}.show()
    }

    private fun save(uid:String,change:MasterChange,values:Map<String,String>?) {
        if(writing || owner()!=uid)return
        val user=FirebaseAuth.getInstance().currentUser?.takeIf { it.uid==uid }?:return
        val db=FirebaseFirestore.getInstance()
        val target=change.target
        val ref=db.collection(target.collection).document(target.id)
        val role=db.collection("admin_users").document(uid)
        val stamp=FieldValue.serverTimestamp()
        val audit=db.collection("admin_audit_logs").document()
        val log=change.audit(values,uid,user.displayName.orEmpty(),user.email.orEmpty(),stamp)
        val stage=java.util.concurrent.atomic.AtomicReference("PERFIL")
        writing=true
        db.runTransaction { tx ->
            stage.set("PERFIL")
            if(FirebaseAuth.getInstance().currentUser?.uid!=uid)
                throw FirebaseFirestoreException("Conta alterada",FirebaseFirestoreException.Code.UNAUTHENTICATED)
            if(!NativeAdminAccess.isMaster(tx.get(role).getString("role"))) {
                stage.set("SEM_MASTER")
                throw FirebaseFirestoreException("Master",FirebaseFirestoreException.Code.PERMISSION_DENIED)
            }
            stage.set("LEITURA")
            val doc=tx.get(ref)
            if(!target.current(doc.exists(),doc.get("updated_at") as? com.google.firebase.Timestamp))
                return@runTransaction false
            stage.set("GRAVACAO")
            if(values==null) {
                if(target.imported)tx.set(ref,change.removal(stamp)) else tx.delete(ref)
            } else {
                val data=change.update(values,stamp,doc.data.orEmpty())
                if(target.imported)tx.set(ref,data) else tx.update(ref,data)
            }
            tx.set(audit,log)
            true
        }.addOnCompleteListener { result ->
            writing=false
            val deleting=values==null
            val deleted=deleting && result.isSuccessful && result.result==true
            if(deleted)NativeRoadCatalog.confirmRemoval(change.record)
            if(screen.isDestroyed || screen.isFinishing || owner()!=uid)return@addOnCompleteListener
            if(!result.isSuccessful) {
                val code=generateSequence(result.exception as Throwable?) { it.cause }
                    .filterIsInstance<FirebaseFirestoreException>().firstOrNull()?.code?.name
                AlertDialog.Builder(screen).setTitle(if(deleting)"Falha ao excluir" else "Falha ao salvar")
                    .setMessage(target.failure(deleting,code,stage.get()))
                    .setPositiveButton("Fechar",null).show()
            } else {
                if(deleted)removed(change.record)
                close()
                refresh()
                toast(when {
                    result.result!=true -> "O cadastro mudou. Confira o mapa atualizado e tente novamente."
                    values==null -> "Ponto excluído."
                    else -> "Ponto atualizado."
                })
            }
        }
    }
}
