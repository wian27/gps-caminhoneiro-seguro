package com.gpscaminhoneiroseguro

import android.content.Intent
import com.google.firebase.firestore.Source
import android.os.Bundle
import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.ClearCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.GoogleAuthProvider
import android.view.View
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.SetOptions
import android.text.InputType
import android.widget.*
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth

/** Existing-account authentication, disabled until the matching Android Firebase app is configured. */
class NativeAccountActivity:GpsActivity() {
    private var auth:FirebaseAuth?=null
    private var listener:FirebaseAuth.AuthStateListener?=null
    private var googleRequest:CancellationSignal?=null
    private var refreshAdminAccess:(()->Unit)?=null
    private var clearAdminAccess:(()->Unit)?=null
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24) }
        fun label(s:String)=TextView(this).apply { text=s;textSize=16f;setPadding(0,12,0,12);root.addView(this) }
        label("Meu perfil • GPS Caminhoneiro Seguro")
        setForm(ScrollView(this).apply { addView(root) })
        if(FirebaseApp.getApps(this).isEmpty()) {
            label("A integração Firebase ainda não está configurada para esta versão experimental. O monitoramento offline permanece disponível.")
            return
        }
        val a=runCatching { FirebaseAuth.getInstance() }.getOrNull() ?: run { label("Autenticação indisponível.");return }
        auth=a;a.useAppLanguage()
        val status=label("Consultando sessão…")
        val email=EditText(this).apply { hint="E-mail";inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS;root.addView(this) }
        val password=EditText(this).apply { hint="Senha";inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD;root.addView(this) }
        val login=Button(this).apply { text="Entrar com e-mail";root.addView(this) }
        val google=Button(this).apply { text="Entrar com Google";root.addView(this) }
        val googleClientResource=resources.getIdentifier("default_web_client_id","string",packageName)
        val googleClient=if(googleClientResource!=0) getString(googleClientResource) else ""
        val manager=CredentialManager.create(this)
        var signingIn=false
        val register=Button(this).apply { text="Criar conta com e-mail";root.addView(this) }
        val verify=Button(this).apply { text="Enviar e-mail de verificação";root.addView(this) }
        val reset=Button(this).apply { text="Recuperar senha";root.addView(this) }
        val logout=Button(this).apply { text="Sair da conta";root.addView(this) }
        val preferences=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;visibility=View.GONE;root.addView(this) }
        val preferenceButton=Button(this).apply { text="Configurar alertas pelo WhatsApp";preferences.addView(this) }
        val form=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;visibility=View.GONE;preferences.addView(this) }
        fun preferenceLabel(value:String)=TextView(this).apply { text=value;setPadding(0,8,0,8);form.addView(this) }
        preferenceLabel("Recurso Premium futuro. O envio automático ainda não está ativo. Use seu WhatsApp comum ou Business.")
        val number=EditText(this).apply { hint="+55 (DD) 9XXXX-XXXX";inputType=InputType.TYPE_CLASS_PHONE;form.addView(this) }
        val consent=CheckBox(this).apply { text="Autorizo guardar meu número e minha preferência para futuros alertas de bases policiais.";form.addView(this) }
        val save=Button(this).apply { text="Salvar preferência";tone(ActionTone.SAVE);form.addView(this) }
        val clear=Button(this).apply { text="Limpar número e cancelar preferência";tone(ActionTone.CANCEL);form.addView(this) }
        val preferenceStatus=TextView(this).apply { preferences.addView(this) }
        val db=runCatching { FirebaseFirestore.getInstance() }.getOrNull()
        val admin=Button(this).apply { text="Gerenciamento e auditoria";visibility=View.GONE;root.addView(this) }
        var adminGeneration=0
        fun clearAdmin() { adminGeneration++;admin.visibility=View.GONE;admin.isEnabled=false }
        fun checkAdmin() {
            clearAdmin()
            val uid=a.currentUser?.uid?:return
            val ticket=adminGeneration
            db?.collection("admin_users")?.document(uid)?.get(Source.SERVER)?.addOnCompleteListener(this) { task ->
                if(ticket!=adminGeneration||a.currentUser?.uid!=uid||!task.isSuccessful)return@addOnCompleteListener
                val role=task.result?.get("role") as? String
                if(NativeAdminAccess.isAllowed(role)){admin.visibility=View.VISIBLE;admin.isEnabled=true}
            }
        }
        refreshAdminAccess={ checkAdmin() }
        clearAdminAccess={ clearAdmin() }
        admin.setOnClickListener { startActivity(Intent(this,NativeAdminActivity::class.java)) }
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
            checkAdmin()
            status.text=if(user==null) "Entre com sua conta existente" else "Conta conectada" + if(user.isEmailVerified) " • e-mail verificado" else " • e-mail ainda não verificado"
            login.isEnabled=user==null&&!signingIn
            google.isEnabled=user==null&&!signingIn&&googleClient.isNotBlank()
            reset.isEnabled=user==null&&!signingIn;logout.isEnabled=user!=null&&!signingIn
            register.isEnabled=user==null&&!signingIn
            verify.visibility=if(user!=null&&!user.isEmailVerified)View.VISIBLE else View.GONE
            verify.isEnabled=!signingIn
            email.isEnabled=user==null&&!signingIn;password.isEnabled=user==null&&!signingIn
            if(user==null&&googleClient.isBlank()&&!signingIn)status.text="Entre com e-mail e senha. Google indisponível nesta compilação: falta configuração OAuth."
            preferences.visibility=if(user==null)View.GONE else View.VISIBLE
            if(user==null){generation++;loadedUid=null;ready=false;number.text.clear();consent.isChecked=false;form.visibility=View.GONE;preferenceStatus.text=""}
            else if(loadedUid!=user.uid){
                save.isEnabled=true;clear.isEnabled=true;loadPreferences(user.uid)
                // Same directory as registrarUsuarioNoDiretorio in the web client.
                if(db!=null) {
                    val ref=db.collection("registered_users").document(user.uid)
                    val now=FieldValue.serverTimestamp()
                    db.runTransaction { tx ->
                        val existing=tx.get(ref)
                        val profile=mutableMapOf<String,Any>("uid" to user.uid,"email" to user.email.orEmpty().take(254),
                            "display_name" to user.displayName.orEmpty().take(120),"last_seen_at" to now,"updated_at" to now)
                        if(!existing.exists())profile["created_at"]=now
                        tx.set(ref,profile,SetOptions.merge())
                    }
                }
            }
        }
        listener=FirebaseAuth.AuthStateListener { if(!isDestroyed) refresh() }.also { a.addAuthStateListener(it) }
        login.setOnClickListener {
            val address=email.text.toString().trim();val secret=password.text.toString()
            if(address.isBlank()||secret.isBlank()) {status.text="Preencha e-mail e senha.";return@setOnClickListener}
            signingIn=true;refresh();status.text="Entrando…";password.text.clear()
            a.signInWithEmailAndPassword(address,secret).addOnCompleteListener(this) {
                signingIn=false;refresh()
                if(!it.isSuccessful) status.text="Não foi possível entrar. Confira as credenciais, a conexão e a configuração."
            }
        }
        register.setOnClickListener {
            val address=email.text.toString().trim();val secret=password.text.toString()
            if(!android.util.Patterns.EMAIL_ADDRESS.matcher(address).matches()||secret.length<6){
                status.text="Informe um e-mail válido e uma senha com pelo menos seis caracteres.";return@setOnClickListener
            }
            ActionDialog(this,ActionTone.SAVE).setTitle("Criar conta?")
                .setMessage("Use o mesmo método de acesso da sua conta existente. Se ainda não tem conta, confirme a criação para "+address+".")
                .setNegativeButton("Cancelar",null).setPositiveButton("Criar"){_,_->
                    if(signingIn||a.currentUser!=null)return@setPositiveButton
                    signingIn=true;refresh();password.text.clear();status.text="Criando conta…"
                    a.createUserWithEmailAndPassword(address,secret).addOnCompleteListener(this){task->
                        signingIn=false;refresh()
                        if(task.isSuccessful){
                            status.text="Conta criada. Você pode solicitar a verificação do e-mail."
                        } else status.text="Não foi possível criar a conta. Se já possui cadastro, entre ou recupere a senha."
                    }
                }.show()
        }
        verify.setOnClickListener {
            val user=a.currentUser?:return@setOnClickListener
            val uid=user.uid
            verify.isEnabled=false
            user.reload().addOnCompleteListener(this){ reload->
                if(a.currentUser?.uid!=uid){refresh();return@addOnCompleteListener}
                if(reload.isSuccessful&&a.currentUser?.isEmailVerified==true){refresh();return@addOnCompleteListener}
                user.sendEmailVerification().addOnCompleteListener(this){ task->
                    refresh()
                    status.text=if(task.isSuccessful)"Verificação enviada. Confira a caixa de entrada e reabra o perfil." else "Não foi possível enviar agora. Tente novamente mais tarde."
                }
            }
        }
        google.setOnClickListener {
            if(signingIn||a.currentUser!=null||googleClient.isBlank())return@setOnClickListener
            signingIn=true;refresh();status.text="Escolha sua conta Google…"
            val request=GetCredentialRequest.Builder().addCredentialOption(
                GetGoogleIdOption.Builder().setServerClientId(googleClient)
                    .setFilterByAuthorizedAccounts(false).setAutoSelectEnabled(false).build()
            ).build()
            val signal=CancellationSignal()
            googleRequest=signal
            fun failed(message:String) {
                googleRequest=null;signingIn=false
                if(!isDestroyed){refresh();status.text=message}
            }
            try {
                manager.getCredentialAsync(this,request,signal,ContextCompat.getMainExecutor(this),
                    object:CredentialManagerCallback<GetCredentialResponse,GetCredentialException>{
                        override fun onResult(result:GetCredentialResponse) {
                            if(isDestroyed||signal.isCanceled)return
                            val c=result.credential
                            if(c !is CustomCredential||c.type!=GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                                failed("Credencial Google não reconhecida.");return
                            }
                            val token=runCatching{GoogleIdTokenCredential.createFrom(c.data).idToken}.getOrNull()
                            if(token.isNullOrBlank()){failed("Não foi possível validar a conta Google.");return}
                            googleRequest=null
                            a.signInWithCredential(GoogleAuthProvider.getCredential(token,null)).addOnCompleteListener(this@NativeAccountActivity){task->
                                signingIn=false;refresh()
                                if(!task.isSuccessful) status.text="Não foi possível entrar com Google. Confira a conexão e a configuração. Se já possui conta, entre com seu método original."
                            }
                        }
                        override fun onError(e:GetCredentialException) {
                            failed(if(e is GetCredentialCancellationException)"Login Google cancelado." else "Login Google indisponível. Confira Google Play Services, conexão e configuração do APK.")
                        }
                    })
            } catch(_:Exception){failed("Não foi possível abrir o login Google.")}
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
        logout.setOnClickListener {
            a.signOut();password.text.clear();refresh()
            runCatching {
                manager.clearCredentialStateAsync(ClearCredentialStateRequest(),null,ContextCompat.getMainExecutor(this),
                    object:CredentialManagerCallback<Void?,ClearCredentialException>{
                        override fun onResult(result:Void?)=Unit
                        override fun onError(e:ClearCredentialException)=Unit
                    })
            }
        }
        label("Ao entrar, seu nome e e-mail integram o mesmo diretório de usuários da versão web.")
        label("Login não concede acesso administrativo por si só. A preferência do WhatsApp é privada e só pode ser alterada pelo titular da conta.")
        refresh()
    }
    override fun onResume() { super.onResume();refreshAdminAccess?.invoke() }
    override fun onStop() { clearAdminAccess?.invoke();super.onStop() }
    override fun onDestroy() { googleRequest?.cancel();listener?.let { auth?.removeAuthStateListener(it) };super.onDestroy() }
}
