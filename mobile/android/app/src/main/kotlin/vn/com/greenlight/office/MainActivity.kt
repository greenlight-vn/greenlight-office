package vn.com.greenlight.office

import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

/**
 * Activity duy nhất của app. Ngoài việc chạy Flutter, nó nhận tệp do ứng dụng khác gửi tới
 * ("Mở bằng GreenLight Office", "Chia sẻ"): chép tệp vào bộ nhớ đệm của app rồi báo cho
 * Flutter qua kênh `greenlight/incoming_file` (phía Dart: lib/files/incoming_files.dart).
 *
 * Phải chép vì quyền đọc địa chỉ content:// chỉ có hiệu lực trong chốc lát.
 */
class MainActivity : FlutterActivity() {
    private var channel: MethodChannel? = null

    /** Tệp đã khiến app được mở lên, chờ Flutter hỏi bằng `takePending`. */
    private var pending: Map<String, String>? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        pending = copyIncoming(intent)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "greenlight/incoming_file").also {
            it.setMethodCallHandler { call, result ->
                if (call.method == "takePending") {
                    result.success(pending)
                    pending = null
                } else {
                    result.notImplemented()
                }
            }
        }
    }

    /** App đang chạy sẵn thì tệp mới tới đây. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        copyIncoming(intent)?.let { channel?.invokeMethod("incoming", it) }
    }

    /** Chép tệp trong [intent] vào bộ nhớ đệm; trả về tên gốc và đường dẫn bản sao, hoặc null. */
    private fun copyIncoming(intent: Intent?): Map<String, String>? {
        val uri: Uri = when (intent?.action) {
            Intent.ACTION_VIEW -> intent.data
            Intent.ACTION_SEND -> @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_STREAM)
            else -> null
        } ?: return null
        return try {
            val name = displayName(uri).replace(Regex("[\\\\/:*?\"<>|]"), "_")
            val dir = File(cacheDir, "incoming/${System.currentTimeMillis()}").apply { mkdirs() }
            val target = File(dir, name)
            contentResolver.openInputStream(uri)?.use { input ->
                target.outputStream().use { input.copyTo(it) }
            } ?: return null
            mapOf("name" to name, "path" to target.path)
        } catch (e: Exception) {
            null
        }
    }

    private fun displayName(uri: Uri): String {
        if (uri.scheme == "content") {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst() && !c.isNull(0)) return c.getString(0)
            }
        }
        return uri.lastPathSegment?.substringAfterLast('/') ?: "document"
    }
}
