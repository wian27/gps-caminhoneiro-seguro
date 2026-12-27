package com.gpscaminhoneiroseguro

import android.app.Activity
import android.net.Uri
import android.os.CancellationSignal
import android.webkit.WebView
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.webkit.JavaScriptReplyProxy
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import org.json.JSONObject

/** Explicit Google account selection. No password, token or credential is stored by this bridge. */
internal class GoogleWebLogin(private val activity: Activity, private val web: WebView, private val onBusy: (Boolean) -> Unit) {
    private val manager = CredentialManager.create(activity)
    private var pending: CancellationSignal? = null
    private var installed = false

    fun install() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        WebViewCompat.addWebMessageListener(web, BRIDGE, setOf(ORIGIN)) { _, message, origin, mainFrame, reply ->
            if (!mainFrame || origin.scheme != "https" || origin.host != HOST ||
                !trustedPage() || activity.isFinishing || activity.isDestroyed) return@addWebMessageListener
            val request = runCatching { JSONObject(message.data.orEmpty()) }.getOrNull()
                ?: return@addWebMessageListener
            if (request.optString("action") == "clear") {
                if (pending == null) runCatching {
                    manager.clearCredentialStateAsync(ClearCredentialStateRequest(), null, androidx.core.content.ContextCompat.getMainExecutor(activity),
                        object : CredentialManagerCallback<Void?, ClearCredentialException> {
                            override fun onResult(result: Void?) = Unit
                            override fun onError(e: ClearCredentialException) = Unit
                        })
                }
                return@addWebMessageListener
            }
            val id = request.optString("requestId")
            if (request.optString("action") != "sign-in" || !id.matches(Regex("[a-f0-9]{32}"))) return@addWebMessageListener
            if (pending != null) respond(reply, id, "unavailable")
            else signIn(reply, id)
        }
        installed = true
    }

    private fun trustedPage(): Boolean {
        val uri = Uri.parse(web.url.orEmpty())
        return uri.scheme == "https" && uri.host == HOST && (uri.port == -1 || uri.port == 443) &&
            uri.path in setOf("/gps-caminhoneiro-seguro", "/gps-caminhoneiro-seguro/", "/gps-caminhoneiro-seguro/index.html")
    }

    private fun respond(reply: JavaScriptReplyProxy, id: String, status: String, token: String? = null) {
        if (!installed || activity.isFinishing || activity.isDestroyed || !trustedPage()) return
        val data = JSONObject().put("requestId", id).put("status", status)
        if (token != null) data.put("idToken", token)
        // The reply proxy targets the initiating frame, never an arbitrary WebView or URL.
        runCatching { reply.postMessage(data.toString()) }
    }

    private fun signIn(reply: JavaScriptReplyProxy, id: String) {
        val signal = CancellationSignal()
        pending = signal
        onBusy(true)
        fun finish(status: String, token: String? = null) {
            if (pending !== signal || signal.isCanceled) return
            pending = null
            onBusy(false)
            respond(reply, id, status, token)
        }
        try {
            val request = GetCredentialRequest.Builder()
                .addCredentialOption(GetSignInWithGoogleOption.Builder(WEB_CLIENT_ID).build()).build()
            manager.getCredentialAsync(activity, request, signal, androidx.core.content.ContextCompat.getMainExecutor(activity),
                object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                    override fun onResult(result: GetCredentialResponse) {
                        val credential = result.credential
                        val token = if (credential is CustomCredential &&
                            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL)
                            runCatching { GoogleIdTokenCredential.createFrom(credential.data).idToken }.getOrNull()
                        else null
                        if (token.isNullOrBlank()) finish("unavailable") else finish("ok", token)
                    }
                    override fun onError(e: GetCredentialException) {
                        finish(if (e is GetCredentialCancellationException) "cancelled" else "unavailable")
                    }
                })
        } catch (_: Exception) { finish("unavailable") }
    }

    fun close() {
        pending?.cancel()
        pending = null
        if (installed) WebViewCompat.removeWebMessageListener(web, BRIDGE)
        installed = false
    }

    companion object {
        private const val HOST = "wian27.github.io"
        private const val ORIGIN = "https://wian27.github.io"
        private const val BRIDGE = "GpsGoogleAuth"
        // Public OAuth Web client ID of the existing Firebase project (not a client secret).
        private const val WEB_CLIENT_ID = "425939961210-fnargr9963820b2ojocq8mtapvnks36o.apps.googleusercontent.com"
    }
}
