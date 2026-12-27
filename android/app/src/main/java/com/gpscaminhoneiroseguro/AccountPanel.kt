package com.gpscaminhoneiroseguro

import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.InputType
import android.text.method.PasswordTransformationMethod
import android.view.Gravity
import android.view.View
import android.widget.*
import androidx.core.widget.doAfterTextChanged
import kotlin.math.roundToInt

/** Session identity stays visible even when a request reports an error. */
internal class AccountPanel(private val screen:GpsActivity) {
    private val colors=screen.palette
    private fun dp(n:Int)=(n*screen.resources.displayMetrics.density).roundToInt()
    private fun column()=LinearLayout(screen).apply { orientation=LinearLayout.VERTICAL }
    private fun surface(fill:Int,r:Int,outline:Boolean=false)=GradientDrawable().apply {
        setColor(fill);cornerRadius=dp(r).toFloat()
        if(outline)setStroke(dp(1),this@AccountPanel.colors.border)
    }
    private fun label(value:String,size:Int=15,color:Int=colors.muted,bold:Boolean=false)=TextView(screen).apply {
        text=value;textSize=size.toFloat();setTextColor(color)
        if(bold)setTypeface(typeface,Typeface.BOLD)
    }
    private fun action(value:String,primary:Boolean=false)=Button(screen).apply {
        text=value;isAllCaps=false
        textSize=16f
        if(primary)tone(ActionTone.SAVE)
        else {
            minHeight=dp(49)
            background=surface(colors.surface,12,true)
            setTextColor(colors.accent)
            setPadding(dp(12),dp(9),dp(12),dp(9))
        }
    }
    private fun input(hintText:String,type:Int)=EditText(screen).apply {
        setSingleLine()
        inputType=type
        hint=hintText
        setTextColor(colors.ink);setHintTextColor(colors.muted)
        textSize=16f;minHeight=dp(52)
        setPadding(dp(14),dp(10),dp(14),dp(10))
        background=surface(colors.surface,12,true)
    }
    private fun LinearLayout.row(item:View,top:Int=0) {
        addView(item,LinearLayout.LayoutParams(-1,-2).apply { topMargin=dp(top) })
    }
    private val content=column()
    val root=ScrollView(screen).apply { setBackgroundColor(colors.canvas);addView(content) }
    private val session=LinearLayout(screen)
    private val identity=label("",19,colors.ink,true)
    private val address=label("",15,colors.ink)
    private val verification=label("",14)
    private val icon=ImageView(screen)
    private val form=column()
    private val account=column()
    val status=label("",15,colors.warning)
    val email=input("Seu e-mail",InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
    val password=input("Sua senha",InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD)
    private var senhaVisivel=false
    private val reveal=ImageButton(screen).apply {
        background=null
        contentDescription="Mostrar senha"
        setPadding(dp(12),dp(12),dp(12),dp(12))
        scaleType=ImageView.ScaleType.FIT_CENTER
    }
    private fun definirSenhaVisivel(show:Boolean) {
        val start=password.selectionStart.coerceIn(0,password.length())
        val end=password.selectionEnd.coerceIn(0,password.length())
        senhaVisivel=show
        password.transformationMethod=if(show)null else PasswordTransformationMethod.getInstance()
        password.setSelection(start,end)
        reveal.contentDescription=if(show)"Ocultar senha" else "Mostrar senha"
        reveal.setImageDrawable(TruckIcons.Icon(
            "M2 12Q6 5 12 5Q18 5 22 12Q18 19 12 19Q6 19 2 12Z M9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12"+
                (if(show)" M3 3L21 21" else ""),colors.muted))
    }
    val login=action("Entrar com e-mail",true)
    val google=action("Entrar com Google")
    val register=action("Criar conta com e-mail")
    val reset=action("Recuperar senha")
    val verify=action("Enviar e-mail de verificação")
    val reload=action("Já verifiquei meu e-mail")
    val logout=action("Sair da conta").apply { setTextColor(colors.danger) }
    val admin=action("Gerenciamento e auditoria").apply { visibility=View.GONE }
    val preferences=column()
    val preferenceButton=action("Configurar alertas pelo WhatsApp")
    val vehicle=action(if(screen.intent.getBooleanExtra("returnToVehicle",false))"Voltar ao veículo" else "Meu veículo",true)
    private val footer=label("",13)
    init {
        content.setPadding(dp(18),dp(8),dp(18),dp(24))
        val head=LinearLayout(screen).apply {
            gravity=Gravity.CENTER_VERTICAL
            addView(ImageButton(screen).apply {
                background=null
                contentDescription="Voltar"
                setPadding(dp(11),dp(11),dp(11),dp(11))
                scaleType=ImageView.ScaleType.FIT_CENTER
                setImageDrawable(TruckIcons.Icon("M20 12H4 M11 5L4 12L11 19",colors.ink))
                setOnClickListener { screen.finish() }
            },dp(48),dp(48))
            addView(label("Meu perfil",23,colors.ink,true))
        }
        content.row(head)
        session.setPadding(dp(15),dp(18),dp(15),dp(18))
        session.gravity=Gravity.CENTER_VERTICAL
        session.addView(icon,dp(34),dp(34))
        session.addView(column().apply {
            setPadding(dp(13),0,0,0)
            row(identity);row(address,3);row(verification,3)
        },LinearLayout.LayoutParams(0,-2,1f))
        content.row(session,12)
        status.accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
        status.visibility=View.GONE
        status.doAfterTextChanged { status.visibility=if(it.isNullOrBlank())View.GONE else View.VISIBLE }
        content.row(status,10)
        content.row(form)
        form.row(label("E-mail",15,colors.ink,true),20)
        form.row(email,6)
        form.row(label("Senha",15,colors.ink,true),14)
        password.setPadding(dp(14),dp(10),dp(56),dp(10))
        password.isSaveEnabled=false
        form.row(FrameLayout(screen).apply {
            addView(password,FrameLayout.LayoutParams(-1,-2))
            addView(reveal,FrameLayout.LayoutParams(dp(48),dp(48),Gravity.END or Gravity.CENTER_VERTICAL))
        },6)
        definirSenhaVisivel(false)
        reveal.setOnClickListener { definirSenhaVisivel(!senhaVisivel) }
        form.row(login,4)
        form.row(google,8)
        form.row(reset,12)
        form.row(register,8)
        content.row(account)
        account.row(vehicle,16)
        account.row(verify,10)
        account.row(reload,8)
        preferences.row(preferenceButton)
        account.row(preferences,12)
        account.row(admin,10)
        account.row(logout,18)
        content.row(footer,18)
        show(null,false,false,false,false)
    }
    fun show(userEmail:String?,connected:Boolean,verified:Boolean,busy:Boolean,googleAvailable:Boolean) {
        identity.text=if(connected)"Você está logado" else "Você não está logado"
        address.text=if(connected)userEmail?.takeIf { it.isNotBlank() }?:"Conta conectada" else "Entre com a mesma conta que usa no GPS Web."
        verification.visibility=if(connected)View.VISIBLE else View.GONE
        verification.text=if(verified)"E-mail verificado" else "Verificação de e-mail pendente"
        verification.setTextColor(if(verified)colors.accent else colors.warning)
        session.background=surface(if(connected)colors.selected else colors.surface,18,!connected)
        val person="M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7 M4 21Q4 14 12 14"
        icon.setImageDrawable(TruckIcons.Icon(person+if(connected)" M14 18L17 21L22 15" else " Q20 14 20 21",if(connected)colors.accent else colors.muted))
        form.visibility=if(connected)View.GONE else View.VISIBLE
        account.visibility=if(connected)View.VISIBLE else View.GONE
        if(connected) {
            password.text.clear();email.text.clear();definirSenhaVisivel(false)
        }
        if(busy) definirSenhaVisivel(false)
        for(control in listOf(email,password,login,register,reset,google,reveal,logout,verify,reload))control.isEnabled=!busy
        google.visibility=if(googleAvailable)View.VISIBLE else View.GONE
        verify.visibility=if(connected && !verified)View.VISIBLE else View.GONE
        reload.visibility=verify.visibility
        footer.text=if(connected)"O GPS usa a mesma conta no Android e na web. Apenas você pode alterar sua preferência de WhatsApp."
            else "Ao entrar, seu nome e e-mail passam a fazer parte do diretório de usuários do GPS Caminhoneiro Seguro."
    }
}
