package app.kotoriwa.preview;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebStorage;
import android.widget.LinearLayout;
import android.widget.Button;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.ValueCallback;
import android.widget.FrameLayout;

public final class MainActivity extends Activity {
    private static final String BUNDLE = "file:///android_asset/client.html";
    private WebView client;
    private String providerHost;
    private Dialog viewer;
    private long deadline;
    private ValueCallback<Uri[]> attachment;
    private static final int PICK_ATTACHMENT = 700;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout container = new FrameLayout(this);
        client = new WebView(this);
        container.addView(client, new FrameLayout.LayoutParams(-1, -1));
        setContentView(container);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            container.setOnApplyWindowInsetsListener((view, win) -> {
                Insets insets = win.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                return WindowInsets.CONSUMED;
            });
            container.requestApplyInsets();
        }
        WebSettings settings = client.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        String html;
        try (InputStream input = getAssets().open("client.html")) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            int count;
            while ((count = input.read(chunk)) != -1) bytes.write(chunk, 0, count);
            html = new String(bytes.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException missing) {
            throw new IllegalStateException("Build the mobile assets before packaging.");
        }
        Matcher match = Pattern.compile("<meta name=\"kotoriwa-cloud\" content=\"https://([a-z0-9.-]+)\"")
                .matcher(html.substring(0, Math.min(400, html.length())));
        if (match.find()) providerHost = match.group(1);
        settings.setBlockNetworkLoads(providerHost == null);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        client.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (request.isForMainFrame() && permitted(uri) && "/sso/login".equals(uri.getPath())
                        && uri.getQueryParameter("ticket") != null && viewer == null) {
                    try {
                        long end = Long.parseLong(uri.getFragment());
                        if (end > System.currentTimeMillis()) showStudy(uri.buildUpon().fragment(null).build(), end);
                    } catch (NumberFormatException ignored) { }
                    return true;
                }
                if (request.isForMainFrame() && request.hasGesture() && uri.toString().matches(
                        "https://xiaonan33309-bot\\.github\\.io/kotoriwa/privacy/((zh|vi|en|ko|bn|th|es|de)/)?")) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException ignored) {
                        // The complete policy is already visible in the app.
                    }
                    return true;
                }
                if (request.isForMainFrame() && request.hasGesture()
                        && "mailto".equals(uri.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_SENDTO, uri));
                    } catch (ActivityNotFoundException error) {
                        client.evaluateJavascript("window.kotoriwaMailUnavailable?.()", null);
                    }
                }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::dispatchBack);
        }
        if (providerHost == null) client.loadUrl(BUNDLE);
        else client.loadDataWithBaseURL("https://kotoriwa.invalid/", html, "text/html", "UTF-8", null);
    }

    private boolean permitted(Uri uri) {
        return providerHost != null && "https".equals(uri.getScheme()) && providerHost.equals(uri.getHost())
                && uri.getUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void showStudy(Uri uri, long end) {
        deadline = end;
        Dialog sheet = new Dialog(this, android.R.style.Theme_Material_Light_NoActionBar);
        viewer = sheet;
        LinearLayout area = new LinearLayout(this);
        area.setOrientation(LinearLayout.VERTICAL);
        Button close = new Button(this);
        close.setText("×   IPPO");
        close.setContentDescription(getString(android.R.string.cancel));
        close.setOnClickListener(v -> sheet.dismiss());
        area.addView(close);
        WebView study = new WebView(this);
        area.addView(study, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        study.getSettings().setJavaScriptEnabled(true);
        study.getSettings().setDomStorageEnabled(true);
        study.getSettings().setAllowFileAccess(false);
        study.getSettings().setAllowContentAccess(false);
        study.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        study.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> answer, FileChooserParams chooser) {
                if (viewer != sheet || attachment != null || System.currentTimeMillis() >= end
                        || view.getUrl() == null || !permitted(Uri.parse(view.getUrl()))) return false;
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                String[] types = chooser.getAcceptTypes();
                if (types != null && types.length > 0 && types[0].contains("/"))
                    picker.putExtra(Intent.EXTRA_MIME_TYPES, types);
                attachment = answer;
                try { startActivityForResult(picker, PICK_ATTACHMENT); }
                catch (ActivityNotFoundException ex) { attachment = null; answer.onReceiveValue(null); }
                return true;
            }
        });
        study.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView webView, WebResourceRequest req) {
                return System.currentTimeMillis() >= end || (req.isForMainFrame() && !permitted(req.getUrl()));
            }
        });
        Runnable expire = sheet::dismiss;
        sheet.setContentView(area);
        sheet.setOnDismissListener(d -> {
            if (attachment != null) { attachment.onReceiveValue(null); attachment = null; }
            client.removeCallbacks(expire);
            study.stopLoading();
            area.removeView(study);
            study.clearHistory();
            study.clearCache(true);
            study.destroy();
            CookieManager.getInstance().removeAllCookies(null);
            WebStorage.getInstance().deleteOrigin("https://" + providerHost);
            viewer = null;
        });
        sheet.show();
        client.postDelayed(expire, Math.max(1L, end - System.currentTimeMillis()));
        CookieManager.getInstance().removeAllCookies(ignored -> {
            if (viewer == sheet && System.currentTimeMillis() < end) study.loadUrl(uri.toString());
        });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_ATTACHMENT || attachment == null) return;
        ValueCallback<Uri[]> answer = attachment;
        attachment = null;
        Uri uri = data == null ? null : data.getData();
        boolean ok = result == RESULT_OK && viewer != null && System.currentTimeMillis() < deadline
                && uri != null && "content".equals(uri.getScheme());
        answer.onReceiveValue(ok ? new Uri[]{ uri } : null);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        dispatchBack();
    }

    private void dispatchBack() {
        if (client == null) return;
        client.evaluateJavascript("Boolean(window.kotoriwaBack && window.kotoriwaBack())", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (viewer != null && System.currentTimeMillis() >= deadline) viewer.dismiss();
        client.onResume();
        client.evaluateJavascript("window.kotoriwaResume?.()", null);
    }

    @Override
    protected void onPause() {
        client.evaluateJavascript("window.kotoriwaPause?.()", null);
        client.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (viewer != null) viewer.dismiss();
        client.destroy();
        client = null;
        super.onDestroy();
    }
}
