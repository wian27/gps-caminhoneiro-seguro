package com.gpscaminhoneiroseguro

import android.app.Activity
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
internal fun Button.communityColor(hex:String) {
    setTextColor(android.graphics.Color.WHITE)
    backgroundTintList=android.content.res.ColorStateList.valueOf(android.graphics.Color.parseColor(hex))
    isAllCaps=false
}

class NativeCommunityActivity:Activity() {
    private val subscriptions=mutableListOf<ListenerRegistration>()
    private val rows=mutableMapOf<String,Map<String,DocumentSnapshot>>()
    private lateinit var status:TextView
    private lateinit var feed:LinearLayout
    private lateinit var road:EditText
    private lateinit var radius:Spinner
    private lateinit var message:EditText
    private var generation=0
    private var auth:FirebaseAuth?=null
    private var authListener:FirebaseAuth.AuthStateListener?=null
    private var db:FirebaseFirestore?=null
    private lateinit var audio:NativeCommunityAudio
    private var sender:String?=null
    private var sending=false
    private val radii=listOf(5,15,30,50)
    override fun onCreate(state:Bundle?) {
        super.onCreate(state)
        val root=LinearLayout(this).apply {orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24)}
        fun label(s:String)=TextView(this).apply{text=s;textSize=16f;setPadding(0,8,0,8);root.addView(this)}
        label("Comunidade da estrada • texto e áudio")
        label("Configure com o veículo parado. Mensagens expiram em 24 horas. Ao enviar, compartilha posição aproximada (cerca de 100 m) com usuários autenticados.")
        status=label("Inicie o monitoramento e entre na conta.")
        radius=Spinner(this).apply {adapter=ArrayAdapter(this@NativeCommunityActivity,android.R.layout.simple_spinner_dropdown_item,radii.map{"Raio de $it km"});setSelection(1);root.addView(this)}
        road=EditText(this).apply{hint="Rodovia (opcional, ex.: BR-163)";filters=arrayOf(InputFilter.LengthFilter(60));root.addView(this)}
        root.addView(Button(this).apply{text="Atualizar mensagens próximas";communityColor("#15569A");setOnClickListener{subscribe()}})
        message=EditText(this).apply{hint="Mensagem (até 280 caracteres)";filters=arrayOf(InputFilter.LengthFilter(280));root.addView(this)}
        audio=NativeCommunityAudio(this,root,status)
        root.addView(Button(this).apply{text="Enviar mensagem";communityColor("#126447");setOnClickListener{send()}})
        feed=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        root.addView(feed)
        setContentView(ScrollView(this).apply{addView(root)})
        if(FirebaseApp.getApps(this).isEmpty()){status.text="Firebase ainda não configurado nesta versão.";return}
        auth=FirebaseAuth.getInstance();db=FirebaseFirestore.getInstance()
    }
    override fun onRequestPermissionsResult(code:Int,permissions:Array<out String>,results:IntArray) {
        super.onRequestPermissionsResult(code,permissions,results)
        if(code==NativeCommunityAudio.MIC && results.firstOrNull()==android.content.pm.PackageManager.PERMISSION_GRANTED)audio.start()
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
    private fun clear(){generation++;subscriptions.forEach{it.remove()};subscriptions.clear();rows.clear();feed.removeAllViews()}
    private fun subscribe(){
        clear()
        val database=db?:return
        val uid=auth?.currentUser?.uid?:run{status.text="Entre em Minha conta.";return}
        val fix=NativeGnss.currentFix()?:run{status.text="Inicie o monitoramento e aguarde a posição GNSS.";return}
        val km=radii[radius.selectedItemPosition.coerceIn(0,3)]
        val filter=road.text.toString().trim().uppercase().replace(" ","")
        val prefixes=runCatching{NativeCommunityGeo.prefixes(fix.latitude,fix.longitude,km)}.getOrNull()?:run{status.text="Fora da área de cobertura experimental.";return}
        val g=generation
        status.text="Carregando mensagens próximas (até $km km)…"
        for(prefix in prefixes){
            val listener=database.collection("road_community_messages").orderBy("geohash").startAt(prefix).endAt(prefix+"~").limit(100)
                .addSnapshotListener(MetadataChanges.INCLUDE){snapshot,error->
                    if(g!=generation||auth?.currentUser?.uid!=uid)return@addSnapshotListener
                    if(error!=null){status.text="Falha na consulta. Verifique a conexão e as regras.";return@addSnapshotListener}
                    if(snapshot==null||snapshot.metadata.isFromCache)return@addSnapshotListener
                    rows[prefix]=snapshot.documents.associateBy{it.id}
                    val now=Timestamp.now()
                    val list=rows.values.flatMap{it.values}.distinctBy{it.id}.filter{doc->
                        val a=doc.getDouble("latitude");val b=doc.getDouble("longitude")
                        val exp=doc.getTimestamp("expires_at")
                        a!=null&&b!=null&&exp!=null&&exp>now&&NativeCommunityGeo.distanceKm(fix.latitude,fix.longitude,a,b)<=km&&
                        (filter.isEmpty()||doc.getString("road").orEmpty().uppercase().replace(" ","")==filter)
                    }.sortedByDescending{it.getTimestamp("created_at")?.seconds?:0L}.take(100)
                    feed.removeAllViews()
                    for(doc in list){
                        val text=doc.getString("text").orEmpty()
                        val who=doc.getString("display_name").orEmpty()
                        val attachment=doc.getString("audio_id").orEmpty()
                        feed.addView(TextView(this).apply{this.text="$who • ${doc.getString("road").orEmpty()}\n$text";setPadding(0,16,0,8)})
                        if(attachment==doc.id)feed.addView(Button(this).apply {
                            this.text="Ouvir áudio"
                            setOnClickListener { audio.listen(attachment,uid) }
                        })
                        feed.addView(Button(this).apply{this.text="Denunciar";setOnClickListener{
                            val reporter=auth?.currentUser?.uid?:return@setOnClickListener
                            val author=doc.getString("user_id")?:return@setOnClickListener
                            isEnabled=false
                            database.collection("road_community_reports").add(mapOf("message_id" to doc.id,"reported_by" to reporter,"message_user_id" to author,"created_at" to FieldValue.serverTimestamp(),"reason" to "user_report")).addOnCompleteListener(this@NativeCommunityActivity){status.text=if(it.isSuccessful)"Denúncia enviada." else "Não foi possível denunciar.";isEnabled=!it.isSuccessful}
                        }})
                    }
                    status.text="${list.size} mensagens próximas • atualize ao mudar de região"
                }
            subscriptions.add(listener)
        }
    }
    private fun send(){
        if(sending)return
        val database=db?:return
        val user=auth?.currentUser?:run{status.text="Entre em Minha conta.";return}
        val fix=NativeGnss.currentFix()?:run{status.text="Sem posição GNSS recente.";return}
        val value=message.text.toString().trim()
        if(audio.recording){status.text="Pare a gravação antes de enviar.";return}
        val encoded=audio.encoded()
        if((value.isEmpty() && encoded==null)||value.length>280)return
        val ref=database.collection("road_community_messages").document()
        val voice=database.collection("road_community_audio").document(ref.id)
        val expires=Timestamp(Date(System.currentTimeMillis()+86400000L))
        if(fix.latitude !in -35.0..6.0||fix.longitude !in -75.0..-28.0){status.text="Fora da cobertura experimental.";return}
        val lat=round(fix.latitude*1000)/1000;val lon=round(fix.longitude*1000)/1000
        val data=mapOf("user_id" to user.uid,"display_name" to (user.displayName?:"Motorista").take(60),"text" to value,
            "audio_id" to (if(encoded==null)"" else ref.id),"audio_mime" to (if(encoded==null)"" else "audio/mp4"),"latitude" to lat,"longitude" to lon,
            "geohash" to NativeCommunityGeo.hash(lat,lon),"road" to road.text.toString().trim().take(60),
            "direction" to "","scope" to "radius","route_active" to false,
            "created_at" to FieldValue.serverTimestamp(),"expires_at" to expires)
        sending=true;status.text="Enviando… confirme a conexão."
        val ready=if(encoded==null)com.google.android.gms.tasks.Tasks.forResult<Void>(null)
            else voice.set(mapOf("user_id" to user.uid,"audio_data" to encoded,"audio_mime" to "audio/mp4","expires_at" to expires))
        ready.onSuccessTask {
            check(auth?.currentUser?.uid==user.uid)
            ref.set(data)
        }.addOnCompleteListener { result ->
            if(encoded!=null && ready.isSuccessful && !result.isSuccessful && auth?.currentUser?.uid==user.uid)voice.delete()
            if(isDestroyed)return@addOnCompleteListener
            sending=false
            if(auth?.currentUser?.uid!=user.uid)return@addOnCompleteListener
            if(result.isSuccessful) {
                if(message.text.toString().trim()==value)message.text.clear()
                if(encoded!=null && encoded==audio.encoded())audio.clear()
                status.text="Mensagem enviada."
            }else status.text="Não foi possível enviar."
        }
    }
}
