package com.gpscaminhoneiroseguro

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.core.content.ContextCompat

/** Experimental native screen. No WebView, login, routing or network required. */
class NativeMonitorActivity : Activity() {
    private lateinit var status: TextView
    private lateinit var gnssStatus: TextView
    private lateinit var motionStatus: TextView
    private lateinit var start: Button
    private lateinit var stop: Button
    private val handler = Handler(Looper.getMainLooper())
    private var requestedStart = false
    private val refresh = object : Runnable {
        override fun run() {
            val active = NavigationLocationService.nativeMonitoringActive
            status.text = if (active && !NativeGnss.positionFresh()) "Aguardando posição GNSS recente"
                else if (active) NavigationLocationService.nativeStatus
                else "Monitoramento desligado. Inicie antes de dirigir."
            gnssStatus.text = if (active) NativeGnss.summary() else "Inicie o monitoramento para ver os satélites."
            motionStatus.text = if (active) NavigationLocationService.nativeMotion?.summary() ?: "Aguardando sensores" else "Monitoramento desligado"
            start.isEnabled = !active
            stop.isEnabled = active
            handler.postDelayed(this, 1000L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(24), dp(24), dp(24))
            setBackgroundColor(Color.rgb(14, 34, 29))
        }
        fun label(value: String, size: Float): TextView = TextView(this).apply {
            text = value; textSize = size; setTextColor(Color.WHITE)
            setPadding(0, dp(10), 0, dp(10))
        }
        root.addView(label("GPS Caminhoneiro Seguro", 27f))
        root.addView(label("ANDROID NATIVO • VERSÃO EXPERIMENTAL", 14f))
        status = label("Monitoramento desligado.", 22f).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(24), dp(16), dp(24))
            setBackgroundColor(Color.rgb(28, 64, 51))
        }
        root.addView(status)
        root.addView(label("Diagnóstico GNSS", 20f))
        gnssStatus = label("Inicie o monitoramento para ver os satélites.", 16f)
        root.addView(gnssStatus)
        root.addView(label("Sensores e movimento", 20f))
        motionStatus = label("Monitoramento desligado", 16f)
        root.addView(motionStatus)
        start = Button(this).apply {
            text = "Iniciar monitoramento"
            setOnClickListener { requestStart() }
        }
        stop = Button(this).apply {
            text = "Encerrar monitoramento"
            isEnabled = false
            setOnClickListener {
                startService(Intent(this@NativeMonitorActivity, NavigationLocationService::class.java)
                    .setAction(NavigationLocationService.ACTION_STOP))
            }
        }
        root.addView(start)
        root.addView(stop)
        root.addView(Button(this).apply { text="Reportar problema / testes de campo"; setOnClickListener { startActivity(Intent(this@NativeMonitorActivity, NativeIssueReportActivity::class.java)) } })
        root.addView(Button(this).apply { text="Meu perfil"; setOnClickListener { startActivity(Intent(this@NativeMonitorActivity, NativeAccountActivity::class.java)) } })
        root.addView(Button(this).apply { text="Configurar alertas e sons"; setOnClickListener { startActivity(Intent(this@NativeMonitorActivity, NativeAlertSettingsActivity::class.java)) } })
        root.addView(Button(this).apply { text="Perfil do caminhão e viagem"; setOnClickListener { startActivity(Intent(this@NativeMonitorActivity, NativeTripSettingsActivity::class.java)) } })
        root.addView(Button(this).apply { text="Comunidade da estrada"; setOnClickListener { startActivity(Intent(this@NativeMonitorActivity, NativeCommunityActivity::class.java)) } })
        root.addView(Button(this).apply { text="Planejamento offline"; setOnClickListener { startActivity(Intent(this@NativeMonitorActivity, NativeOfflineActivity::class.java)) } })
        root.addView(Button(this).apply { text="Abrir mapa nativo experimental"; setOnClickListener { startActivity(Intent(this@NativeMonitorActivity, NativeMapActivity::class.java)) } })
        root.addView(label("Radares fixos do catálogo PRF • dados incluídos no aplicativo. Voz e bipes nativos. Acompanhe a notificação durante o teste.", 16f))
        root.addView(label("Protótipo: planejamento offline exige pacote validado; comunidade e login dependem de Firebase configurado. Não há navegação curva a curva. Alertas podem não identificar a via correta; respeite sempre a sinalização. Configure com o veículo parado.", 15f))
        setContentView(ScrollView(this).apply { addView(root) })
    }

    override fun onResume() { super.onResume(); handler.removeCallbacks(refresh); handler.post(refresh) }
    override fun onPause() { handler.removeCallbacks(refresh); super.onPause() }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun fineGranted() = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun requestStart() {
        if (!fineGranted()) {
            requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), 101)
            return
        }
        if (!getSystemService(LocationManager::class.java).isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            Toast.makeText(this, "Ative a localização do aparelho.", Toast.LENGTH_LONG).show()
            return
        }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestedStart = true
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 102)
            return
        }
        begin()
    }

    private fun begin() {
        if (isFinishing || !fineGranted()) return
        runCatching {
            ContextCompat.startForegroundService(this, Intent(this, NavigationLocationService::class.java)
                .setAction(NavigationLocationService.ACTION_START)
                .putExtra(NavigationLocationService.EXTRA_NATIVE_CATALOG, true))
        }.onFailure { Toast.makeText(this, "Não foi possível iniciar o serviço GPS.", Toast.LENGTH_LONG).show() }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        when (requestCode) {
            101 -> if (fineGranted()) requestStart() else Toast.makeText(this, "Permita a localização precisa para testar radares.", Toast.LENGTH_LONG).show()
            102 -> if (requestedStart) {
                requestedStart = false
                if (Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) begin()
                else Toast.makeText(this, "Autorize notificações para acompanhar o monitoramento.", Toast.LENGTH_LONG).show()
            }
        }
    }
}
