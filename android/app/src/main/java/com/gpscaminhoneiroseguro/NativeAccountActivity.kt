package com.gpscaminhoneiroseguro

import android.app.Activity
import android.os.Bundle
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
        label("Minha conta • GPS Caminhoneiro Seguro")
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
        fun refresh() {
            val user=a.currentUser
            status.text=if(user==null) "Entre com sua conta existente" else "Conta conectada" + if(user.isEmailVerified) " • e-mail verificado" else " • e-mail ainda não verificado"
            login.isEnabled=user==null;reset.isEnabled=user==null;logout.isEnabled=user!=null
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
        label("Login não concede acesso administrativo por si só. Esta versão não grava dados no Firestore nem altera regras.")
        refresh()
    }
    override fun onDestroy() { listener?.let { auth?.removeAuthStateListener(it) };super.onDestroy() }
}
