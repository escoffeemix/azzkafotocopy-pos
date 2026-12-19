package com.azzkafotocopy.kasir

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.print.PrintAttributes
import android.print.PrintManager
import android.speech.RecognizerIntent
import android.util.Log
import android.view.ViewGroup
import android.webkit.*
import android.widget.EditText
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
    private val prefsName = "azzka_fotocopy_prefs"
    private val keyServerUrl = "server_url"
    private val defaultUrl = "https://azzkafc.freedev.app/#pos"
    private val appHost = "azzkafc.freedev.app"
    private var lastMainFrameError: String? = null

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

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestAppPermissions()

        swipeRefresh = SwipeRefreshLayout(this).apply {
            setColorSchemeColors(0xFF111111.toInt())
            layoutParams = ViewGroup.LayoutParams(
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
        setContentView(swipeRefresh)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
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
                    val host = uri.host
                    if (host != appHost && host != null) {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                        return true
                    }
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                swipeRefresh.isRefreshing = false
                lastMainFrameError = null
                Log.i("AzzkaWebView", "Page finished: $url")
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                if (request?.isForMainFrame == true) {
                    val status = errorResponse?.statusCode ?: 0
                    val message = "Server mengembalikan HTTP $status"
                    lastMainFrameError = message
                    swipeRefresh.isRefreshing = false
                    Log.e("AzzkaWebView", "$message untuk ${request.url}")
                    Toast.makeText(this@MainActivity, message, Toast.LENGTH_LONG).show()
                }
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                if (request?.isForMainFrame == true) {
                    swipeRefresh.isRefreshing = false
                    val description = error?.description?.toString() ?: "Koneksi gagal"
                    val message = "Gagal memuat halaman: $description"
                    lastMainFrameError = message
                    Log.e("AzzkaWebView", "$message (${error?.errorCode}) URL=${request.url}")
                    Toast.makeText(this@MainActivity, message, Toast.LENGTH_LONG).show()
                }
            }

            override fun onReceivedSslError(view: WebView?, handler: SslErrorHandler?, error: android.net.http.SslError?) {
                Log.e("AzzkaWebView", "SSL error: $error")
                Toast.makeText(this@MainActivity, "Sertifikat HTTPS tidak valid", Toast.LENGTH_LONG).show()
                handler?.cancel()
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
                swipeRefresh.isRefreshing = newProgress < 100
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
            webView.reload()
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })

        val savedUrl = getSavedServerUrl()
        if (savedUrl.isBlank()) {
            showServerConfigDialog("Masukkan alamat Server XAMPP AZZKA FOTOCOPY (contoh: http://192.168.1.8/azzkafc/)")
        } else {
            webView.loadUrl(savedUrl)
        }
    }

    private fun getSavedServerUrl(): String {
        val prefs = getSharedPreferences(prefsName, Context.MODE_PRIVATE)
        return prefs.getString(keyServerUrl, defaultUrl) ?: defaultUrl
    }

    private fun saveServerUrl(url: String) {
        val normalized = if (url.startsWith("http://") || url.startsWith("https://")) url else "http://$url"
        getSharedPreferences(prefsName, Context.MODE_PRIVATE)
            .edit()
            .putString(keyServerUrl, normalized)
            .apply()
        webView.loadUrl(normalized)
    }

    private fun showServerConfigDialog(subtitle: String) {
        val input = EditText(this).apply {
            setText(getSavedServerUrl())
            hint = "http://192.168.1.8/azzkafc/"
        }
        AlertDialog.Builder(this)
            .setTitle("Server AZZKA FOTOCOPY")
            .setMessage(subtitle)
            .setView(input)
            .setPositiveButton("Hubungkan") { _, _ ->
                saveServerUrl(input.text.toString().trim())
            }
            .setNegativeButton("Muat Ulang") { _, _ ->
                webView.loadUrl(getSavedServerUrl())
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
                showServerConfigDialog("Ubah alamat server XAMPP AZZKA FOTOCOPY:")
            }
        }

        @JavascriptInterface
        fun showToast(msg: String) {
            runOnUiThread { Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show() }
        }
    }
}
