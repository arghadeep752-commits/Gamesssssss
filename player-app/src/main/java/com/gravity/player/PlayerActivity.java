package com.gravity.player;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** Runs a game exported from Uni Mobile: the engine and game data are served from the APK's assets. */
public class PlayerActivity extends Activity {
    static final String HOST = "gravity.game.local";
    WebView web;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        applyOrientation();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false); s.setTextZoom(100); s.setSupportZoom(false);
        web.addJavascriptInterface(new Native(), "GravityNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { if (HOST.equals(r.getUrl().getHost())) return false; try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception ignored) {} return true; }
        });
        web.setWebChromeClient(new WebChromeClient() { @Override public boolean onConsoleMessage(ConsoleMessage m) { android.util.Log.d("GravityGame", m.message()); return true; } });
        setContentView(web);
        hideBars();
        web.loadUrl("https://" + HOST + "/player/index.html");
    }
    private void applyOrientation() {
        try (InputStream in = getAssets().open("game/project.json")) {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[65536]; int n; while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            String or = new JSONObject(o.toString("UTF-8")).getJSONObject("settings").optString("orientation", "AutoRotation");
            int v = ActivityInfo.SCREEN_ORIENTATION_FULL_USER;
            switch (or) { case "Portrait": v = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT; break; case "PortraitUpsideDown": v = ActivityInfo.SCREEN_ORIENTATION_REVERSE_PORTRAIT; break; case "LandscapeLeft": v = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE; break; case "LandscapeRight": v = ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE; break; case "Landscape": v = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE; break; }
            setRequestedOrientation(v);
        } catch (Exception ignored) {}
    }
    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) { WindowInsetsController c = getWindow().getInsetsController(); if (c != null) { c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); } }
        else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }
    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) hideBars(); }
    private WebResourceResponse serve(Uri u) {
        if (u == null || !HOST.equals(u.getHost()) || u.getPath() == null) return null;
        String path = Uri.decode(u.getPath()).replaceFirst("^/+", "");
        if (path.contains("..")) return null;
        try {
            InputStream in = getAssets().open(path);
            String mime = mime(path);
            WebResourceResponse r = new WebResourceResponse(mime, mime.startsWith("text") ? "utf-8" : null, in);
            Map<String, String> h = new HashMap<>(); h.put("Access-Control-Allow-Origin", "*"); r.setResponseHeaders(h);
            return r;
        } catch (Exception e) { WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", new java.io.ByteArrayInputStream(new byte[0])); r.setStatusCodeAndReasonPhrase(404, "Not Found"); return r; }
    }
    static String mime(String p) {
        String e = p.substring(p.lastIndexOf('.') + 1).toLowerCase();
        switch (e) { case "html": return "text/html"; case "js": return "text/javascript"; case "css": return "text/css"; case "json": case "unity": case "prefab": case "mat": case "controller": return "application/json";
            case "png": return "image/png"; case "jpg": case "jpeg": return "image/jpeg"; case "webp": return "image/webp"; case "gif": return "image/gif"; case "svg": return "image/svg+xml";
            case "mp3": return "audio/mpeg"; case "wav": return "audio/wav"; case "ogg": return "audio/ogg"; case "m4a": case "aac": return "audio/mp4";
            case "glb": return "model/gltf-binary"; case "ttf": return "font/ttf"; case "otf": return "font/otf"; case "woff": return "font/woff"; case "woff2": return "font/woff2"; case "txt": case "csv": return "text/plain";
            default: return "application/octet-stream"; }
    }
    @Override public void onBackPressed() { web.evaluateJavascript("window.__gravityBack && window.__gravityBack()", null); }
    @Override protected void onPause() { super.onPause(); web.evaluateJavascript("window.__gravityPause && window.__gravityPause(true)", null); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); web.evaluateJavascript("window.__gravityPause && window.__gravityPause(false)", null); hideBars(); }

    class Native {
        @JavascriptInterface public void quit() { runOnUiThread(PlayerActivity.this::finishAndRemoveTask); }
        @JavascriptInterface public void openUrl(String url) { runOnUiThread(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {} }); }
        @JavascriptInterface public void vibrate(int ms) { try { Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE); if (v == null) return; if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE)); else v.vibrate(ms); } catch (Exception ignored) {} }
        @JavascriptInterface public void keepScreenOn(boolean on) { runOnUiThread(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }); }
        @JavascriptInterface public void setOrientation(int o) { int v = o == 1 ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT : o == 2 ? ActivityInfo.SCREEN_ORIENTATION_REVERSE_PORTRAIT : o == 3 ? ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE : o == 4 ? ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_FULL_USER; runOnUiThread(() -> setRequestedOrientation(v)); }
    }
}
