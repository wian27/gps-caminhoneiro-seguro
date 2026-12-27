package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.text.InputFilter
import android.text.InputType
import android.view.View
import android.widget.*
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.*
import kotlinx.coroutines.*

internal object AdminWebsite {
    fun open(screen:Activity) {
        val url=Uri.parse("https://wian27.github.io/gps-caminhoneiro-seguro/?action=admin")
        runCatching { screen.startActivity(Intent(Intent.ACTION_VIEW,url)) }
            .onFailure { Toast.makeText(screen,"Não foi possível abrir o navegador.",Toast.LENGTH_LONG).show() }
    }
}

/** Only expose privileged actions after an online role snapshot. Writes recheck inside the transaction. */
internal class NativePointAdmin(private val screen:Activity,private val button:Button,private val catalog:()->List<RoadRecord> = {emptyList()},
    private val published:(RoadRecord)->Unit={},private val dictate:()->Unit={},removed:(RoadRecord)->Unit={},private val reportHere:()->Unit={},private val buttonLabel:String="+ Ponto",private val refresh:()->Unit) {
    private var owner:String?=null
    private var master=false
    private val changes=MasterEditor(screen,{ if(allowed && master)owner else null },refresh,removed)
    private var listener:ListenerRegistration?=null
    private var authListener:FirebaseAuth.AuthStateListener?=null
    private var editor:AlertDialog?=null
    private var confirmation:AlertDialog?=null
    private var filling:Job?=null
    var pickOnMap:(String?)->Unit={}
    private var pending:String?=null
    fun cancelPick(){pending=null;pickOnMap(null)}
    private var saving=false
    private var generation=0
    val allowed get()=owner!=null && owner==NativeTruckProfile.uid(screen)
    private fun toast(text:String)=Toast.makeText(screen,text,Toast.LENGTH_LONG).show()
    init {
        button.visibility=View.VISIBLE
        button.setOnClickListener {
            val point=PointCommand.currentPoint()
            when {
                allowed -> choose(captured=point)
                NativeTruckProfile.uid(screen)==null -> ActionDialog(screen,ActionTone.SAVE)
                    .setTitle("Você não está logado")
                    .setMessage("Entre para adicionar um ponto ou fazer um relato na estrada.")
                    .setPositiveButton("Fazer login"){_,_->screen.startActivity(Intent(screen,NativeAccountActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION))}
                    .setNegativeButton("Cancelar",null).show()
                else -> checkAccess(point)
            }
        }
    }
    private fun checkAccess(point:RoadPoint?) {
        val uid=NativeTruckProfile.uid(screen)?:return
        val ticket=generation
        button.isEnabled=false
        button.text="Verificando…"
        FirebaseFirestore.getInstance().collection("admin_users").document(uid).get(Source.SERVER)
            .addOnCompleteListener(screen) { result->
                if(ticket!=generation)return@addOnCompleteListener
                button.isEnabled=true
                button.text=buttonLabel
                if(screen.isFinishing || screen.isDestroyed || uid!=NativeTruckProfile.uid(screen))return@addOnCompleteListener
                val role=if(result.isSuccessful)result.result.get("role") as? String else null
                if(allowed || NativeAdminAccess.isAllowed(role)) {
                    if(!allowed) {
                        owner=uid
                        master=NativeAdminAccess.isMaster(role)
                    }
                    choose(captured=point)
                } else {
                    val msg=if(result.isSuccessful)"O cadastro permanente exige acesso de administrador ou Master."
                        else "Sem confirmação do seu acesso. Confira a conexão e tente novamente."
                    ActionDialog(screen).setTitle("Adicionar ponto")
                        .setMessage(msg+" Você também pode enviar um relato temporário à comunidade.")
                        .setPositiveButton("Fazer relato"){_,_->if(uid==NativeTruckProfile.uid(screen))reportHere()}
                        .setNegativeButton("Voltar",null).show()
                }
            }
    }
    private fun hide() {
        cancelPick()
        filling?.cancel()
        master=false
        changes.close()
        owner=null
        button.isEnabled=true
        button.text=buttonLabel
        confirmation?.dismiss()
        confirmation=null
        editor?.dismiss()
        editor=null
    }
    fun start() {
        if(FirebaseApp.getApps(screen).isEmpty())return
        val auth=FirebaseAuth.getInstance()
        val db=FirebaseFirestore.getInstance()
        authListener=FirebaseAuth.AuthStateListener { a ->
            val ticket=++generation
            listener?.remove()
            hide()
            val uid=a.currentUser?.uid?:return@AuthStateListener
            listener=db.collection("admin_users").document(uid).addSnapshotListener(MetadataChanges.INCLUDE) { snap,_ ->
                if(generation==ticket && auth.currentUser?.uid==uid) {
                    // A connection hiccup is not a revocation. Keep the open draft.
                    // Publication still requires the live role read in the transaction.
                    if(snap!=null && (snap.metadata.isFromCache || snap.metadata.hasPendingWrites()))return@addSnapshotListener
                    if(snap!=null &&
                        NativeAdminAccess.isAllowed(snap.get("role") as? String)) {
                        master=NativeAdminAccess.isMaster(snap.getString("role"))
                        if(!master)changes.close()
                        owner=uid
                        button.visibility=View.VISIBLE
                    } else hide()
                }
            }
        }.also { auth.addAuthStateListener(it) }
    }
    fun stop() {
        generation++
        listener?.remove()
        authListener?.let { FirebaseAuth.getInstance().removeAuthStateListener(it) }
        authListener=null
        hide()
    }
    fun web(){if(allowed)AdminWebsite.open(screen)}
    val canManage get()=allowed && master
    fun longPress(point:RoadPoint,points:List<RoadRecord>,report:()->Unit) {
        if(!allowed)return report()
        val uid=owner?:return
        val type=pending
        cancelPick()
        if(type!=null) {
            if(type=="point")choose(point) else form(uid,point,type,null)
            return
        }
        val targets=if(canManage)points.filter { it.target!=null }.distinctBy { it.target } else emptyList()
        fun menu(target:RoadRecord?) {
            if(!allowed || owner!=uid)return
            val options=linkedMapOf<String,()->Unit>()
            if(target!=null && canManage) {
                options["Editar ponto"]={ changes.open(target,false) }
                options["Excluir ponto"]={ changes.open(target,true) }
            }
            options["Adicionar ponto"]={ choose(point) }
            options["Cadastrar posto de combustível"]={ form(uid,point,"fuel",null) }
            options["Cadastrar portaria de carga ou descarga"]={ form(uid,point,"truck_gate",null) }
            for((key,title) in AdminPoint.facilities)options["Cadastrar $title"]={ form(uid,point,key,null) }
            options["Relatar condição na via"]=report
            AlertDialog.Builder(screen).setTitle(target?.name?:"Local selecionado")
                .setItems(options.keys.toTypedArray()){_,i->
                    if(allowed && owner==uid)options.values.elementAt(i)()
                }.setNegativeButton("Voltar",null).show()
        }
        if(targets.size<2)return menu(targets.firstOrNull())
        val labels=targets.map { it.name+"\n"+it.description.take(100)+"\n"+it.point.pretty() }
        AlertDialog.Builder(screen).setTitle("Escolha o ponto")
            .setItems((labels+"Usar local do toque").toTypedArray()){_,i->menu(targets.getOrNull(i))}
            .setNegativeButton("Voltar",null).show()
    }
    fun choose(point:RoadPoint?=null,seed:PointCommand?=null,captured:RoadPoint?=null) {
        if(saving)return toast("Aguarde a publicação em andamento.")
        if(!allowed)return toast("Confira seu acesso em Meu perfil.")
        val uid=owner?:return
        if(point==null) {
            cancelPick()
            fun pick(type:String) {
                pending=type
                pickOnMap(type)
                toast("Toque e segure no local do cadastro.")
            }
            fun location(type:String) {
                ActionDialog(screen).setTitle(AdminPoint.types.getValue(type))
                    .setItems(arrayOf("Usar posição GPS atual","Escolher no mapa")){_,choice->
                        if(allowed && owner==uid) {
                            if(choice==1)pick(type) else {
                                val fix=PointCommand.currentPoint()
                                if(fix==null)toast("Ative Minha localização e aguarde precisão de até 20 m.")
                                else form(uid,fix,type,null)
                            }
                        }
                    }.setNegativeButton("Cancelar",null).show()
            }
            val atTap=captured?:PointCommand.currentPoint()
            ActionDialog(screen).setTitle("Novo registro")
                .setItems(arrayOf("Usar posição GPS atual","Escolher no mapa","Cadastrar posto de combustível","Cadastrar portaria de carga ou descarga","Cadastrar por voz","Administração web","Fazenda","Armazém / Silo","Usina")){_,i->
                    if(!allowed || owner!=uid)return@setItems
                    when(i) {
                        0 -> {
                            val here=atTap?:PointCommand.currentPoint()
                            if(here==null)toast("Ative Minha localização e aguarde precisão de até 20 m.")
                            else choose(here)
                        }
                        1 -> pick("point")
                        2 -> location("fuel")
                        3 -> location("truck_gate")
                        4 -> dictate()
                        5 -> web()
                        in 6..8 -> location(AdminPoint.facilities.keys.elementAt(i-6))
                    }
                }.setNegativeButton("Cancelar",null).show()
            return
        }
        if(seed!=null && seed.type in AdminPoint.types)return form(uid,point,seed.type,seed)
        ActionDialog(screen).setTitle("Cadastrar ponto")
            .setItems(AdminPoint.types.values.toTypedArray()){_,i->
                if(allowed && owner==uid)form(uid,point,AdminPoint.types.keys.elementAt(i),null)
            }.setNegativeButton("Cancelar",null).show()
    }
    private fun form(uid:String,point:RoadPoint,type:String,seed:PointCommand?) {
        if(saving || !allowed || owner!=uid)return
        val body=LinearLayout(screen).apply {
            orientation=LinearLayout.VERTICAL
            val margin=(20*screen.resources.displayMetrics.density).toInt()
            setPadding(margin,12,margin,8)
        }
        val coords="Latitude  ${point.lat}\nLongitude  ${point.lon}"
        fun label(text:String)=body.addView(TextView(screen).also { it.text=text })
        label("$coords\nComplete o cadastro com o veículo parado.")
        if(type in AdminPoint.facilities)label("Confirme a entrada de caminhões, nunca o centro da propriedade.")
        val status=TextView(screen).apply { text="Consultando município e UF no aparelho…" }
        body.addView(status)
        var state:Spinner?=null
        val inputs=mutableMapOf<String,EditText>()
        val readers=linkedMapOf<String,()->String>()
        val keys=if(type=="fuel")listOf("name","city","state_code") else listOf("name")+AdminPoint.specific(type)+listOf("road_name","km","city","state_code","description","source_url")
        for(k in keys) {
            label(AdminPoint.labels.getValue(k))
            if(k=="restricted_vehicle_type" || k=="state_code" || k=="direction") {
                val items=when(k) {
                    "state_code" -> listOf("")+AdminPoint.states
                    "direction" -> AdminPoint.directions
                    else -> AdminPoint.vehicles.keys.toList()
                }
                val display=when(k) {
                    "state_code" -> listOf("Selecione a UF")+AdminPoint.states
                    "direction" -> listOf("Não informado")+items.drop(1)
                    else -> AdminPoint.vehicles.values.toList()
                }
                val spinner=Spinner(screen).apply {
                    adapter=ArrayAdapter(screen,android.R.layout.simple_spinner_dropdown_item,display)
                    if(k!="restricted_vehicle_type")setSelection(items.indexOf(seed?.details?.get(k)).coerceAtLeast(0))
                }
                if(k=="state_code")state=spinner
                body.addView(spinner)
                readers[k]={ items[spinner.selectedItemPosition.coerceAtLeast(0)] }
            } else {
                val input=EditText(screen).apply {
                    inputType=when {
                        k=="name" || k in AdminPoint.sizes -> InputType.TYPE_CLASS_TEXT
                        k.startsWith("blocked_hours") -> InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_TIME
                        k in listOf("speed_limit_kmh","restricted_axles") -> InputType.TYPE_CLASS_NUMBER
                        else -> InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
                    }
                    filters=arrayOf(InputFilter.LengthFilter(AdminPoint.sizes[k]?:if(k=="name")120 else 22))
                    setText(when(k) {
                        "name" -> seed?.details?.get(k)?:if(type=="fuel" || type=="truck_gate" || type in AdminPoint.facilities)"" else AdminPoint.types.getValue(type)
                        "speed_limit_kmh" -> seed?.speed?.toString().orEmpty()
                        "clearance_height_m" -> seed?.height?.toString().orEmpty()
                        else -> seed?.details?.get(k).orEmpty()
                    })
                }
                inputs[k]=input
                body.addView(input)
                readers[k]={ input.text.toString().trim() }
            }
        }
        val dialog=ActionDialog(screen).setTitle(AdminPoint.types.getValue(type))
            .setView(ScrollView(screen).apply { addView(body) })
            .setNegativeButton("Cancelar",null).setPositiveButton("Revisar",null).show()
        editor=dialog
        val review=dialog.getButton(AlertDialog.BUTTON_POSITIVE)
        val city=inputs.getValue("city")
        val uf=requireNotNull(state)
        val radars=if(type=="radar")catalog() else emptyList()
        val speed=inputs["speed_limit_kmh"]
        val official=if(seed?.speed==null)PointAutofill.truckLimit(radars,point) else null
        if(official!=null)speed?.setText(official.toString())
        val speedNote=when {
            type!="radar" -> ""
            official!=null -> "\nLimite para carretas sugerido pelo catálogo. Confira a placa."
            seed?.speed!=null -> "\nLimite para carretas extraído do pedido. Confira a placa."
            else -> "\nInforme a velocidade da placa para carretas."
        }
        filling?.cancel()
        review.isEnabled=false
        filling=CoroutineScope(Dispatchers.Main.immediate).launch {
            val place=withContext(Dispatchers.IO) { runCatching { PointAutofill.municipality(screen.applicationContext,point) }.getOrNull() }
            if(!allowed || owner!=uid || editor!==dialog || !dialog.isShowing)return@launch
            val untouched=city.text.toString()==seed?.details?.get("city").orEmpty() &&
                readers.getValue("state_code")()==seed?.details?.get("state_code").orEmpty()
            if(place!=null && untouched && seed?.details?.containsKey("city")!=true) {
                city.setText(place.city)
                uf.setSelection(AdminPoint.states.indexOf(place.uf)+1)
            }
            status.text=when {
                place==null -> "Município não confirmado. Confira os campos Município e UF."
                !untouched || seed?.details?.containsKey("city")==true -> "Local consultado • ${place.city} – ${place.uf}. Confira os campos editados."
                place.boundary -> "Próximo à divisa • confirme ${place.city} – ${place.uf}."
                else -> "${place.city} – ${place.uf} • IBGE"
            }+speedNote
            review.isEnabled=true
        }
        dialog.setOnDismissListener {
            if(editor===dialog){filling?.cancel();editor=null}
        }
        review.setOnClickListener {
            if(saving || !allowed || owner!=uid)return@setOnClickListener
            val fields=readers.mapValues { it.value() }
            val draft=AdminPoint(type,point,fields)
            val data=try { draft.record(uid,FieldValue.serverTimestamp()) }
                catch(e:IllegalArgumentException){toast(e.message?:"Confira os campos.");return@setOnClickListener}
            val summary=fields.filterValues { it.isNotBlank() }.entries.joinToString("\n") { (k,v)->
                "${AdminPoint.labels.getValue(k)} • "+(if(k=="restricted_vehicle_type")AdminPoint.vehicles[v] else v)
            }
            confirmation=ActionDialog(screen,ActionTone.SAVE,negative=null).setTitle("Publicar como verificado?")
                .setMessage("${AdminPoint.types[type]}\n$coords\n$summary\n\nO registro ficará disponível para consulta pública. Sua conta constará na auditoria.")
                .setNegativeButton("Voltar",null).setPositiveButton("Publicar"){_,_->
                    if(saving || !allowed || owner!=uid)return@setPositiveButton
                    val user=FirebaseAuth.getInstance().currentUser?.takeIf { it.uid==uid }?:return@setPositiveButton
                    val db=FirebaseFirestore.getInstance()
                    val ref=db.collection(draft.collection).document()
                    val audit=db.collection("admin_audit_logs").document()
                    val log=draft.audit(data,ref.id,user.displayName.orEmpty(),user.email.orEmpty())
                    val role=db.collection("admin_users").document(uid)
                    saving=true
                    review.isEnabled=false
                    db.runTransaction { tx ->
                        check(FirebaseAuth.getInstance().currentUser?.uid==uid)
                        check(NativeAdminAccess.isAllowed(tx.get(role).get("role") as? String))
                        tx.set(ref,data)
                        tx.set(audit,log)
                        true
                    }.addOnCompleteListener { result ->
                        saving=false
                        if(screen.isDestroyed || screen.isFinishing || !allowed || owner!=uid)return@addOnCompleteListener
                        review.isEnabled=true
                        if(result.isSuccessful) {
                            dialog.dismiss()
                            val source=when(draft.collection) {
                                "fuel_stations"->"fuel"
                                "road_segments"->"segment"
                                "road_clearances"->"clearance"
                                else->"road"
                            }
                            // Only confirmed transactions enter the map. The live snapshot supplies updated_at.
                            RoadCatalog.remote(source,ref.id,data-"updated_at"-"created_at")?.let(published)
                            toast("Ponto publicado • ${data["name"]}")
                        } else {
                            val code=(result.exception as? FirebaseFirestoreException)?.code
                            val failure=when(code) {
                                FirebaseFirestoreException.Code.PERMISSION_DENIED -> "Sem permissão. Confira sua função de administrador."
                                FirebaseFirestoreException.Code.UNAUTHENTICATED -> "Entre novamente na sua conta."
                                else -> "Confira a conexão e tente novamente."
                            }
                            status.text="Publicação não confirmada. $failure"
                            AlertDialog.Builder(screen).setTitle("O ponto não foi publicado")
                                .setMessage("$failure O formulário continua aberto para nova tentativa."+
                                    (code?.let { "\n\nCódigo • ${it.name}" }?:""))
                                .setPositiveButton("Voltar ao ponto",null).show()
                        }
                    }
                }.show()
        }
    }
}
