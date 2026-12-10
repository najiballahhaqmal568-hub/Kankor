package af.kankor.prep;

import android.os.Build;
import android.os.Bundle;
import android.view.HapticFeedbackConstants;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(KankorNative.class);
        super.onCreate(savedInstanceState);
    }

    @CapacitorPlugin(name = "KankorNative")
    public static class KankorNative extends Plugin {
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
