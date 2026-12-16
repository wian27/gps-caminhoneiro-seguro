package com.gpscaminhoneiroseguro

import android.app.Activity
import android.os.Bundle
import android.view.View
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.SetOptions
import android.text.InputType
import android.widget.*
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth

/** Existing-account authentication, disabled until the matching Android Firebase app is configured. */
class NativeAccountActivity:Activity() {
    private var auth:FirebaseAuth?=null
    private var listener:FirebaseAuth.AuthStateListener?=null
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24) }
        fun label(s:String)=TextView(this).apply { text=s;textSize=16f;setPadding(0,12,0,12);root.addView(this) }
        label("Meu perfil • GPS Caminhoneiro Seguro")
        setContentView(ScrollView(this).apply { addView(root) })
        if(FirebaseApp.getApps(this).isEmpty()) {
            label("A integração Firebase ainda não está configurada para esta versão experimental. O monitoramento offline permanece disponível.")
            return
        }
        val a=runCatching { FirebaseAuth.getInstance() }.getOrNull() ?: run { label("Autenticação indisponível.");return }
        auth=a;a.useAppLanguage()
        val status=label("Consultando sessão…")
        val email=EditText(this).apply { hint="E-mail";inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS;root.addView(this) }
        val password=EditText(this).apply { hint="Senha";inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD;root.addView(this) }
        val login=Button(this).apply { text="Entrar";root.addView(this) }
        val reset=Button(this).apply { text="Recuperar senha";root.addView(this) }
        val logout=Button(this).apply { text="Sair da conta";root.addView(this) }
        val preferences=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;visibility=View.GONE;root.addView(this) }
        val preferenceButton=Button(this).apply { text="Configurar alertas pelo WhatsApp";preferences.addView(this) }
        val form=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;visibility=View.GONE;preferences.addView(this) }
        fun preferenceLabel(value:String)=TextView(this).apply { text=value;setPadding(0,8,0,8);form.addView(this) }
        preferenceLabel("Recurso Premium futuro. O envio automático ainda não está ativo. Use seu WhatsApp comum ou Business.")
        val number=EditText(this).apply { hint="+55 (DD) 9XXXX-XXXX";inputType=InputType.TYPE_CLASS_PHONE;form.addView(this) }
        val consent=CheckBox(this).apply { text="Autorizo guardar meu número e minha preferência para futuros alertas de bases policiais.";form.addView(this) }
        val save=Button(this).apply { text="Salvar preferência";form.addView(this) }
        val clear=Button(this).apply { text="Limpar número e cancelar preferência";form.addView(this) }
        val preferenceStatus=TextView(this).apply { preferences.addView(this) }
        val db=runCatching { FirebaseFirestore.getInstance() }.getOrNull()
        var loadedUid:String?=null
        var ready=false
        var generation=0
        fun loadPreferences(uid:String) {
            val ticket=++generation
            loadedUid=uid;ready=false;number.text.clear();consent.isChecked=false
            form.visibility=View.GONE;preferenceButton.isEnabled=false
            preferenceStatus.text="Carregando preferência…"
            val ref=db?.collection("vehicle_profiles")?.document(uid)
            if(ref==null){preferenceStatus.text="Firebase indisponível.";return}
            ref.get().addOnCompleteListener(this) { task ->
                if(ticket!=generation||a.currentUser?.uid!=uid)return@addOnCompleteListener
                if(!task.isSuccessful){preferenceStatus.text="Não foi possível carregar. Reabra o perfil para tentar novamente.";return@addOnCompleteListener}
                val doc=task.result
                number.setText(doc?.getString("whatsapp_business_number").orEmpty())
                consent.isChecked=doc?.getBoolean("whatsapp_police_alerts_opt_in")==true
                ready=true;preferenceButton.isEnabled=true
                preferenceButton.text=if(consent.isChecked) "WhatsApp configurado · editar preferência" else "Configurar alertas pelo WhatsApp"
                form.visibility=if(doc?.getTimestamp("whatsapp_preference_updated_at")==null) View.VISIBLE else View.GONE
                preferenceStatus.text=if(consent.isChecked) "Preferência salva. Envio automático ainda não disponível." else ""
            }
        }
        preferenceButton.setOnClickListener { if(ready)form.visibility=if(form.visibility==View.VISIBLE)View.GONE else View.VISIBLE }
        fun persistPreference(cancel:Boolean) {
            val uid=a.currentUser?.uid?:return
            if(!ready||loadedUid!=uid)return
            val raw=number.text.toString().filter { it.isDigit() }
            val national=if(raw.startsWith("55")&&raw.length in 12..13)raw.drop(2) else raw
            if(!cancel&&(national.length !in 10..11||!consent.isChecked)){preferenceStatus.text="Informe um número brasileiro com DDD e autorize o cadastro.";return}
            val value=if(cancel) "" else "+55"+national
            val ref=db?.collection("vehicle_profiles")?.document(uid)?:return
            save.isEnabled=false;clear.isEnabled=false
            val ticket=generation
            ref.set(mapOf("whatsapp_business_number" to value,"whatsapp_police_alerts_opt_in" to !cancel,"whatsapp_alerts_status" to if(cancel)"not_opted_in" else "pending_official_integration","whatsapp_preference_updated_at" to FieldValue.serverTimestamp()),SetOptions.merge()).addOnCompleteListener(this) { task ->
                if(ticket!=generation||a.currentUser?.uid!=uid)return@addOnCompleteListener
                save.isEnabled=true;clear.isEnabled=true
                if(task.isSuccessful){
                    number.setText(value);consent.isChecked=!cancel;form.visibility=View.GONE
                    preferenceButton.text=if(cancel)"Configurar alertas pelo WhatsApp" else "WhatsApp configurado · editar preferência"
                    preferenceStatus.text=if(cancel)"Preferência cancelada." else "Preferência salva. Nenhuma mensagem será enviada nesta fase."
                }else preferenceStatus.text="Não foi possível salvar. Confira a conexão e tente novamente."
            }
        }
        save.setOnClickListener { persistPreference(false) }
        clear.setOnClickListener { persistPreference(true) }
        fun refresh() {
            val user=a.currentUser
            status.text=if(user==null) "Entre com sua conta existente" else "Conta conectada" + if(user.isEmailVerified) " • e-mail verificado" else " • e-mail ainda não verificado"
            login.isEnabled=user==null;reset.isEnabled=user==null;logout.isEnabled=user!=null
            preferences.visibility=if(user==null)View.GONE else View.VISIBLE
            if(user==null){generation++;loadedUid=null;ready=false;number.text.clear();consent.isChecked=false;form.visibility=View.GONE;preferenceStatus.text=""}
            else if(loadedUid!=user.uid){save.isEnabled=true;clear.isEnabled=true;loadPreferences(user.uid)}
        }
        listener=FirebaseAuth.AuthStateListener { if(!isDestroyed) refresh() }.also { a.addAuthStateListener(it) }
        login.setOnClickListener {
            val address=email.text.toString().trim();val secret=password.text.toString()
            if(address.isBlank()||secret.isBlank()) {status.text="Preencha e-mail e senha.";return@setOnClickListener}
            login.isEnabled=false;status.text="Entrando…";password.text.clear()
            a.signInWithEmailAndPassword(address,secret).addOnCompleteListener(this) {
                refresh()
                if(!it.isSuccessful) status.text="Não foi possível entrar. Confira as credenciais, a conexão e a configuração."
            }
        }
        reset.setOnClickListener {
            val address=email.text.toString().trim()
            if(address.isBlank()) {status.text="Informe seu e-mail.";return@setOnClickListener}
            reset.isEnabled=false
            a.sendPasswordResetEmail(address).addOnCompleteListener(this) {
                reset.isEnabled=true
                status.text=if(it.isSuccessful) "Se a conta estiver cadastrada, siga as instruções enviadas." else "Não foi possível solicitar a recuperação. Tente novamente."
            }
        }
        logout.setOnClickListener { a.signOut();password.text.clear();refresh() }
        label("Login não concede acesso administrativo por si só. A preferência do WhatsApp é privada e só pode ser alterada pelo titular da conta.")
        refresh()
    }
    override fun onDestroy() { listener?.let { auth?.removeAuthStateListener(it) };super.onDestroy() }
}
