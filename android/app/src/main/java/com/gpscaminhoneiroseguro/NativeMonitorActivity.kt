package com.gpscaminhoneiroseguro

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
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
class NativeMonitorActivity : GpsActivity() {
    private lateinit var powerStatus: TextView
    private lateinit var status: TextView
    private lateinit var gnssStatus: TextView
    private lateinit var motionStatus: TextView
    private lateinit var start: Button
    private lateinit var stop: Button
    private val handler = Handler(Looper.getMainLooper())
    private val refresh = object : Runnable {
        override fun run() {
            val active = NavigationLocationService.nativeMonitoringActive
            status.text = if (active && !NativeGnss.positionFresh(5000L)) "Aguardando posição recente"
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
            setBackgroundColor(palette.canvas)
        }
        fun label(value: String, size: Float): TextView = TextView(this).apply {
            text = value; textSize = size; setTextColor(palette.ink)
            setPadding(0, dp(10), 0, dp(10))
        }
        root.addView(label("Diagnóstico GNSS e sensores", 24f))
        status = label("Monitoramento desligado.", 22f).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(24), dp(16), dp(24))
            setBackgroundColor(palette.selected)
        }
        root.addView(status)
        root.addView(label("GPS em segundo plano", 20f))
        powerStatus=label("",16f)
        root.addView(powerStatus)
        root.addView(Button(this).apply {
            text="Abrir informações do aplicativo"
            setOnClickListener {
                val details=Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    android.net.Uri.parse("package:$packageName"))
                runCatching { startActivity(details) }.onFailure {
                    Toast.makeText(context,"Abra Configurações, Aplicativos e GPS Seguro Nativo.",Toast.LENGTH_LONG).show()
                }
            }
        })
        root.addView(label("Se os avisos pararem com a tela apagada, abra Bateria e selecione Sem restrições, se disponível. Isso pode aumentar o consumo. Evite suspender o GPS durante a viagem.", 15f))
        root.addView(label("Diagnóstico GNSS", 20f))
        gnssStatus = label("Inicie o monitoramento para ver os satélites.", 16f)
        root.addView(gnssStatus)
        root.addView(label("Sensores e movimento", 20f))
        motionStatus = label("Monitoramento desligado", 16f)
        root.addView(motionStatus)
        start = Button(this).apply {
            text = "Iniciar monitoramento"
            tone(ActionTone.SAVE)
            setOnClickListener { requestStart() }
        }
        stop = Button(this).apply {
            text = "Encerrar monitoramento"
            tone(ActionTone.CANCEL)
            isEnabled = false
            setOnClickListener {
                startService(Intent(this@NativeMonitorActivity, NavigationLocationService::class.java)
                    .setAction(NavigationLocationService.ACTION_STOP))
            }
        }
        root.addView(start)
        root.addView(stop)
        root.addView(Button(this).apply { text="Reportar problema / testes de campo"; setOnClickListener { startActivity(Intent(this@NativeMonitorActivity, NativeIssueReportActivity::class.java)) } })
        root.addView(Button(this).apply { text="Voltar ao mapa"; setOnClickListener { startActivity(Intent(this@NativeMonitorActivity, NativeMapActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)); finish() } })
        root.addView(label("Radares fixos do catálogo PRF • dados incluídos no aplicativo. Escolha como receber os avisos em Alertas e sons.", 16f))
        root.addView(label("Configure com o veículo parado. Os alertas dependem do sinal e dos dados da via. Respeite sempre a sinalização.", 15f))
        val scroll=ScrollView(this).apply { addView(root);setBackgroundColor(palette.canvas) }
        setForm(scroll)
    }

    override fun onResume() {
        super.onResume()
        val power=getSystemService(android.os.PowerManager::class.java)
        val restricted=android.os.Build.VERSION.SDK_INT>=28 &&
            getSystemService(android.app.ActivityManager::class.java).isBackgroundRestricted
        val limits=buildList {
            if(!fineGranted())add("Permita a localização precisa para receber alertas.")
            if(restricted)add("O Android restringiu este app em segundo plano.")
            if(power.isPowerSaveMode)add("Economia de energia ativada. A localização pode parar com a tela apagada.")
            if(!power.isIgnoringBatteryOptimizations(packageName))add("Otimização de bateria ativa para o GPS.")
        }
        powerStatus.text=limits.joinToString("\n").ifEmpty { "Sem restrição de bateria detectada pelo Android." }
        powerStatus.setTextColor(if(limits.isEmpty())palette.accent else palette.warning)
        handler.removeCallbacks(refresh)
        handler.post(refresh)
    }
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
        }
    }
}
