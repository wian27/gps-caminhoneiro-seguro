package com.gpscaminhoneiroseguro

import android.app.AlertDialog
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.text.InputFilter
import android.widget.*
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.GeoPoint
import com.google.firebase.firestore.Source
import org.json.JSONObject
import java.util.UUID

/** Explicit, private field-test feedback; no passive tracking or log collection. */
class NativeIssueReportActivity : GpsActivity() {
    private val codes = listOf("route","gps","alerts","offline","account","community","map","other")
    private val labels = listOf("Rota e instruções","Localização / GNSS","Alertas e áudio","Modo offline","Login / perfil","Comunidade","Mapa e pontos","Outro")
    private val prefs by lazy { getSharedPreferences("native_issue_draft", MODE_PRIVATE) }
    private lateinit var category: Spinner
    private lateinit var description: EditText
    private lateinit var location: CheckBox
    private lateinit var status: TextView
    private lateinit var save: Button
    private lateinit var share: Button
    private lateinit var send: Button
    private lateinit var discard: Button
    private var saved: JSONObject? = null
    private var busy = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padding = (20 * resources.displayMetrics.density).toInt()
            setPadding(padding,padding,padding,padding)
        }
        fun label(value: String) = TextView(this).apply { text = value; textSize = 16f; root.addView(this) }
        label("Reportar problema • Motoristas em teste")
        label("Preencha somente com o veículo parado ou por um passageiro. Não informe CPF, senhas, telefone ou dados de terceiros.")
        category = Spinner(this).apply {
            adapter = ArrayAdapter(this@NativeIssueReportActivity, android.R.layout.simple_spinner_dropdown_item, labels)
            root.addView(this)
        }
        description = EditText(this).apply {
            hint = "O que aconteceu? Como reproduzir?"
            minLines = 4
            filters = arrayOf(InputFilter.LengthFilter(1000))
            root.addView(this)
        }
        location = CheckBox(this).apply {
            text = "Incluir minha posição GNSS atual neste relato (opcional)"
            isChecked = false
            root.addView(this)
        }
        label("Versão do aplicativo, versão do Android e estado do monitoramento serão incluídos. Você pode salvar sem internet e compartilhar manualmente; o envio remoto requer conta e Firebase configurado.")
        status = label("")
        fun action(title: String, click: () -> Unit) = Button(this).apply {
            text = title; setOnClickListener { click() }; root.addView(this)
        }
        save = action("Salvar relato no aparelho") { saveDraft() }.apply { tone(ActionTone.SAVE) }
        share = action("Compartilhar relato salvo") { shareDraft() }
        send = action("Enviar relato salvo à equipe") { sendDraft() }
        discard = action("Apagar relato local") {
            ActionDialog(this,ActionTone.CANCEL).setMessage("Apagar o relato deste aparelho? Cópias já compartilhadas ou enviadas não serão apagadas.")
                .setNegativeButton("Cancelar",null).setPositiveButton("Apagar") { _,_ -> clearDraft(); status.text = "Relato local apagado." }.show()
        }
        val admin = action("Consultar relatos da equipe") { showAdminReports() }
        admin.visibility = android.view.View.GONE
        if (FirebaseApp.getApps(this).isNotEmpty()) {
            val uid = runCatching { FirebaseAuth.getInstance().currentUser?.uid }.getOrNull()
            if (uid != null) runCatching {
                FirebaseFirestore.getInstance().collection("admin_users").document(uid).get(Source.SERVER)
                    .addOnSuccessListener(this) { doc ->
                        if (FirebaseAuth.getInstance().currentUser?.uid == uid && doc.getString("role") in listOf("master","admin"))
                            admin.visibility = android.view.View.VISIBLE
                    }
            }
        }
        setForm(ScrollView(this).apply { addView(root) })
        saved = prefs.getString("draft",null)?.let { runCatching { JSONObject(it) }.getOrNull() }
        saved?.let {
            category.setSelection(codes.indexOf(it.optString("category")).coerceAtLeast(0))
            description.setText(it.optString("description"))
            status.text = "Relato salvo: " + it.optString("id") + if (it.has("latitude")) " • inclui posição." else " • sem posição."
        }
        refresh()
    }

    private fun refresh() {
        val locked = saved != null || busy
        category.isEnabled = !locked; description.isEnabled = !locked; location.isEnabled = !locked
        save.isEnabled = !locked; share.isEnabled = saved != null && !busy
        send.isEnabled = saved != null && !busy; discard.isEnabled = saved != null && !busy
    }

    private fun saveDraft() {
        val text = description.text.toString().trim()
        if (text.length !in 5..1000) { status.text = "Descreva o problema em 5 a 1000 caracteres."; return }
        val fix = if (location.isChecked) NativeGnss.currentFix() else null
        if (location.isChecked && fix == null) { status.text = "Sem posição recente. Desmarque a opção ou aguarde uma posição com o veículo parado."; return }
        val version = runCatching { packageManager.getPackageInfo(packageName,0).versionName }.getOrNull() ?: "desconhecida"
        val obj = JSONObject().put("id",UUID.randomUUID().toString()).put("category",codes[category.selectedItemPosition])
            .put("description",text).put("app_version",version).put("android_api",Build.VERSION.SDK_INT)
            .put("monitoring",NavigationLocationService.nativeMonitoringActive).put("gnss_recent",NativeGnss.positionFresh())
        if (fix != null) obj.put("latitude",fix.latitude).put("longitude",fix.longitude)
        if (!prefs.edit().putString("draft",obj.toString()).commit()) { status.text="Não foi possível salvar."; return }
        saved = obj
        status.text = "Relato salvo no aparelho. " + if(fix != null) "Inclui posição." else "Sem posição."
        refresh()
    }

    private fun clearDraft() {
        if (!prefs.edit().remove("draft").commit()) { status.text="Não foi possível apagar."; return }
        saved = null; description.text.clear(); location.isChecked = false; refresh()
    }

    private fun formatted(d: JSONObject): String = buildString {
        append("GPS Caminhoneiro Seguro • Relato de teste\n")
        append("ID: ").append(d.optString("id")).append("\n")
        append("Categoria: ").append(d.optString("category")).append("\n")
        append(d.optString("description")).append("\n")
        append("APK: ").append(d.optString("app_version")).append(" • Android API ").append(d.optInt("android_api")).append("\n")
        append("Monitoramento: ").append(d.optBoolean("monitoring")).append(" • GNSS recente: ").append(d.optBoolean("gnss_recent"))
        if (d.has("latitude")) append("\nPosição: ").append(d.optDouble("latitude")).append(", ").append(d.optDouble("longitude"))
    }

    private fun shareDraft() {
        val d = saved ?: return
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"; putExtra(Intent.EXTRA_TEXT,formatted(d))
        },"Escolher destinatário do relato"))
    }

    private fun sendDraft() {
        val d = saved ?: return
        if (FirebaseApp.getApps(this).isEmpty()) { status.text = "Firebase não configurado. Use Compartilhar relato salvo."; return }
        val auth = runCatching { FirebaseAuth.getInstance() }.getOrNull() ?: return
        val uid = auth.currentUser?.uid ?: run { status.text="Entre em Meu perfil ou compartilhe manualmente.";return }
        if (d.has("owner") && d.optString("owner") != uid) { status.text="Este relato está vinculado a outra conta. Não será enviado.";return }
        ActionDialog(this,ActionTone.SAVE).setTitle("Enviar relato privado?")
            .setMessage("A equipe autorizada poderá ler a descrição e os dados técnicos"+(if(d.has("latitude"))", inclusive a posição informada." else "."))
            .setNegativeButton("Cancelar",null).setPositiveButton("Enviar") { _,_ -> upload(d,uid,auth) }.show()
    }

    private fun upload(d:JSONObject,uid:String,auth:FirebaseAuth) {
        if (busy || auth.currentUser?.uid != uid) return
        d.put("owner",uid)
        if (!prefs.edit().putString("draft",d.toString()).commit()) { status.text="Não foi possível salvar a vinculação.";return }
        busy = true; refresh(); status.text="Aguardando confirmação do servidor. Se ficar offline, o relato continua salvo."
        val ref = FirebaseFirestore.getInstance().collection("native_issue_reports").document(d.getString("id"))
        val payload = mutableMapOf<String,Any>(
            "user_id" to uid,"category" to d.getString("category"),"description" to d.getString("description"),
            "app_version" to d.getString("app_version"),"android_api" to d.getInt("android_api"),
            "monitoring" to d.getBoolean("monitoring"),"gnss_recent" to d.getBoolean("gnss_recent"),
            "created_at" to FieldValue.serverTimestamp())
        if (d.has("latitude")) payload["location"] = GeoPoint(d.getDouble("latitude"),d.getDouble("longitude"))
        // Creation is immutable. A retry with the same UUID cannot duplicate the report.
        ref.set(payload).addOnCompleteListener(this) { task ->
            if (task.isSuccessful) completeUpload()
            else ref.get(Source.SERVER).addOnCompleteListener(this) { read ->
                if (read.isSuccessful && read.result?.getString("user_id") == uid) completeUpload()
                else { busy=false; refresh(); status.text="Envio não confirmado. Relato preservado; tente novamente ou compartilhe." }
            }
        }
    }

    private fun completeUpload() {
        busy=false; clearDraft(); status.text="Envio confirmado pelo servidor. Obrigado por ajudar nos testes."
    }

    private fun showAdminReports() {
        val auth = FirebaseAuth.getInstance()
        val uid = auth.currentUser?.uid ?: return
        FirebaseFirestore.getInstance().collection("native_issue_reports").orderBy("created_at",com.google.firebase.firestore.Query.Direction.DESCENDING)
            .limit(50).get(Source.SERVER).addOnCompleteListener(this) { task ->
                if (auth.currentUser?.uid != uid || !task.isSuccessful) { status.text="Consulta indisponível ou sem autorização.";return@addOnCompleteListener }
                val items=task.result?.documents.orEmpty()
                val text=items.joinToString("\n\n") { doc ->
                    val point=doc.getGeoPoint("location")
                    doc.id+" • "+doc.getString("category")+" • "+doc.getString("app_version")+"\n"+
                        doc.getString("description")+(if(point!=null)"\nPosição: "+point.latitude+", "+point.longitude else "")
                }
                val view=TextView(this).apply { this.text=text.ifBlank { "Nenhum relato." };setPadding(20,20,20,20);setTextIsSelectable(true) }
                AlertDialog.Builder(this).setTitle("Últimos relatos privados").setView(ScrollView(this).apply{addView(view)})
                    .setPositiveButton("Fechar",null).show()
            }
    }
}
