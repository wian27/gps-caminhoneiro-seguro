package com.gpscaminhoneiroseguro

import android.Manifest
import android.app.Activity
import android.app.PictureInPictureParams
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import android.media.AudioAttributes
import android.speech.RecognizerIntent
import android.speech.RecognitionListener
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import org.json.JSONObject
import java.util.Locale
import android.provider.Settings
import android.util.Rational
import android.view.WindowManager
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.ValueCallback
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private var googleWebLogin: GoogleWebLogin? = null
    private var googleLoginInProgress = false
    private val mainHandler = Handler(Looper.getMainLooper())
    private var lastBackPressElapsed = 0L
    private val backInvokedCallback = OnBackInvokedCallback { handleBackPress() }
    // This activity opens directly into the live map, so PiP is available while browsing too.
    private var pictureInPictureEnabled = true
    private var pendingNavigationPayload: String? = null
    private var permissionRequestInProgress = false
    private var microphonePermissionRequestInProgress = false
    private var pendingMicrophonePermissionRequest: PermissionRequest? = null
    private var pendingGeolocationCallback: GeolocationPermissions.Callback? = null
    private var pendingGeolocationOrigin: String? = null
    private var offlineMapFileCallback: ValueCallback<Array<Uri>>? = null
    private var stopNavigationAfterLoad = false
    private var textToSpeech: TextToSpeech? = null
    private var speechRecognizer: SpeechRecognizer? = null
    private var pendingNativeSpeechPermission = false
    private var nativeSpeechSessionId = 0
    @Volatile private var speechReady = false
    private var pendingSpeechText: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        stopNavigationAfterLoad = intent?.action == NavigationLocationService.ACTION_STOP
        window.statusBarColor = android.graphics.Color.rgb(18, 63, 50)
        window.navigationBarColor = android.graphics.Color.rgb(18, 63, 50)
        initializeSpeechEngine()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                backInvokedCallback
            )
        }

        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.setGeolocationEnabled(true)
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            addJavascriptInterface(NavigationBridge(), "AndroidNavigation")
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                    val current = runCatching { Uri.parse(view.url.orEmpty()) }.getOrNull()
                    if (current == null || !isTrustedAppUri(current) || params.mode != FileChooserParams.MODE_OPEN) return false
                    // This app only uses the document picker for local file inputs; no broad storage permission.
                    offlineMapFileCallback?.onReceiveValue(null)
                    offlineMapFileCallback = callback
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    return try {
                        startActivityForResult(intent, REQUEST_OFFLINE_MAP_FILE)
                        true
                    } catch (_: Exception) {
                        offlineMapFileCallback?.onReceiveValue(null)
                        offlineMapFileCallback = null
                        true
                    }
                }

                override fun onPermissionRequest(request: PermissionRequest) {
                    mainHandler.post {
                        val currentUri = runCatching { Uri.parse(webView.url.orEmpty()) }.getOrNull()
                        val requestOrigin = request.origin
                        val isAppPage = currentUri?.let(::isTrustedAppUri) == true
                        val requestsAudio = PermissionRequest.RESOURCE_AUDIO_CAPTURE in request.resources
                        if (
                            requestOrigin.scheme != "https" ||
                            requestOrigin.host != APP_HOST ||
                            !isAppPage ||
                            !requestsAudio
                        ) {
                            request.deny()
                            return@post
                        }
                        if (hasMicrophonePermission()) {
                            request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                            return@post
                        }
                        pendingMicrophonePermissionRequest = request
                        if (!microphonePermissionRequestInProgress) {
                            microphonePermissionRequestInProgress = true
                            requestPermissions(
                                arrayOf(Manifest.permission.RECORD_AUDIO),
                                REQUEST_MICROPHONE_PERMISSION
                            )
                        }
                    }
                }

                override fun onPermissionRequestCanceled(request: PermissionRequest) {
                    if (pendingMicrophonePermissionRequest === request) {
                        pendingMicrophonePermissionRequest = null
                    }
                }

                override fun onGeolocationPermissionsShowPrompt(
                    origin: String,
                    callback: GeolocationPermissions.Callback
                ) {
                    val originUri = Uri.parse(origin)
                    val currentPageUri = runCatching { Uri.parse(webView.url.orEmpty()) }.getOrNull()
                    val trustedOrigin = originUri.scheme == "https" && originUri.host == APP_HOST
                    val trustedPage = currentPageUri?.let(::isTrustedAppUri) == true
                    if (!trustedOrigin || !trustedPage) {
                        callback.invoke(origin, false, false)
                        return
                    }
                    if (hasLocationPermission()) {
                        callback.invoke(origin, true, false)
                    } else {
                        pendingGeolocationCallback = callback
                        pendingGeolocationOrigin = origin
                        requestNavigationPermissions()
                    }
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val uri = request.url
                    if (isTrustedAppUri(uri)) return false
                    if (uri.scheme == "http" || uri.scheme == "https") {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    }
                    return true
                }

                override fun onPageFinished(view: WebView, url: String) {
                    super.onPageFinished(view, url)
                    if (stopNavigationAfterLoad) stopNavigationFromNotification()
                }
            }
        }
        setContentView(FrameLayout(this).apply { addView(webView) })
        googleWebLogin = GoogleWebLogin(this, webView) { busy ->
            googleLoginInProgress = busy
            updatePictureInPictureParams()
        }.also { it.install() }
        webView.loadUrl(APP_URL)
        updatePictureInPictureParams()
    }

    @Deprecated("Document picker callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_OFFLINE_MAP_FILE) {
            val result = if (resultCode == Activity.RESULT_OK) data?.data?.takeIf { it.scheme == "content" }?.let { arrayOf(it) } else null
            offlineMapFileCallback?.onReceiveValue(result)
            offlineMapFileCallback = null
        }
    }

    override fun onResume() {
        super.onResume()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun onStop() {
        super.onStop()
        if (!isInPictureInPictureMode) {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.action == NavigationLocationService.ACTION_STOP) stopNavigationFromNotification()
    }

    private fun stopNavigationFromNotification() {
        if (!::webView.isInitialized || webView.progress < 100) {
            stopNavigationAfterLoad = true
            return
        }
        stopNavigationAfterLoad = false
        updatePictureInPictureParams()
        webView.evaluateJavascript(
            "if (document.body.classList.contains('navigation-mode')) { encerrarViagem(true); } else if (typeof pararMonitoramentoSeguranca === 'function') { pararMonitoramentoSeguranca(); } else { AndroidNavigation.stopNavigation(); }",
            null
        )
    }

    private inner class NavigationBridge {
        @JavascriptInterface
        fun isNativeAndroidApp(): Boolean = true

        @JavascriptInterface
        fun supportsWeighStationAlerts(): Boolean = true

        @JavascriptInterface
        fun setNotificationSound(category: String, tone: String, base64: String, mime: String): Boolean =
            NotificationSoundPlayer.save(this@MainActivity, category, tone, base64, mime)

        @JavascriptInterface
        fun isSpeechAvailable(): Boolean = speechReady

        @JavascriptInterface
        fun speakGuidance(text: String) {
            val safeText = text.trim().take(500)
            if (safeText.isEmpty()) return
            mainHandler.post {
                val engine = textToSpeech
                if (!speechReady || engine == null) {
                    pendingSpeechText = safeText
                    return@post
                }
                pendingSpeechText = null
                engine.speak(
                    safeText,
                    TextToSpeech.QUEUE_FLUSH,
                    null,
                    "gps-navigation-guidance"
                )
            }
        }

        @JavascriptInterface
        fun stopSpeech() {
            mainHandler.post {
                pendingSpeechText = null
                textToSpeech?.stop()
            }
        }

        @JavascriptInterface
        fun startSpeechRecognition(sessionId: Int) {
            mainHandler.post { startNativeSpeechRecognition(sessionId) }
        }

        @JavascriptInterface
        fun stopSpeechRecognition(sessionId: Int) {
            mainHandler.post {
                if (sessionId == nativeSpeechSessionId) {
                    speechRecognizer?.cancel()
                    speechRecognizer?.destroy()
                    speechRecognizer = null
                    dispatchNativeSpeechEvent(sessionId, "end", "")
                }
            }
        }

        @JavascriptInterface
        fun openLocationSettings() {
            mainHandler.post {
                runCatching { startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }
                    .onFailure { Toast.makeText(this@MainActivity, "Não foi possível abrir as configurações de localização.", Toast.LENGTH_LONG).show() }
            }
        }

        @JavascriptInterface
        fun openAppLocationSettings() {
            mainHandler.post {
                val intent = Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", packageName, null)
                )
                runCatching { startActivity(intent) }
                    .onFailure { Toast.makeText(this@MainActivity, "Não foi possível abrir as permissões do aplicativo.", Toast.LENGTH_LONG).show() }
            }
        }

        @JavascriptInterface
        fun notificationsEnabled(): Boolean =
            androidx.core.app.NotificationManagerCompat.from(this@MainActivity).areNotificationsEnabled()

        @JavascriptInterface
        fun showRoadAlert(title: String, body: String, tag: String, silent: Boolean) {
            mainHandler.post {
                if (!notificationsEnabled()) return@post
                val manager = getSystemService(android.content.Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
                val soundCategory = when {
                    title.contains("radar", true) || title.contains("lombada", true) -> "radar"
                    title.contains("polícia", true) || title.contains("policia", true) || title.contains("PRF", true) || title.contains("PMRv", true) -> "policia"
                    else -> "geral"
                }
                val soundChannel = NotificationSoundPlayer.channelFor(this@MainActivity, "road-alerts", soundCategory, "Avisos de estrada")
                if (!silent) NotificationSoundPlayer.play(this@MainActivity, soundCategory)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel("road-alerts") == null) {
                    manager.createNotificationChannel(android.app.NotificationChannel("road-alerts", "Avisos de estrada", android.app.NotificationManager.IMPORTANCE_HIGH))
                }
                val open = android.app.PendingIntent.getActivity(this@MainActivity, 5303,
                    Intent(this@MainActivity, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                    android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE)
                val alert = androidx.core.app.NotificationCompat.Builder(this@MainActivity, soundChannel)
                    .setSmallIcon(R.drawable.ic_notification).setContentTitle(title.take(150))
                    .setContentText(body.take(500)).setStyle(androidx.core.app.NotificationCompat.BigTextStyle().bigText(body.take(500)))
                    .setContentIntent(open).setAutoCancel(true).setSilent(silent).build()
                runCatching { manager.notify(tag.take(120), 5401, alert) }
            }
        }

        @JavascriptInterface
        fun openNotificationSettings() {
            mainHandler.post {
                val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                } else {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null))
                }
                runCatching { startActivity(intent) }
            }
        }

        @JavascriptInterface
        fun startNavigation(payload: String) {
            mainHandler.post {
                pendingNavigationPayload = payload
                updatePictureInPictureParams()
                if (hasLocationPermission()) {
                    startNavigationService(payload)
                } else {
                    requestNavigationPermissions()
                }
            }
        }

        @JavascriptInterface
        fun startSafetyMonitoring(payload: String) {
            mainHandler.post {
                pendingNavigationPayload = payload
                updatePictureInPictureParams()
                val settings = getSharedPreferences("safety_monitor", MODE_PRIVATE)
                val askNotifications = Build.VERSION.SDK_INT >= 33 && !notificationsEnabled() &&
                    !settings.getBoolean("notificationAsked", false)
                if (askNotifications) settings.edit().putBoolean("notificationAsked", true).apply()
                if (hasLocationPermission() && !askNotifications) startNavigationService(payload)
                else requestNavigationPermissions()
            }
        }

        @JavascriptInterface
        fun stopNavigation() {
            mainHandler.post {
                pendingNavigationPayload = null
                updatePictureInPictureParams()
                stopService(Intent(this@MainActivity, NavigationLocationService::class.java))
            }
        }
    }

    private fun initializeSpeechEngine() {
        textToSpeech = TextToSpeech(this) { status ->
            mainHandler.post {
                val engine = textToSpeech ?: return@post
                if (status != TextToSpeech.SUCCESS) {
                    speechReady = false
                    return@post
                }

                engine.setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                engine.setSpeechRate(1.0f)
                val languageResult = engine.setLanguage(Locale("pt", "BR"))
                speechReady = languageResult != TextToSpeech.LANG_MISSING_DATA &&
                    languageResult != TextToSpeech.LANG_NOT_SUPPORTED

                val pending = pendingSpeechText
                pendingSpeechText = null
                if (speechReady && pending != null) {
                    engine.speak(pending, TextToSpeech.QUEUE_FLUSH, null, "gps-navigation-guidance")
                }
            }
        }
    }

    private fun startNativeSpeechRecognition(sessionId: Int) {
        nativeSpeechSessionId = sessionId
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            dispatchNativeSpeechEvent(sessionId, "error", "service-not-allowed")
            return
        }
        if (!hasMicrophonePermission()) {
            pendingNativeSpeechPermission = true
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_MICROPHONE_PERMISSION)
            return
        }
        runCatching {
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
            val recognizer = SpeechRecognizer.createSpeechRecognizer(this)
            speechRecognizer = recognizer
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    dispatchNativeSpeechEvent(sessionId, "start", "")
                }
                override fun onResults(results: Bundle?) {
                    val transcript = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    if (transcript.isBlank()) dispatchNativeSpeechEvent(sessionId, "error", "no-speech")
                    else dispatchNativeSpeechEvent(sessionId, "result", transcript)
                    dispatchNativeSpeechEvent(sessionId, "end", "")
                    recognizer.destroy()
                    if (speechRecognizer === recognizer) speechRecognizer = null
                }
                override fun onError(error: Int) {
                    val code = when (error) {
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "not-allowed"
                        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "network"
                        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no-speech"
                        SpeechRecognizer.ERROR_CLIENT -> "aborted"
                        else -> "recognition-failed"
                    }
                    dispatchNativeSpeechEvent(sessionId, "error", code)
                    dispatchNativeSpeechEvent(sessionId, "end", "")
                    recognizer.destroy()
                    if (speechRecognizer === recognizer) speechRecognizer = null
                }
                override fun onBeginningOfSpeech() = Unit
                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() = Unit
                override fun onPartialResults(partialResults: Bundle?) = Unit
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR")
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "pt-BR")
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
            }
            recognizer.startListening(intent)
        }.onFailure {
            dispatchNativeSpeechEvent(sessionId, "error", "recognition-failed")
            dispatchNativeSpeechEvent(sessionId, "end", "")
        }
    }

    private fun dispatchNativeSpeechEvent(sessionId: Int, type: String, value: String) {
        mainHandler.post {
            if (!::webView.isInitialized) return@post
            webView.evaluateJavascript(
                "window.__gpsNativeSpeechEvent?.($sessionId, ${JSONObject.quote(type)}, ${JSONObject.quote(value)})",
                null
            )
        }
    }

    override fun onDestroy() {
        googleWebLogin?.close()
        googleWebLogin = null
        offlineMapFileCallback?.onReceiveValue(null)
        offlineMapFileCallback = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.unregisterOnBackInvokedCallback(backInvokedCallback)
        }
        speechRecognizer?.destroy()
        speechRecognizer = null
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        textToSpeech?.stop()
        textToSpeech?.shutdown()
        textToSpeech = null
        speechReady = false
        super.onDestroy()
    }

    private fun hasMicrophonePermission(): Boolean =
        checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun hasLocationPermission(): Boolean =
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun isTrustedAppUri(uri: Uri): Boolean {
        if (uri.scheme != "https" || uri.host != APP_HOST) return false
        val path = uri.path?.trimEnd('/') ?: "/"
        return path == APP_PATH || path.startsWith("$APP_PATH/")
    }

    private fun requestNavigationPermissions() {
        if (permissionRequestInProgress) return
        permissionRequestInProgress = true
        val permissions = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION
        )
        if (Build.VERSION.SDK_INT >= 33) permissions += Manifest.permission.POST_NOTIFICATIONS
        requestPermissions(permissions.toTypedArray(), REQUEST_NAVIGATION_PERMISSIONS)
    }

    @Deprecated("Deprecated in Android 13; retained for compatibility with the target versions")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_MICROPHONE_PERMISSION) {
            microphonePermissionRequestInProgress = false
            val request = pendingMicrophonePermissionRequest
            pendingMicrophonePermissionRequest = null
            if (request != null) {
                if (hasMicrophonePermission()) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    request.deny()
                }
            }
            if (pendingNativeSpeechPermission) {
                pendingNativeSpeechPermission = false
                if (hasMicrophonePermission()) startNativeSpeechRecognition(nativeSpeechSessionId)
                else dispatchNativeSpeechEvent(nativeSpeechSessionId, "error", "not-allowed")
            }
            return
        }
        if (requestCode != REQUEST_NAVIGATION_PERMISSIONS) return
        permissionRequestInProgress = false
        val granted = hasLocationPermission()
        pendingGeolocationCallback?.let { callback ->
            callback.invoke(pendingGeolocationOrigin ?: "https://$APP_HOST", granted, false)
            pendingGeolocationCallback = null
            pendingGeolocationOrigin = null
        }
        if (granted) {
            pendingNavigationPayload?.let(::startNavigationService)
        } else {
            updatePictureInPictureParams()
            Toast.makeText(this, "A localização é necessária para acompanhar a viagem.", Toast.LENGTH_LONG).show()
        }
    }

    private fun startNavigationService(payload: String) {
        if (!hasLocationPermission()) return
        val intent = Intent(this, NavigationLocationService::class.java)
            .setAction(NavigationLocationService.ACTION_START)
            .putExtra(NavigationLocationService.EXTRA_PAYLOAD, payload)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent)
            else startService(intent)
        } catch (error: Exception) {
            updatePictureInPictureParams()
            Toast.makeText(this, "Não foi possível manter o GPS ativo: ${error.localizedMessage}", Toast.LENGTH_LONG).show()
        }
    }

    private fun updatePictureInPictureParams() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val params = PictureInPictureParams.Builder().setAspectRatio(Rational(16, 9))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            params.setAutoEnterEnabled(pictureInPictureEnabled && !googleLoginInProgress)
        }
        setPictureInPictureParams(params.build())
    }

    @Deprecated("Use the Android 12 auto-enter transition when available")
    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (pictureInPictureEnabled && !googleLoginInProgress && Build.VERSION.SDK_INT in Build.VERSION_CODES.O until Build.VERSION_CODES.S) {
            enterPictureInPictureMode(PictureInPictureParams.Builder().setAspectRatio(Rational(16, 9)).build())
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: android.content.res.Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        webView.evaluateJavascript(
            "document.body.classList.toggle('native-pip-mode', $isInPictureInPictureMode)",
            null
        )
    }

    @Deprecated("Use the platform back-invoked callback on Android 13+")
    override fun onBackPressed() {
        handleBackPress()
    }

    private fun handleBackPress() {
        if (!::webView.isInitialized) {
            confirmExitWithDoubleBack()
            return
        }
        webView.evaluateJavascript(
            "window.__gpsHandleAndroidBack ? window.__gpsHandleAndroidBack() : (history.length > 1 ? (history.back(), true) : false)"
        ) { handled ->
            if (handled == "true") {
                lastBackPressElapsed = 0L
            } else if (handled == "false") {
                confirmExitWithDoubleBack()
            } else if (webView.canGoBack()) {
                lastBackPressElapsed = 0L
                webView.goBack()
            } else {
                confirmExitWithDoubleBack()
            }
        }
    }

    private fun confirmExitWithDoubleBack() {
        val now = SystemClock.elapsedRealtime()
        if (now - lastBackPressElapsed in 1..EXIT_CONFIRMATION_WINDOW_MS) {
            lastBackPressElapsed = 0L
            finish()
            return
        }
        lastBackPressElapsed = now
        Toast.makeText(this, "Pressione voltar novamente para fechar o aplicativo.", Toast.LENGTH_SHORT).show()
    }

    companion object {
        private const val EXIT_CONFIRMATION_WINDOW_MS = 2500L
        private const val REQUEST_NAVIGATION_PERMISSIONS = 5201
        private const val REQUEST_MICROPHONE_PERMISSION = 5202
        private const val REQUEST_OFFLINE_MAP_FILE = 5203
        private const val APP_URL = "https://wian27.github.io/gps-caminhoneiro-seguro/"
        private const val APP_HOST = "wian27.github.io"
        private const val APP_PATH = "/gps-caminhoneiro-seguro"
    }
}
