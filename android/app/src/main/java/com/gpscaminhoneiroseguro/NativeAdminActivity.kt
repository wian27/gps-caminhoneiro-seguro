package com.gpscaminhoneiroseguro

import android.app.Activity
import android.os.Bundle
import android.view.View
import android.widget.*
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldPath
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.GeoPoint
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.Source

/** Read-only administration on the same Firestore collections as the web application. */
class NativeAdminActivity:Activity() {
    private data class Category(val label:String,val collection:String,val stateField:String="state_code")
    private val categories=listOf(
        Category("Viadutos e alturas","road_clearances"),
        Category("Restrições e pontos rodoviários","road_restrictions"),
        Category("Trechos de terra e serra","road_segments"),
        Category("Postos de combustível","fuel_stations"),
        Category("Correções de catálogos","catalog_point_overrides","patch.state_code"),
        Category("Auditoria administrativa","admin_audit_logs")
    )
    private val states=listOf("Todas as UFs","AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO")
    private var auth:FirebaseAuth?=null
    private var db:FirebaseFirestore?=null
    private var generation=0
    private var active=false
    private var approvedUid:String?=null
    private var cursor:DocumentSnapshot?=null
    private var pageCategory=-1
    private var pageState=-1
    private var pageNumber=0
    private lateinit var status:TextView
    private lateinit var controls:LinearLayout
    private lateinit var records:LinearLayout
    private lateinit var category:Spinner
    private lateinit var state:Spinner
    private lateinit var next:Button
    private lateinit var search:Button
    private var sessionListener:FirebaseAuth.AuthStateListener?=null

    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24) }
        fun label(s:String)=TextView(this).apply { text=s;textSize=16f;setPadding(0,10,0,10);root.addView(this) }
        label("Gerenciamento • GPS Caminhoneiro Seguro").textSize=22f
        label("Use + Ponto no mapa para cadastrar. Edite os registros e gerencie usuários na administração web.")
        status=label("Verificando acesso administrativo…")
        controls=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;visibility=View.GONE;root.addView(this) }
        fun spinner(values:List<String>)=Spinner(this).apply {
            adapter=ArrayAdapter(this@NativeAdminActivity,android.R.layout.simple_spinner_dropdown_item,values)
            controls.addView(this)
        }
        controls.addView(Button(this).apply {
            text="Abrir administração web"
            setOnClickListener {
                withRole(++generation){_,_->AdminWebsite.open(this@NativeAdminActivity)}
            }
        })
        category=spinner(categories.map { it.label })
        state=spinner(states)
        search=Button(this).apply { text="Consultar / atualizar";controls.addView(this);setOnClickListener { loadPage(true) } }
        next=Button(this).apply { text="Próximos 25 registros";isEnabled=false;controls.addView(this);setOnClickListener { loadPage(false) } }
        records=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;root.addView(this) }
        root.addView(Button(this).apply { text="Voltar";setOnClickListener { finish() } })
        setContentView(ScrollView(this).apply { addView(root) })
        if(FirebaseApp.getApps(this).isNotEmpty()) {
            auth=runCatching { FirebaseAuth.getInstance() }.getOrNull()
            db=runCatching { FirebaseFirestore.getInstance() }.getOrNull()
        }
    }

    override fun onStart() {
        super.onStart()
        active=true
        initAccess()
        sessionListener=FirebaseAuth.AuthStateListener { a->
            if(a.currentUser==null||approvedUid?.let { it!=a.currentUser?.uid }==true)deny("Sessão alterada. Entre novamente no perfil.")
        }.also { auth?.addAuthStateListener(it) }
    }

    override fun onStop() {
        active=false;generation++;approvedUid=null
        controls.visibility=View.GONE
        records.removeAllViews()
        cursor=null
        sessionListener?.let { auth?.removeAuthStateListener(it) };sessionListener=null
        super.onStop()
    }

    private fun deny(message:String) {
        generation++;cursor=null;approvedUid=null;controls.visibility=View.GONE;records.removeAllViews();status.text=message
    }

    private fun withRole(ticket:Int,onAllowed:(String,FirebaseFirestore)->Unit) {
        val uid=auth?.currentUser?.uid
        val firestore=db
        if(uid==null||firestore==null){deny("Entre com sua conta na versão configurada do GPS.");return}
        firestore.collection("admin_users").document(uid).get(Source.SERVER).addOnCompleteListener(this) { task ->
            if(!active||ticket!=generation||auth?.currentUser?.uid!=uid)return@addOnCompleteListener
            if(!task.isSuccessful){deny("Não foi possível confirmar suas permissões online. Volte e tente novamente quando houver conexão.");return@addOnCompleteListener}
            val role=task.result?.get("role") as? String
            if(role==null||!NativeAdminAccess.isAllowed(role)){deny("Acesso exclusivo para administradores e masters.");return@addOnCompleteListener}
            approvedUid=uid
            onAllowed(role,firestore)
        }
    }

    private fun initAccess() {
        val ticket=++generation
        status.text="Verificando acesso administrativo…"
        withRole(ticket) { role,_ ->
            controls.visibility=View.VISIBLE;search.isEnabled=true;next.isEnabled=false
            status.text="Acesso confirmado: "+if(role=="master")"Master. Selecione uma categoria e UF." else "Administrador. Selecione uma categoria e UF."
        }
    }

    private fun loadPage(reset:Boolean) {
        val ci=category.selectedItemPosition
        val si=state.selectedItemPosition
        if(ci !in categories.indices||si !in states.indices)return
        val newSearch=reset||ci!=pageCategory||si!=pageState
        val previous=if(newSearch)null else cursor
        if(!newSearch&&previous==null)return
        val ticket=++generation
        val selected=categories[ci]
        records.removeAllViews();search.isEnabled=false;next.isEnabled=false
        status.text="Verificando acesso e consultando o servidor…"
        withRole(ticket) { _,firestore ->
            val uid=auth?.currentUser?.uid
            var query:Query=firestore.collection(selected.collection)
            if(si>0)query=query.whereEqualTo(selected.stateField,states[si])
            query=query.orderBy(FieldPath.documentId()).limit(26)
            if(previous!=null)query=query.startAfter(previous)
            query.get(Source.SERVER).addOnCompleteListener(this) { task ->
                if(!active||ticket!=generation||auth?.currentUser?.uid!=uid)return@addOnCompleteListener
                search.isEnabled=true
                if(!task.isSuccessful){ cursor=null;status.text="Consulta não concluída. Confira as permissões, conexão e índices. Tente atualizar.";return@addOnCompleteListener }
                val docs=task.result?.documents.orEmpty()
                val shown=docs.take(25)
                pageCategory=ci;pageState=si;pageNumber=if(newSearch)1 else pageNumber+1
                cursor=if(docs.size>25)shown.lastOrNull() else null
                next.isEnabled=cursor!=null
                status.text=if(shown.isEmpty())"Nenhum registro para esta consulta." else "Página "+pageNumber+" • "+shown.size+" registro(s) • ordem de ID"
                shown.forEach { doc ->
                    records.addView(TextView(this).apply {
                        text=describe(doc,selected);textSize=15f;setPadding(0,16,0,16);setTextIsSelectable(true)
                    })
                }
            }
        }
    }

    private fun describe(doc:DocumentSnapshot, selected:Category):String {
        val data=doc.data.orEmpty()
        val fields=if(selected.collection=="catalog_point_overrides")(data["patch"] as? Map<*,*>).orEmpty() else data
        fun value(k:String)=fields[k]?.toString()?.take(300).orEmpty()
        val title=listOf(value("name"),value("record_name"),value("description"),value("record_type"),doc.id).first { it.isNotBlank() }
        val location=(fields["location"]?:fields["start_location"]) as? GeoPoint
        val coordinates=location?.let { "${it.latitude}, ${it.longitude}" }?:listOf(value("latitude"),value("longitude")).filter { it.isNotBlank() }.joinToString(", ")
        return listOf(title,
            listOf(value("city"),value("state_code"),value("road_name"),value("km")).filter { it.isNotBlank() }.joinToString(" • "),
            listOf(value("record_type"),value("verification_status"),value("action")).filter{it.isNotBlank()}.joinToString(" • "),
            if(data["removed"]==true)"Removido do catálogo" else "",
            if(coordinates.isNotBlank())"Coordenadas: "+coordinates else "",
            if(value("clearance_height_m").isNotBlank())"Altura: "+value("clearance_height_m")+" m" else "",
            "ID: "+doc.id).filter{it.isNotBlank()}.joinToString("\n")
    }
}
