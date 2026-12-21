package io.hellobrawl.studio;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** Standalone offline clip viewer. The picker grants access to one selected video. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/assets/index.html";
    private static final int PICK_VIDEO = 17;
    private WebView scene;
    private ValueCallback<Uri[]> pending;
    private boolean handlingBack;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xff13161b);
        // In edge-to-edge windows, keep transport and editing controls out of system bars.
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        scene = new WebView(this);
        scene.setBackgroundColor(0xff13161b);
        root.addView(scene, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        root.requestApplyInsets();
        WebSettings s = scene.getSettings();
        s.setJavaScriptEnabled(true); // Only the five assets shipped with this program.
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true); // SAF-selected content returned to the trusted video chooser.
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setBlockNetworkLoads(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        scene.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (!"GET".equals(req.getMethod()) || !"https".equals(uri.getScheme())
                        || !HOST.equals(uri.getEncodedAuthority())) return denied();
                String path = uri.getEncodedPath();
                String file, type;
                if ("/assets/index.html".equals(path)) { file="index.html"; type="text/html"; }
                else if ("/assets/styles.css".equals(path)) { file="styles.css"; type="text/css"; }
                else if ("/assets/app.js".equals(path)) { file="app.js"; type="application/javascript"; }
                else if ("/assets/controls.js".equals(path)) { file="controls.js"; type="application/javascript"; }
                else if ("/assets/render.js".equals(path)) { file="render.js"; type="application/javascript"; }
                else return denied();
                try {
                    InputStream stream = getAssets().open(file);
                    Map<String,String> headers = new HashMap<String,String>();
                    headers.put("X-Content-Type-Options","nosniff");
                    headers.put("Cache-Control","no-store");
                    if ("index.html".equals(file)) {
                        headers.put("Content-Security-Policy", "default-src 'none'; script-src 'self'; "
                              + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
                              + "media-src blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; "
                              + "base-uri 'none'; form-action 'none'");
                    }
                    return new WebResourceResponse(type, "UTF-8", 200, "OK", headers, stream);
                } catch (IOException missing) { return denied(); }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !HOME.equals(url);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return !req.isForMainFrame() || !HOME.equals(req.getUrl().toString());
            }
        });
        scene.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                         FileChooserParams params) {
                if (!HOME.equals(view.getUrl()) || pending != null) {
                    callback.onReceiveValue(null);
                    return true;
                }
                pending = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("video/*");
                intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    startActivityForResult(intent, PICK_VIDEO);
                } catch (ActivityNotFoundException | SecurityException unavailable) {
                    completePicker(null);
                    Toast.makeText(MainActivity.this, "Системный выбор видео недоступен.", Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        scene.setFocusableInTouchMode(true);
        scene.requestFocus();
        scene.loadUrl(HOME);
    }

    private static WebResourceResponse denied() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null,
                                      new ByteArrayInputStream(new byte[0]));
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_VIDEO || pending == null) return;
        Uri picked = (result == RESULT_OK && data != null) ? data.getData() : null;
        if (picked != null && "content".equals(picked.getScheme()) && picked.getAuthority() != null) {
            try {
                String type = getContentResolver().getType(picked);
                if (type != null && type.startsWith("video/")) {
                    completePicker(new Uri[] {picked});
                    return;
                }
            } catch (RuntimeException ignored) { /* Provider withdrew its grant or disappeared. */ }
            Toast.makeText(this, "Выберите локальный видеофайл.", Toast.LENGTH_LONG).show();
        }
        completePicker(null);
    }

    private void completePicker(Uri[] files) {
        ValueCallback<Uri[]> callback = pending;
        pending = null;
        if (callback != null) callback.onReceiveValue(files);
    }
    @Override public void onBackPressed() {
        if (scene == null) { super.onBackPressed(); return; }
        if (handlingBack) return;
        handlingBack = true;
        scene.evaluateJavascript("window.dispatchEvent(new Event('hb:back',{cancelable:true}))", result -> {
            handlingBack = false;
            if (!"false".equals(result) && !isFinishing()) finish();
        });
    }
    @Override protected void onPause() {
        if (scene != null) scene.onPause();
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        if (scene != null) scene.onResume();
    }
    @Override protected void onDestroy() {
        completePicker(null);
        if (scene != null) {
            scene.stopLoading();
            ViewGroup parent = (ViewGroup) scene.getParent();
            if (parent != null) parent.removeView(scene);
            scene.destroy();
            scene = null;
        }
        super.onDestroy();
    }
}
