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
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.util.Base64;
import android.security.keystore.KeyProperties;
import javax.crypto.Cipher;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.ValueCallback;
import android.widget.FrameLayout;

public final class MainActivity extends Activity {
    private WebView client;
    private String providerHost;
    private Dialog viewer;
    private long deadline;
    private ValueCallback<Uri[]> attachment;
    private static final int PICK_ATTACHMENT = 700;

    private WebMessagePort sessionPort;
    private static final String LOCAL_ORIGIN = "https://kotoriwa.invalid/";
    private static final String SESSION_ID = "learner-v1";

    // Only the bundled document receives this port. The IPPO WebView is separate.
    private void attachSession(WebView view, String url) {
        if (view != client || !LOCAL_ORIGIN.equals(url)) return;
        if (sessionPort != null) sessionPort.close();
        WebMessagePort[] ports = client.createWebMessageChannel();
        sessionPort = ports[0];
        sessionPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage message) {
                String value = message.getData();
                if (port != sessionPort || client == null || !LOCAL_ORIGIN.equals(client.getUrl())
                        || value == null || value.length() > 8192) return;
                if (value.startsWith("study:")) {
                    String host = value.substring(6);
                    if (viewer == null && host.length() <= 253 &&
                            host.matches("(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}")) {
                        providerHost = host;
                        port.postMessage(new WebMessage(value));
                    }
                    return;
                }
                android.content.SharedPreferences prefs = getSharedPreferences("session", MODE_PRIVATE);
                if (value.isEmpty()) { prefs.edit().remove(SESSION_ID).commit(); return; }
                try { prefs.edit().putString(SESSION_ID, seal(value)).commit(); }
                catch (Exception unavailable) { prefs.edit().remove(SESSION_ID).commit(); }
            }
        });
        String payload = "";
        String saved = getSharedPreferences("session", MODE_PRIVATE).getString(SESSION_ID, null);
        if (saved != null) {
            try { payload = unseal(saved); }
            catch (Exception unavailable) {
                getSharedPreferences("session", MODE_PRIVATE).edit().remove(SESSION_ID).apply();
            }
        }
        client.postWebMessage(new WebMessage(payload, new WebMessagePort[]{ports[1]}), Uri.parse(LOCAL_ORIGIN));
    }

    private javax.crypto.SecretKey key(boolean create) throws Exception {
        java.security.KeyStore vault = java.security.KeyStore.getInstance("AndroidKeyStore");
        vault.load(null);
        if (vault.containsAlias(SESSION_ID)) return (javax.crypto.SecretKey) vault.getKey(SESSION_ID, null);
        if (!create) throw new java.security.KeyStoreException();
        javax.crypto.KeyGenerator generator = javax.crypto.KeyGenerator.getInstance("AES","AndroidKeyStore");
        generator.init(new android.security.keystore.KeyGenParameterSpec.Builder(SESSION_ID,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return generator.generateKey();
    }

    private String seal(String text) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        return Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP) + "." +
                Base64.encodeToString(cipher.doFinal(text.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
    }

    private String unseal(String text) throws Exception {
        int split = text.indexOf('.');
        byte[] iv = Base64.decode(text.substring(0,split),Base64.NO_WRAP);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(false),new javax.crypto.spec.GCMParameterSpec(128,iv));
        return new String(cipher.doFinal(Base64.decode(text.substring(split+1),Base64.NO_WRAP)),StandardCharsets.UTF_8);
    }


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
        if (!html.contains("<meta name=\"kotoriwa-reader\"")) throw new IllegalStateException("Expected learning app");
        settings.setBlockNetworkLoads(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        client.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) { attachSession(view, url); }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (request.isForMainFrame() && permitted(uri) && "/sso/login".equals(uri.getPath())
                        && uri.getQueryParameters("ticket").size() == 1 && !uri.getQueryParameters("ticket").get(0).isEmpty()
                        && uri.getQueryParameterNames().size() == 1 && viewer == null) {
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
        // Keep the displayed document URL and the message channel origin identical.
        client.loadDataWithBaseURL(LOCAL_ORIGIN, html, "text/html", "UTF-8", LOCAL_ORIGIN);
    }

    private boolean permitted(Uri uri) {
        return providerHost != null && "https".equals(uri.getScheme()) && providerHost.equals(uri.getHost())
                && uri.getUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void showStudy(Uri uri, long end) {
        deadline = end;
        WebView study = new WebView(this);
        Dialog sheet = new Dialog(this, android.R.style.Theme_Material_Light_NoActionBar) {
            @Override @SuppressWarnings("deprecation")
            public void onBackPressed() { studyBack(this, study, end); }
        };
        viewer = sheet;
        LinearLayout area = new LinearLayout(this);
        area.setOrientation(LinearLayout.VERTICAL);
        Button close = new Button(this);
        close.setText("×   IPPO");
        close.setContentDescription(getString(android.R.string.cancel));
        close.setOnClickListener(v -> sheet.dismiss());
        area.addView(close);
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
            private void failure(WebResourceRequest req) {
                if (viewer != sheet || !req.isForMainFrame()) return;
                sheet.dismiss();
                if (client != null && System.currentTimeMillis() < end)
                    client.evaluateJavascript("window.kotoriwaStudyUnavailable?.()", null);
            }
            @Override
            public void onReceivedError(WebView webView, WebResourceRequest request, android.webkit.WebResourceError error) {
                failure(request);
            }
            @Override
            public void onReceivedHttpError(WebView webView, WebResourceRequest request, android.webkit.WebResourceResponse response) {
                failure(request);
            }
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
            providerHost = null;
        });
        sheet.show();
        if (Build.VERSION.SDK_INT >= 33) {
            sheet.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_OVERLAY, () -> studyBack(sheet, study, end));
        }
        client.postDelayed(expire, Math.max(1L, end - System.currentTimeMillis()));
        CookieManager.getInstance().removeAllCookies(ignored -> {
            if (viewer == sheet && System.currentTimeMillis() < end) study.loadUrl(uri.toString());
        });
    }

    private void studyBack(Dialog sheet, WebView study, long end) {
        if (viewer != sheet) return;
        if (System.currentTimeMillis() < end && study.canGoBack()) {
            android.webkit.WebBackForwardList list = study.copyBackForwardList();
            int prev = list.getCurrentIndex() - 1;
            if (prev >= 0) {
                Uri target = Uri.parse(list.getItemAtIndex(prev).getUrl());
                if (permitted(target) && !"/sso/login".equals(target.getPath())) {
                    study.goBack();
                    return;
                }
            }
        }
        sheet.dismiss();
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
        client.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (viewer != null) viewer.dismiss();
        if (sessionPort != null) { sessionPort.close(); sessionPort = null; }
        client.destroy();
        client = null;
        super.onDestroy();
    }
}
