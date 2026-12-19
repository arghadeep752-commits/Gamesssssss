package com.unimobile.editor;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    WebView web;
    Bridge bridge;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.parseColor("#191919"));
        getWindow().setNavigationBarColor(Color.parseColor("#191919"));
        WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#191919"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false); s.setAllowContentAccess(true);
        s.setTextZoom(100); s.setSupportZoom(false); s.setBuiltInZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        AssetServer server = new AssetServer(this);
        bridge = new Bridge(this);
        web.addJavascriptInterface(bridge, "UniNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return server.handle(r); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { Uri u = r.getUrl(); if (AssetServer.HOST.equals(u.getHost())) return false; try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {} return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) { android.util.Log.d("UniMobile", m.message() + " @" + m.sourceId() + ":" + m.lineNumber()); return true; }
        });
        setContentView(web);
        web.loadUrl("https://" + AssetServer.HOST + "/editor/index.html");
    }
    void js(String code) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); }); }
    @Override public void onBackPressed() { js("window.__uniBack && window.__uniBack()"); }
    @Override protected void onPause() { super.onPause(); js("window.__uniPause && window.__uniPause(true)"); }
    @Override protected void onResume() { super.onResume(); js("window.__uniPause && window.__uniPause(false)"); }
    @Override protected void onActivityResult(int req, int res, Intent data) { super.onActivityResult(req, res, data); bridge.onActivityResult(req, res, data); }
    void keepScreenOn(boolean on) { runOnUiThread(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }); }
}
