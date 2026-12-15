package ai.celerisventures.xpns;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    /** Longest the XPNS logo stays up while waiting for the first page, so a slow network never traps the app on it. */
    private static final long SPLASH_LIMIT_MS = 8000;

    private volatile boolean pageShown = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Keep the XPNS launch screen until the first page has drawn, instead of flashing a blank
        // white screen while it loads.
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        long startedAt = SystemClock.uptimeMillis();
        splash.setKeepOnScreenCondition(() -> !pageShown && SystemClock.uptimeMillis() - startedAt < SPLASH_LIMIT_MS);

        // XPNS's own native helper (downloads into Downloads/XPNS, opened in Excel or a PDF viewer).
        registerPlugin(XpnsFilesPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    pageShown = true;
                }

                @Override
                public void onPageLoaded(WebView webView) {
                    pageShown = true;
                }

                @Override
                public void onReceivedError(WebView webView) {
                    pageShown = true;
                }
            });
        } else {
            pageShown = true;
        }

        // Android's back button (or back gesture) goes to the previous XPNS screen, as in a
        // browser; on the first screen it leaves the app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() == null ? null : getBridge().getWebView();
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return;
                }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
            }
        });
    }
}
