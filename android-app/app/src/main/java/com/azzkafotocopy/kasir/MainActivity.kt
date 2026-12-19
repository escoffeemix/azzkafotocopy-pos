package com.azzkafotocopy.kasir

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.print.PrintAttributes
import android.print.PrintManager
import android.speech.RecognizerIntent
import android.text.TextUtils
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.*
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import kotlin.concurrent.thread

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var splashOverlay: FrameLayout
    private var splashHidden = false

    private val prefsName = "azzka_fotocopy_prefs"
    private val keyServerUrl = "server_url"
    private val keyUrlVersion = "server_url_version"
    private val keyCacheVersion = "app_cache_version"
    private val currentUrlVersion = 2
    private val currentCacheVersion = 3
    private val defaultUrl = "https://azzkafc.freedev.app/#pos"
    private var hasMainFrameError = false

    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null

    private val voiceLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val matches = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            val text = matches?.firstOrNull() ?: ""
            val escaped = JSONObject.quote(text)
            webView.post {
                webView.evaluateJavascript("window.onAndroidVoiceResult && window.onAndroidVoiceResult($escaped);", null)
            }
        } else {
            val msg = JSONObject.quote("Perintah suara dibatalkan")
            webView.post {
                webView.evaluateJavascript("window.onAndroidVoiceError && window.onAndroidVoiceError($msg);", null)
            }
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        fileUploadCallback?.onReceiveValue(uris)
        fileUploadCallback = null
    }

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }

    private fun buildNativeSplashOverlay(): FrameLayout {
        val overlay = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#F2F2F7"))
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            isClickable = true
            isFocusable = true
        }

        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
            setPadding(dp(24), dp(24), dp(24), dp(24))
        }

        val logoWrap = FrameLayout(this).apply {
            val size = dp(96)
            layoutParams = LinearLayout.LayoutParams(size, size).apply {
                bottomMargin = dp(18)
            }
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                cornerRadius = dp(24).toFloat()
                setStroke(dp(1), Color.parseColor("#26000000"))
            }
            elevation = dp(8).toFloat()
            clipToOutline = true
        }

        val logoView = ImageView(this).apply {
            setImageResource(R.drawable.logo_azzka)
            scaleType = ImageView.ScaleType.FIT_CENTER
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setPadding(dp(6), dp(6), dp(6), dp(6))
        }
        logoWrap.addView(logoView)

        val titleView = TextView(this).apply {
            text = "AZZKA FOTOCOPY"
            textSize = 22f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.parseColor("#111111"))
            gravity = Gravity.CENTER
        }

        val subView = TextView(this).apply {
            text = "PUSAT FOTOCOPY, PERCETAKAN & ATK"
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.parseColor("#525256"))
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(4)
                bottomMargin = dp(20)
            }
        }

        val spinner = ProgressBar(this).apply {
            isIndeterminate = true
            layoutParams = LinearLayout.LayoutParams(dp(28), dp(28))
        }

        box.addView(logoWrap)
        box.addView(titleView)
        box.addView(subView)
        box.addView(spinner)
        overlay.addView(box)
        return overlay
    }

    private fun hideNativeSplash(immediate: Boolean = false) {
        if (splashHidden) return
        splashHidden = true
        runOnUiThread {
            if (immediate) {
                splashOverlay.visibility = View.GONE
            } else {
                splashOverlay.animate()
                    .alpha(0f)
                    .setDuration(260)
                    .withEndAction { splashOverlay.visibility = View.GONE }
                    .start()
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestAppPermissions()

        swipeRefresh = SwipeRefreshLayout(this).apply {
            setColorSchemeColors(0xFF111111.toInt())
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        swipeRefresh.addView(webView)
        swipeRefresh.setOnChildScrollUpCallback { _, _ -> true }

        splashOverlay = buildNativeSplashOverlay()
        val rootContainer = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            addView(swipeRefresh)
            addView(splashOverlay)
        }
        setContentView(rootContainer)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.setSupportZoom(true)
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.allowUniversalAccessFromFileURLs = false
        settings.allowFileAccessFromFileURLs = false
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true)
        }

        // Bersihkan cache WebView lama sekali saat upgrade versi APK (mis. bekas SW v3.0.3)
        val prefs = getSharedPreferences(prefsName, Context.MODE_PRIVATE)
        if (prefs.getInt(keyCacheVersion, 0) < currentCacheVersion) {
            webView.clearCache(true)
            prefs.edit().putInt(keyCacheVersion, currentCacheVersion).apply()
        }

        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                if (url.startsWith("https://wa.me/") || url.startsWith("whatsapp:") || url.startsWith("tel:")) {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    return true
                }
                val uri = request?.url
                if (uri != null && (uri.scheme == "http" || uri.scheme == "https")) {
                    if (!isAllowedInAppHost(uri.host)) {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                        return true
                    }
                }
                return false
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                if (url != null && url != "about:blank" && !url.startsWith("data:")) {
                    hasMainFrameError = false
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                swipeRefresh.isRefreshing = false
                CookieManager.getInstance().flush()
                Log.i("AzzkaWebView", "Page finished: $url (hasError=$hasMainFrameError)")

                if (url == null || url == "about:blank" || url.startsWith("data:")) {
                    hideNativeSplash(immediate = true)
                    return
                }

                // Tunggu sampai halaman kasir asli termuat (bukan halaman tantangan sementara server)
                webView.evaluateJavascript(
                    "(function(){return Boolean(document.getElementById('aa-splash-screen') || document.getElementById('view-viewport'));})()"
                ) { result ->
                    if (result == "true") {
                        hideNativeSplash()
                    }
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                if (request?.isForMainFrame == true) {
                    val status = errorResponse?.statusCode ?: 0
                    if (status >= 500 || status == 404) {
                        val message = "Server mengembalikan HTTP $status"
                        hasMainFrameError = true
                        swipeRefresh.isRefreshing = false
                        Log.e("AzzkaWebView", "$message untuk ${request.url}")
                        showConnectionErrorPage(request.url?.toString() ?: getSavedServerUrl(), message)
                    }
                }
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                if (request?.isForMainFrame == true) {
                    swipeRefresh.isRefreshing = false
                    val description = error?.description?.toString() ?: "Koneksi gagal"
                    val failingUrl = request.url?.toString() ?: getSavedServerUrl()
                    val message = "Gagal terhubung ke server ($description)"
                    hasMainFrameError = true
                    Log.e("AzzkaWebView", "$message (${error?.errorCode}) URL=$failingUrl")
                    showConnectionErrorPage(failingUrl, message)
                }
            }

            override fun onReceivedSslError(view: WebView?, handler: SslErrorHandler?, error: SslError?) {
                hasMainFrameError = true
                swipeRefresh.isRefreshing = false
                Log.e("AzzkaWebView", "SSL error: $error")
                handler?.cancel()
                showConnectionErrorPage(
                    getSavedServerUrl(),
                    "Koneksi HTTPS/SSL gagal diverifikasi. Coba gunakan HTTP atau cek tanggal/jam HP Anda."
                )
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                if (consoleMessage == null) return false
                val message = "${consoleMessage.sourceId()}:${consoleMessage.lineNumber()} ${consoleMessage.message()}"
                when (consoleMessage.messageLevel()) {
                    ConsoleMessage.MessageLevel.ERROR,
                    ConsoleMessage.MessageLevel.WARNING ->
                        Log.w("AzzkaWebViewConsole", message)
                    else ->
                        Log.d("AzzkaWebViewConsole", message)
                }
                return false
            }

            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (newProgress >= 100) {
                    swipeRefresh.isRefreshing = false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                val allowed = request?.resources?.filter {
                    it == PermissionRequest.RESOURCE_AUDIO_CAPTURE ||
                        it == PermissionRequest.RESOURCE_VIDEO_CAPTURE
                }?.toTypedArray() ?: emptyArray()
                if (allowed.isNotEmpty()) {
                    request?.grant(allowed)
                } else {
                    request?.deny()
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                val intent = fileChooserParams?.createIntent() ?: return false
                fileChooserLauncher.launch(intent)
                return true
            }
        }

        swipeRefresh.setOnRefreshListener {
            loadCurrentServer()
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })

        // Pengaman agar splash native tidak pernah tertahan terlalu lama
        webView.postDelayed({ hideNativeSplash() }, 7000)
        loadCurrentServer()
    }

    private fun isAllowedInAppHost(host: String?): Boolean {
        if (host.isNullOrBlank()) return false
        val savedHost = try {
            Uri.parse(getSavedServerUrl()).host
        } catch (_: Exception) {
            null
        }
        return host.equals("azzkafc.freedev.app", ignoreCase = true)
            || host.equals("www.azzkafc.freedev.app", ignoreCase = true)
            || (savedHost != null && host.equals(savedHost, ignoreCase = true))
            || host == "localhost"
            || host == "127.0.0.1"
            || host.startsWith("192.168.")
            || host.startsWith("10.")
    }

    private fun loadCurrentServer() {
        val savedUrl = getSavedServerUrl()
        if (savedUrl.isBlank()) {
            hideNativeSplash(immediate = true)
            showServerConfigDialog("Masukkan alamat server AZZKA FOTOCOPY (contoh: $defaultUrl)")
        } else {
            hasMainFrameError = false
            webView.loadUrl(savedUrl)
        }
    }

    private fun getSavedServerUrl(): String {
        val prefs = getSharedPreferences(prefsName, Context.MODE_PRIVATE)
        val storedVersion = prefs.getInt(keyUrlVersion, 1)
        var current = prefs.getString(keyServerUrl, defaultUrl) ?: defaultUrl
        if (storedVersion < currentUrlVersion) {
            if (current.isBlank() ||
                current.contains("192.168.1.8/azzkafc") ||
                current.contains("192.168.1.8/fotocopyg1") ||
                current.contains("aafcskmg1.freedev.app")
            ) {
                current = defaultUrl
            }
            prefs.edit()
                .putString(keyServerUrl, current)
                .putInt(keyUrlVersion, currentUrlVersion)
                .apply()
        }
        return current
    }

    private fun saveServerUrl(url: String) {
        val trimmed = url.trim()
        if (trimmed.isEmpty()) return
        val normalized = if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) trimmed else "https://$trimmed"
        getSharedPreferences(prefsName, Context.MODE_PRIVATE)
            .edit()
            .putString(keyServerUrl, normalized)
            .putInt(keyUrlVersion, currentUrlVersion)
            .apply()
        hasMainFrameError = false
        webView.loadUrl(normalized)
    }

    private fun showConnectionErrorPage(failingUrl: String, reason: String) {
        hideNativeSplash(immediate = true)
        val safeUrl = TextUtils.htmlEncode(failingUrl)
        val safeReason = TextUtils.htmlEncode(reason)
        val html = """
            <!DOCTYPE html>
            <html lang="id">
            <head>
              <meta charset="UTF-8">
              <meta name="viewport" content="width=device-width, initial-scale=1.0">
              <style>
                * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
                body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; background: #F2F2F7; color: #111111; }
                .card { width: 100%; max-width: 420px; background: #FFFFFF; border-radius: 20px; padding: 24px 20px; border: 1px solid rgba(0,0,0,0.1); box-shadow: 0 12px 32px rgba(0,0,0,0.08); text-align: center; }
                .badge { display: inline-block; padding: 5px 12px; border-radius: 999px; background: rgba(17,17,17,0.08); font-size: 12px; font-weight: 700; margin-bottom: 12px; }
                h2 { margin: 0 0 8px; font-size: 20px; font-weight: 800; }
                p { margin: 0 0 12px; font-size: 13.5px; color: #525256; line-height: 1.5; }
                .url { font-family: monospace; font-size: 12px; background: #F2F2F7; padding: 8px 10px; border-radius: 10px; word-break: break-all; margin-bottom: 16px; color: #111111; }
                .btn { display: block; width: 100%; padding: 13px 16px; border-radius: 12px; border: none; font-size: 14px; font-weight: 700; margin-bottom: 9px; cursor: pointer; }
                .btn-primary { background: #111111; color: #FFFFFF; }
                .btn-secondary { background: #E8E8ED; color: #111111; }
              </style>
            </head>
            <body>
              <div class="card">
                <div class="badge">AZZKA FOTOCOPY POS</div>
                <h2>Tidak Terhubung ke Server</h2>
                <p>$safeReason</p>
                <div class="url">$safeUrl</div>
                <button class="btn btn-primary" onclick="AndroidBridge.reloadPage()">Coba Hubungkan Lagi</button>
                <button class="btn btn-secondary" onclick="AndroidBridge.useDefaultOnlineServer()">Pakai Server Online (azzkafc.freedev.app)</button>
                <button class="btn btn-secondary" onclick="AndroidBridge.configureServer()">Ubah Alamat Server / IP Lokal</button>
              </div>
            </body>
            </html>
        """.trimIndent()
        webView.post {
            webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
        }
    }

    private fun showServerConfigDialog(subtitle: String) {
        val input = EditText(this).apply {
            setText(getSavedServerUrl())
            hint = defaultUrl
        }
        AlertDialog.Builder(this)
            .setTitle("Server AZZKA FOTOCOPY")
            .setMessage(subtitle)
            .setView(input)
            .setPositiveButton("Hubungkan") { _, _ ->
                saveServerUrl(input.text.toString())
            }
            .setNeutralButton("Server Online") { _, _ ->
                saveServerUrl(defaultUrl)
            }
            .setNegativeButton("Muat Ulang") { _, _ ->
                loadCurrentServer()
            }
            .show()
    }

    private fun requestAppPermissions() {
        val perms = mutableListOf(
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.CAMERA
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            perms.add(Manifest.permission.BLUETOOTH_CONNECT)
            perms.add(Manifest.permission.BLUETOOTH_SCAN)
        }
        val missing = perms.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, missing.toTypedArray(), 101)
        }
    }

    inner class AndroidBridge {
        private val sppUuid: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        fun listBluetoothPrinters(): String {
            val arr = JSONArray()
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                    ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
                ) {
                    requestAppPermissions()
                    return arr.toString()
                }
                val bm = getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
                val adapter: BluetoothAdapter? = bm?.adapter ?: BluetoothAdapter.getDefaultAdapter()
                if (adapter != null && adapter.isEnabled) {
                    adapter.bondedDevices?.forEach { dev ->
                        val obj = JSONObject()
                        obj.put("name", dev.name ?: "Bluetooth Device")
                        obj.put("address", dev.address ?: "")
                        arr.put(obj)
                    }
                }
            } catch (_: Exception) {}
            return arr.toString()
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        fun printEscPos(address: String, textPayload: String) {
            thread {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                        ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
                    ) {
                        runOnUiThread {
                            requestAppPermissions()
                            webView.evaluateJavascript("window.onBluetoothPrintResult && window.onBluetoothPrintResult(false, 'Izin Bluetooth belum diaktifkan');", null)
                        }
                        return@thread
                    }
                    val bm = getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
                    val adapter: BluetoothAdapter? = bm?.adapter ?: BluetoothAdapter.getDefaultAdapter()
                    if (adapter == null || !adapter.isEnabled) {
                        runOnUiThread {
                            webView.evaluateJavascript("window.onBluetoothPrintResult && window.onBluetoothPrintResult(false, 'Bluetooth HP belum aktif');", null)
                        }
                        return@thread
                    }
                    val device = adapter.getRemoteDevice(address)
                    try { adapter.cancelDiscovery() } catch (_: Exception) {}
                    val socket = device.createRfcommSocketToServiceRecord(sppUuid)
                    socket.connect()
                    val os = socket.outputStream
                    os.write(textPayload.toByteArray(Charsets.UTF_8))
                    os.flush()
                    Thread.sleep(350)
                    os.close()
                    socket.close()
                    runOnUiThread {
                        webView.evaluateJavascript("window.onBluetoothPrintResult && window.onBluetoothPrintResult(true, 'Struk berhasil dicetak');", null)
                    }
                } catch (e: Exception) {
                    val err = JSONObject.quote("Gagal cetak Bluetooth: ${e.message}")
                    runOnUiThread {
                        webView.evaluateJavascript("window.onBluetoothPrintResult && window.onBluetoothPrintResult(false, $err);", null)
                    }
                }
            }
        }

        @JavascriptInterface
        fun startVoiceInput(lang: String?) {
            runOnUiThread {
                try {
                    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang ?: "id-ID")
                        putExtra(RecognizerIntent.EXTRA_PROMPT, "Sebutkan barang & harga (AZZKA FOTOCOPY)...")
                    }
                    voiceLauncher.launch(intent)
                } catch (e: Exception) {
                    val msg = JSONObject.quote("Fitur suara Android tidak tersedia: ${e.message}")
                    webView.evaluateJavascript("window.onAndroidVoiceError && window.onAndroidVoiceError($msg);", null)
                }
            }
        }

        @JavascriptInterface
        fun printPage() {
            runOnUiThread {
                val printManager = getSystemService(Context.PRINT_SERVICE) as PrintManager
                val printAdapter = webView.createPrintDocumentAdapter("Struk_AZZKA_FOTOCOPY")
                printManager.print("Struk AZZKA FOTOCOPY", printAdapter, PrintAttributes.Builder().build())
            }
        }

        @JavascriptInterface
        fun configureServer() {
            runOnUiThread {
                showServerConfigDialog("Masukkan alamat server AZZKA FOTOCOPY (Online atau IP XAMPP):")
            }
        }

        @JavascriptInterface
        fun useDefaultOnlineServer() {
            runOnUiThread {
                saveServerUrl(defaultUrl)
            }
        }

        @JavascriptInterface
        fun reloadPage() {
            runOnUiThread {
                loadCurrentServer()
            }
        }

        @JavascriptInterface
        fun getServerUrl(): String {
            return getSavedServerUrl()
        }

        @JavascriptInterface
        fun showToast(msg: String) {
            runOnUiThread { Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show() }
        }
    }
}
