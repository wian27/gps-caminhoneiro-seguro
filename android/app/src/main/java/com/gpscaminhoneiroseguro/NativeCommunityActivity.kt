package com.gpscaminhoneiroseguro

import android.os.Bundle
import android.text.InputFilter
import android.widget.*
import com.google.firebase.FirebaseApp
import com.google.firebase.Timestamp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.*
import java.util.Date
import kotlin.math.round

/** Native community; uses the existing web schema and authenticated queries. */
class NativeCommunityActivity:GpsActivity() {
    private val subscriptions=mutableListOf<ListenerRegistration>()
    private val rows=mutableMapOf<String,Map<String,DocumentSnapshot>>()
    private lateinit var panel:ChatPanel
    private val status get()=panel.status
    private val message get()=panel.message
    private var road=""
    private var km=15
    private var expire:Runnable?=null
    private var generation=0
    private var auth:FirebaseAuth?=null
    private var authListener:FirebaseAuth.AuthStateListener?=null
    private var db:FirebaseFirestore?=null
    private lateinit var audio:NativeCommunityAudio
    private var sender:String?=null
    private var sending=false
    private val radii=listOf(5,15,30,50)
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        panel=ChatPanel(this)
        audio=NativeCommunityAudio(this,panel)
        status.text="Inicie o monitoramento e entre na conta."
        panel.refresh.setOnClickListener { subscribe() }
        panel.filters.setOnClickListener { filterDialog() }
        panel.send.setOnClickListener { send() }
        setForm(panel.root)
        if(FirebaseApp.getApps(this).isEmpty()){status.text="Firebase ainda não configurado nesta versão.";return}
        auth=FirebaseAuth.getInstance();db=FirebaseFirestore.getInstance()
    }
    private fun filterDialog() {
        val group=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            val pad=(20*resources.displayMetrics.density).toInt()
            setPadding(pad,pad/2,pad,0)
        }
        val radius=Spinner(this).apply {
            adapter=ArrayAdapter(this@NativeCommunityActivity,android.R.layout.simple_spinner_dropdown_item,radii.map{"Até $it km"})
            setSelection(radii.indexOf(km))
            group.addView(this)
        }
        val field=EditText(this).apply {
            hint="Rodovia opcional, ex. BR-163"
            filters=arrayOf(InputFilter.LengthFilter(60))
            setSingleLine();setText(road)
            group.addView(this)
        }
        group.addView(TextView(this).apply {
            text="A rodovia filtra a conversa e acompanha suas mensagens. Ao enviar, você compartilha sua posição aproximada (cerca de 100 m) com usuários autenticados. Para denunciar, segure a mensagem."
        })
        ActionDialog(this,positive=ActionTone.SAVE).setTitle("Conversa por perto")
            .setView(ScrollView(this).apply { addView(group) })
            .setNegativeButton("Cancelar",null)
            .setPositiveButton("Aplicar"){_,_->
                road=field.text.toString().trim()
                km=radii[radius.selectedItemPosition]
                panel.scope.text=listOf(road,"Até $km km").filter { it.isNotEmpty() }.joinToString("  •  ")
                subscribe()
            }.show()
    }
    private fun report(item:ChatMessage,uid:String) {
        ActionDialog(this).setTitle("Denunciar mensagem?")
            .setMessage(item.who+"\n"+item.text.ifBlank { "Áudio" })
            .setNegativeButton("Cancelar",null)
            .setPositiveButton("Denunciar"){_,_->
                if(auth?.currentUser?.uid!=uid || item.author==uid)return@setPositiveButton
                db?.collection("road_community_reports")?.add(mapOf("message_id" to item.id,"reported_by" to uid,
                    "message_user_id" to item.author,"created_at" to FieldValue.serverTimestamp(),"reason" to "user_report"))
                    ?.addOnCompleteListener(this){status.text=if(it.isSuccessful)"Denúncia enviada." else "Não foi possível denunciar."}
            }.show()
    }
    override fun onRequestPermissionsResult(code:Int,permissions:Array<out String>,results:IntArray) {
        super.onRequestPermissionsResult(code,permissions,results)
        if(code==NativeCommunityAudio.MIC) {
            if(results.firstOrNull()==android.content.pm.PackageManager.PERMISSION_GRANTED && sender==auth?.currentUser?.uid)audio.start()
            else status.text="Permita o uso do microfone para gravar."
        }
    }
    override fun onPause(){audio.pause();super.onPause()}
    override fun onDestroy(){audio.clear();super.onDestroy()}
    override fun onStart(){
        super.onStart()
        authListener=FirebaseAuth.AuthStateListener { account ->
            val uid=account.currentUser?.uid
            if(sender!=uid){audio.clear();message.text.clear();sender=uid}
            subscribe()
        }.also{auth?.addAuthStateListener(it)}
    }
    override fun onStop(){audio.stopPlayer();authListener?.let{auth?.removeAuthStateListener(it)};clear();super.onStop()}
    private fun clear(){generation++;subscriptions.forEach{it.remove()};subscriptions.clear();rows.clear();panel.clear();expire?.let { panel.root.removeCallbacks(it) };expire=null}
    private fun subscribe(){
        clear()
        val database=db?:return
        val uid=auth?.currentUser?.uid?:run{status.text="Entre em Minha conta.";return}
        val fix=NativeGnss.currentFix()?:run{status.text="Inicie o monitoramento e aguarde a posição GNSS.";return}
        val filter=road.uppercase().replace(" ","")
        val prefixes=runCatching{NativeCommunityGeo.prefixes(fix.latitude,fix.longitude,km)}.getOrNull()?:run{status.text="Fora da área de cobertura experimental.";return}
        val g=generation
        status.text="Carregando mensagens próximas (até $km km)…"
        var failed=false
        fun render(){
            if(g!=generation || auth?.currentUser?.uid!=uid)return
            val now=System.currentTimeMillis()
            val candidates=rows.values.flatMap { it.values }.mapNotNull { doc->
                val a=doc.getDouble("latitude")?:return@mapNotNull null
                val b=doc.getDouble("longitude")?:return@mapNotNull null
                val exp=doc.getTimestamp("expires_at")?.toDate()?.time?:return@mapNotNull null
                val route=doc.getString("road").orEmpty()
                if(NativeCommunityGeo.distanceKm(fix.latitude,fix.longitude,a,b)>km ||
                    (filter.isNotEmpty() && route.uppercase().replace(" ","")!=filter))return@mapNotNull null
                val created=doc.getTimestamp("created_at",DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    ?.toDate()?.time?:return@mapNotNull null
                ChatMessage(doc.id,doc.getString("user_id")?:return@mapNotNull null,doc.getString("display_name").orEmpty(),
                    route,doc.getString("text").orEmpty(),doc.getString("audio_id")==doc.id,created,exp,doc.metadata.hasPendingWrites())
            }
            val items=ChatMessage.recent(candidates,now)
            panel.show(items,uid,{ audio.listen(it,uid) },{ report(it,uid) })
            expire?.let { panel.root.removeCallbacks(it) }
            items.minOfOrNull { it.expires }?.let { end->
                expire=Runnable { render() }.also { panel.root.postDelayed(it,end-now+1) }
            }
            if(!sending && !audio.recording)status.text=when {
                failed -> "Consulta incompleta. Toque em atualizar."
                rows.size<prefixes.size -> "Buscando mensagens…"
                items.isEmpty() -> "Nenhuma mensagem por perto. Comece a conversa."
                else -> "Ao vivo  •  Segure uma mensagem para denunciar"
            }
        }
        for(prefix in prefixes){
            val listener=database.collection("road_community_messages").orderBy("geohash").startAt(prefix).endAt(prefix+"~").limit(100)
                .addSnapshotListener(MetadataChanges.INCLUDE){snapshot,error->
                    if(g!=generation||auth?.currentUser?.uid!=uid)return@addSnapshotListener
                    if(error!=null){failed=true;render();return@addSnapshotListener}
                    if(snapshot==null||snapshot.metadata.isFromCache)return@addSnapshotListener
                    rows[prefix]=snapshot.documents.associateBy{it.id}
                    render()
                }
            subscriptions.add(listener)
        }
    }
    private fun send(){
        if(sending)return
        val database=db?:return
        val user=auth?.currentUser?:run{status.text="Entre em Minha conta.";return}
        val fix=NativeGnss.currentFix()?:run{status.text="Sem posição GNSS recente.";return}
        if(user.uid!=sender)return
        val value=message.text.toString().trim()
        if(audio.recording){status.text="Pare a gravação antes de enviar.";return}
        val encoded=runCatching { audio.encoded() }.getOrElse {
            status.text="Falha ao ler a gravação. Confira o áudio antes de enviar."
            return
        }
        if((value.isEmpty() && encoded==null)||value.length>280){status.text="Escreva uma mensagem ou grave um áudio.";return}
        val ref=database.collection("road_community_messages").document()
        val voice=database.collection("road_community_audio").document(ref.id)
        val expires=Timestamp(Date(System.currentTimeMillis()+86400000L))
        if(fix.latitude !in -35.0..6.0||fix.longitude !in -75.0..-28.0){status.text="Fora da cobertura experimental.";return}
        val lat=round(fix.latitude*1000)/1000;val lon=round(fix.longitude*1000)/1000
        val data=mapOf("user_id" to user.uid,"display_name" to (user.displayName?:"Motorista").take(60),"text" to value,
            "audio_id" to (if(encoded==null)"" else ref.id),"audio_mime" to (if(encoded==null)"" else "audio/mp4"),"latitude" to lat,"longitude" to lon,
            "geohash" to NativeCommunityGeo.hash(lat,lon),"road" to road.take(60),
            "direction" to "","scope" to "radius","route_active" to false,
            "created_at" to FieldValue.serverTimestamp(),"expires_at" to expires)
        sending=true;panel.sending(true);status.text="Enviando… confirme a conexão."
        val ready=if(encoded==null)com.google.android.gms.tasks.Tasks.forResult<Void>(null)
            else voice.set(mapOf("user_id" to user.uid,"audio_data" to encoded,"audio_mime" to "audio/mp4","expires_at" to expires))
        ready.onSuccessTask {
            check(auth?.currentUser?.uid==user.uid)
            ref.set(data)
        }.addOnCompleteListener { result ->
            if(encoded!=null && ready.isSuccessful && !result.isSuccessful && auth?.currentUser?.uid==user.uid)voice.delete()
            if(isDestroyed)return@addOnCompleteListener
            sending=false;panel.sending(false)
            if(auth?.currentUser?.uid!=user.uid)return@addOnCompleteListener
            if(result.isSuccessful) {
                if(message.text.toString().trim()==value)message.text.clear()
                if(encoded!=null)audio.clear()
                status.text="Mensagem enviada."
            }else status.text="Não foi possível enviar."
        }
    }
}
