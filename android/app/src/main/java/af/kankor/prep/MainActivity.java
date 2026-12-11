package af.kankor.prep;

import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.HapticFeedbackConstants;
import android.view.Window;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(KankorNative.class);
        super.onCreate(savedInstanceState);
    }

    @CapacitorPlugin(name = "KankorNative")
    public static class KankorNative extends Plugin {
        private static final long SHARE_CACHE_TTL_MS = 24 * 60 * 60 * 1000L;
        private static final int MAX_SHARE_BYTES = 128 * 1024;

        @PluginMethod
        public void share(PluginCall call) {
            String title = call.getString("title");
            String text = call.getString("text", "");
            String fileName = call.getString("fileName");
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain");
            if (!text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
            if (title != null) send.putExtra(Intent.EXTRA_TITLE, title);
            if (fileName != null) {
                String content = call.getString("content");
                if (!fileName.matches("[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}\\.json")
                        || !"application/json".equals(call.getString("mimeType"))
                        || content == null || content.length() > MAX_SHARE_BYTES) {
                    call.reject("Unsupported share file");
                    return;
                }
                byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
                if (bytes.length > MAX_SHARE_BYTES) {
                    call.reject("Share file is too large");
                    return;
                }
                try {
                    Uri uri = cachedShareFile(fileName, bytes);
                    send.setType("application/json");
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    send.setClipData(ClipData.newRawUri(fileName, uri));
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (IOException | IllegalArgumentException error) {
                    call.reject("Could not prepare share file", error);
                    return;
                }
            } else if (text.isEmpty()) {
                call.reject("No text to share");
                return;
            }
            getActivity().runOnUiThread(() -> {
                try {
                    getActivity().startActivity(Intent.createChooser(send, title));
                    call.resolve();
                } catch (RuntimeException error) {
                    call.reject("Could not open share sheet", error);
                }
            });
        }

        private Uri cachedShareFile(String fileName, byte[] bytes) throws IOException {
            File cache = new File(getContext().getCacheDir(), "kankor-share");
            if (!cache.isDirectory() && !cache.mkdirs()) throw new IOException("Cannot create share cache");
            File[] oldShares = cache.listFiles();
            if (oldShares != null) {
                long expired = System.currentTimeMillis() - SHARE_CACHE_TTL_MS;
                for (File old : oldShares) {
                    if (old.lastModified() >= expired) continue;
                    File[] files = old.listFiles();
                    if (files != null) for (File file : files) file.delete();
                    old.delete();
                }
            }
            File folder = new File(cache, UUID.randomUUID().toString());
            if (!folder.mkdir()) throw new IOException("Cannot create share directory");
            File file = new File(folder, fileName);
            try (FileOutputStream stream = new FileOutputStream(file)) {
                stream.write(bytes);
            }
            return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        }

        @PluginMethod
        @SuppressWarnings("deprecation")
        public void setNavigationBarAppearance(PluginCall call) {
            String color = call.getString("color");
            if (color == null || !color.matches("#[0-9a-fA-F]{6}")) {
                call.reject("Expected a six-digit canvas color");
                return;
            }
            boolean darkIcons = Boolean.TRUE.equals(call.getBoolean("darkIcons"));
            getActivity().runOnUiThread(() -> {
                Window window = getActivity().getWindow();
                window.setNavigationBarColor(Color.parseColor(color));
                WindowCompat.getInsetsController(window, window.getDecorView())
                    .setAppearanceLightNavigationBars(darkIcons);
                call.resolve();
            });
        }

        private static int feedbackFor(String kind) {
            switch (kind) {
                case "tap": return HapticFeedbackConstants.KEYBOARD_TAP;
                case "strike": return HapticFeedbackConstants.CONTEXT_CLICK;
                case "swipeTick": return HapticFeedbackConstants.CLOCK_TICK;
                case "correct":
                case "celebrate": return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.CONTEXT_CLICK;
                case "wrong": return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.LONG_PRESS;
                default: return -1;
            }
        }

        @PluginMethod
        public void triggerHaptic(PluginCall call) {
            int feedback = feedbackFor(call.getString("kind", ""));
            WebView webView = getBridge().getWebView();
            if (feedback >= 0 && webView != null) {
                webView.post(() -> {
                    if (webView.isShown() && webView.hasWindowFocus()) webView.performHapticFeedback(feedback);
                });
            }
            call.resolve();
        }
    }
}
