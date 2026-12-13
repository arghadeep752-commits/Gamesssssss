package app.cloudpc.windows;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.Rect;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URLEncoder;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Cloud PC Windows: starts the user's GitHub codespace that runs Windows 11
 * (with Unity) and shows its desktop through the Cloud PC portal page.
 *
 * Three WebViews:
 *  - web:   what the user sees (home page, GitHub sign-in, the portal)
 *  - bg:    the codespace's VS Code page; opening it starts a stopped
 *           codespace and keeps it attached while the PC is in use
 *  - probe: tiny view that checks whether the portal is reachable yet
 */
public class MainActivity extends Activity {

    static final String HOME = "file:///android_asset/home.html";
    static final String BG = "#070b14";
    static final Pattern CODESPACE_HOST = Pattern.compile("^([a-z0-9][a-z0-9-]{3,100})\\.github\\.dev$");
    static final Pattern PORTAL_HOST = Pattern.compile("^([a-z0-9][a-z0-9-]{3,100})-8080\\.(?:preview\\.)?app\\.github\\.dev$");
    static final int FILE_REQUEST = 41;
    static final int PERMISSION_REQUEST = 42;
    static final String CHANNEL = "cloudpc";

    FrameLayout root;
    ProgressBar loadBar;
    WebView web;
    WebView bg;
    WebView probe;
    SharedPreferences prefs;
    final Handler ui = new Handler(Looper.getMainLooper());

    volatile String webUrl = HOME;
    volatile String bgUrl = "";
    volatile String probeUrl = "";
    volatile String state = "idle";      // idle | signin | creating | starting | portal
    volatile String note = "";
    volatile long startingSince = 0;
    volatile int probes = 0;
    volatile String lastPhase = "";

    // What the start looks like right now, shown live on the home screen.
    volatile String ghTitle = "";        // GitHub's page (the hidden codespace page)
    volatile String ghText = "";
    volatile boolean ghWorkbench = false;
    volatile String problem = "";        // recovery | limit | offline
    volatile String probeNote = "";      // what the PC's port answered
    volatile String probeWhere = "";     // portal | github
    volatile int probeCode = 0;
    volatile int probeHttp = 0;
    volatile boolean probeFailed = false;
    volatile boolean probeBusy = false;
    volatile long probeAt = 0;
    volatile long probeNextAt = 0;
    volatile int probeGithub = 0;
    volatile boolean bgShown = false;
    TextView backPill;

    boolean desktopMode = false;
    boolean foreground = false;
    int lastInset = -1;
    ValueCallback<Uri[]> fileCallback;
    String[] pendingDownload;
    ConnectivityManager.NetworkCallback netCallback;

    final Runnable probeTask = this::probePortal;
    final Runnable bgWatch = this::watchBg;

    // ------------------------------------------------------------------ lifecycle
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("cloudpc", MODE_PRIVATE);
        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor(BG));
        w.setNavigationBarColor(Color.parseColor(BG));

        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor(BG));
        web = makeWebView("web");
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        loadBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        loadBar.setMax(100);
        loadBar.setVisibility(View.GONE);
        loadBar.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#38BDF8")));
        root.addView(loadBar, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4)));
        setContentView(root);
        watchKeyboard();
        createChannel();
        watchNetwork();
        ui.postDelayed(cookieSaver, 5000);
        if (!restore(savedInstanceState)) {
            web.loadUrl(HOME);
            autoStart();
        }
    }

    /** Opening the app starts the PC right away (it can be turned off on the home screen). */
    void autoStart() {
        String name = prefs.getString("codespace", "");
        if (!prefs.getBoolean("autoStart", true) || name.isEmpty() || !signedIn()) return;
        startCodespace(name, "https://" + name + ".github.dev/");
    }

    int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    // Cookies (the GitHub sign-in) are written to disk often, so nothing is lost
    // if Android closes the app while you check your e-mail or GitHub Mobile.
    final Runnable cookieSaver = new Runnable() {
        @Override
        public void run() {
            CookieManager.getInstance().flush();
            ui.postDelayed(this, 5000);
        }
    };

    /** Brings back a sign-in, a codespace page or a start that was interrupted. */
    boolean restore(Bundle saved) {
        if (saved != null) {
            String st = saved.getString("state", "idle");
            if (web.restoreState(saved) != null) {
                state = st;
                if ("starting".equals(st)) {
                    String name = prefs.getString("codespace", "");
                    if (!name.isEmpty()) startCodespace(name, "https://" + name + ".github.dev/");
                }
                return true;
            }
        }
        String lastState = prefs.getString("flowState", "idle");
        String lastUrl = prefs.getString("flowUrl", "");
        long age = System.currentTimeMillis() - prefs.getLong("flowAt", 0);
        if (age > 45 * 60 * 1000L) return false;
        if (("signin".equals(lastState) || "creating".equals(lastState)) && isGithubFlow(lastUrl)) {
            state = lastState;
            web.loadUrl(lastUrl);
            return true;
        }
        String name = prefs.getString("codespace", "");
        if ("starting".equals(lastState) && !name.isEmpty()) {
            web.loadUrl(HOME);
            startCodespace(name, "https://" + name + ".github.dev/");
            return true;
        }
        return false;
    }

    static boolean isGithubFlow(String url) {
        return url != null && (url.startsWith("https://github.com/") || url.startsWith("https://codespaces.new/"));
    }

    void rememberFlow(String url) {
        SharedPreferences.Editor e = prefs.edit().putString("flowState", state).putLong("flowAt", System.currentTimeMillis());
        if (url != null && isGithubFlow(url)) e.putString("flowUrl", url);
        e.apply();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
        out.putString("state", state);
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onStop() {
        CookieManager.getInstance().flush();
        rememberFlow(webUrl);
        super.onStop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        foreground = true;
        if (web != null) web.onResume();
        if (desktopMode) applyImmersive(true);
    }

    @Override
    protected void onPause() {
        foreground = false;
        if (web != null) web.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        CookieManager.getInstance().flush();
        ui.removeCallbacksAndMessages(null);
        try {
            if (netCallback != null) {
                ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netCallback);
            }
        } catch (Exception ignored) { }
        destroyView(probe);
        destroyView(bg);
        destroyView(web);
        probe = null;
        bg = null;
        web = null;
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && desktopMode) applyImmersive(true);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (bgShown) {
            showBg(false);
            return;
        }
        if (web == null) {
            super.onBackPressed();
            return;
        }
        String url = webUrl;
        if (isPortal(url)) {
            web.evaluateJavascript("(window.cpc && window.cpc.handleBack) ? window.cpc.handleBack() : 'exit'",
                    v -> { if (v == null || v.contains("exit")) goHome(); });
            return;
        }
        if (url.startsWith(HOME)) {
            web.evaluateJavascript("(window.homeBack) ? window.homeBack() : 'exit'",
                    v -> { if (v == null || v.contains("exit")) moveTaskToBack(true); });
            return;
        }
        if (web.canGoBack()) web.goBack();
        else goHome();
    }

    // ------------------------------------------------------------------ web views
    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    WebView makeWebView(String kind) {
        WebView v = new WebView(this);
        v.setTag(kind);
        WebSettings s = v.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " CloudPCWindows/" + BuildConfig.VERSION_NAME);
        v.setBackgroundColor(Color.parseColor(BG));
        v.setOverScrollMode(View.OVER_SCROLL_NEVER);
        CookieManager.getInstance().setAcceptThirdPartyCookies(v, true);
        v.addJavascriptInterface(new Bridge(v), "CloudPCApp");
        v.setWebViewClient(new Client());
        v.setWebChromeClient(new Chrome());
        if ("web".equals(kind)) {
            v.setDownloadListener((url, userAgent, contentDisposition, mimeType, length) ->
                    startDownload(url, guessName(url, contentDisposition), mimeType));
        } else if (Build.VERSION.SDK_INT >= 26) {
            // Let Android reclaim background pages first when memory is short.
            v.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_WAIVED, true);
        }
        return v;
    }

    void destroyView(WebView v) {
        if (v == null) return;
        try {
            ViewGroup p = (ViewGroup) v.getParent();
            if (p != null) p.removeView(v);
            v.stopLoading();
            v.loadUrl("about:blank");
            v.destroy();
        } catch (Exception ignored) { }
    }

    WebView ensureBg() {
        if (bg == null) {
            bg = makeWebView("bg");
            // Behind the main view: it runs normally but is never seen.
            root.addView(bg, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        return bg;
    }

    WebView ensureProbe() {
        if (probe == null) {
            probe = makeWebView("probe");
            probe.getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
            root.addView(probe, 0, new FrameLayout.LayoutParams(2, 2));
        }
        return probe;
    }

    void recreateWeb() {
        destroyView(web);
        web = makeWebView("web");
        root.addView(web, root.indexOfChild(loadBar), new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return route(view, request.getUrl());
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            setUrl(view, url);
            if (view == probe && "starting".equals(state)) {
                // Also GitHub's own redirects: wait for them, never interrupt.
                probeBusy = true;
                probeAt = SystemClock.elapsedRealtime();
                probeHttp = 0;
                probeFailed = false;
            }
            if (view == web && url != null) {
                Uri u = Uri.parse(url);
                String host = u.getHost();
                if (host != null) {
                    Matcher m = CODESPACE_HOST.matcher(host);
                    if (m.matches()) {
                        view.stopLoading();
                        onCodespaceUrl(m.group(1), url);
                    }
                }
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            setUrl(view, url);
            if (view == probe && url != null && probeBusy) probeFinished(view, url);
            if (view == web) {
                loadBar.setVisibility(View.GONE);
                if (isGithubFlow(url) || HOME.equals(url)) rememberFlow(url);
            }
            if (view == bg && "starting".equals(state) && url != null) {
                Uri u = Uri.parse(url);
                String path = u.getPath() == null ? "" : u.getPath();
                if ("github.com".equals(u.getHost()) && (path.equals("/codespaces") || path.equals("/codespaces/"))) {
                    stopStarting();
                    state = "missing";
                    note = "This Cloud PC no longer exists on GitHub (codespaces are deleted after 30 days without use).";
                }
                if ("github.com".equals(u.getHost()) && path.startsWith("/login")) {
                    stopStarting();
                    state = "idle";
                    note = "Please sign in to GitHub again.";
                    ui.post(() -> { if (web != null) web.loadUrl("https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fcodespaces"); });
                }
            }
            if (view == web) {
                if ("signin".equals(state) && signedIn() && url != null && url.startsWith("https://github.com/")
                        && !url.contains("/login") && !url.contains("/session") && !url.contains("/sessions/")) {
                    state = "idle";
                    startPc();
                }
                if ("creating".equals(state) && url != null && url.contains("codespaces.new")) {
                    view.evaluateJavascript(CREATE_HINT_JS, null);
                }
            }
            CookieManager.getInstance().flush();
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (view == probe && request.isForMainFrame() && response != null) probeHttp = response.getStatusCode();
            if (view == web && request.isForMainFrame() && response != null && response.getStatusCode() >= 400
                    && "portal".equals(state) && isPortal(request.getUrl().toString())) {
                // Never leave the user on GitHub's error page: wait for the PC on the start screen.
                int code = response.getStatusCode();
                ui.post(() -> {
                    String name = prefs.getString("codespace", "");
                    if (name.isEmpty() || !"portal".equals(state)) return;
                    startCodespace(name, "https://" + name + ".github.dev/");
                    note = "Your PC did not answer yet (" + code + "), so the app keeps waiting for it.";
                });
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (view == probe && request.isForMainFrame()) {
                probeFailed = true;
                CharSequence d = error == null ? null : error.getDescription();
                probeEnded("", "not reachable yet" + (d == null ? "" : " (" + d + ")"), -1);
            }
            if (view == web && request.isForMainFrame() && isPortal(request.getUrl().toString())) {
                // The codespace stopped (or is not reachable): wake it up again.
                note = "Your PC was not reachable, starting it again";
                String name = prefs.getString("codespace", "");
                if (!name.isEmpty()) startCodespace(name, "https://" + name + ".github.dev/");
                else goHome();
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == probe) {
                destroyView(probe);
                probe = null;
            } else if (view == bg) {
                destroyView(bg);
                bg = null;
            } else if (view == web) {
                String last = webUrl;
                boolean portal = isPortal(last);
                recreateWeb();
                if (portal) openPortal();
                else if (isGithubFlow(last)) web.loadUrl(last);
                else web.loadUrl(HOME);
            }
            return true;
        }
    }

    class Chrome extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int progress) {
            if (view != web || loadBar == null) return;
            if (progress >= 100 || webUrl.startsWith(HOME)) {
                loadBar.setVisibility(View.GONE);
            } else {
                loadBar.setVisibility(View.VISIBLE);
                loadBar.setProgress(Math.max(5, progress));
            }
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            if (params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
            try {
                startActivityForResult(Intent.createChooser(i, "Send to your Cloud PC"), FILE_REQUEST);
                return true;
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                return false;
            }
        }
    }

    void setUrl(WebView view, String url) {
        if (url == null) return;
        if (view == web) webUrl = url;
        else if (view == bg) bgUrl = url;
        else if (view == probe) probeUrl = url;
    }

    String urlOf(WebView view) {
        if (view == web) return webUrl;
        if (view == bg) return bgUrl;
        if (view == probe) return probeUrl;
        return "";
    }

    boolean route(WebView view, Uri u) {
        String scheme = u.getScheme();
        if (scheme == null) return false;
        if (!scheme.equals("http") && !scheme.equals("https") && !scheme.equals("file") && !scheme.equals("about")) {
            openExternal(u.toString());
            return true;
        }
        if (view == web) {
            String host = u.getHost();
            if (host != null && (host.equals("accounts.google.com") || host.endsWith(".accounts.google.com"))) {
                Toast.makeText(MainActivity.this,
                        "Google sign-in does not work inside apps. Use your GitHub username and password "
                                + "(you can set a password in GitHub settings).", Toast.LENGTH_LONG).show();
                return true;
            }
            if (host != null) {
                Matcher m = CODESPACE_HOST.matcher(host);
                if (m.matches()) {
                    onCodespaceUrl(m.group(1), u.toString());
                    return true;
                }
            }
        }
        return false;
    }

    static boolean isPortal(String url) {
        if (url == null || !url.startsWith("https://")) return false;
        String host = Uri.parse(url).getHost();
        return host != null && PORTAL_HOST.matcher(host).matches();
    }

    static boolean trusted(String url) {
        return url != null && (url.startsWith("file:///android_asset/") || isPortal(url));
    }

    // ------------------------------------------------------------------ flow
    static final String CREATE_HINT_JS =
            "(function(){if(document.getElementById('cpc-hint'))return;var d=document.createElement('div');"
            + "d.id='cpc-hint';d.textContent='Cloud PC: tap the green button to create or resume your PC. It needs the 8-core machine.';"
            + "d.style.cssText='position:fixed;left:8px;right:8px;bottom:12px;z-index:99999;padding:12px 14px;border-radius:12px;"
            + "background:#1d4ed8;color:#fff;font:600 14px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.4)';"
            + "document.body.appendChild(d);setTimeout(function(){d.remove()},15000);})()";

    boolean signedIn() {
        String c = CookieManager.getInstance().getCookie("https://github.com");
        return c != null && c.contains("logged_in=yes");
    }

    String repo() { return BuildConfig.CODESPACE_REPO; }

    String branch() { return BuildConfig.CODESPACE_BRANCH; }

    String createUrl() {
        return "https://codespaces.new/" + repo() + "/tree/" + branch() + "?quickstart=1";
    }

    String portalBase(String name) {
        return "https://" + name + "-8080.app.github.dev/";
    }

    void startPc() {
        askNotificationPermission();
        if (!signedIn()) {
            state = "signin";
            String ret = "https://github.com/codespaces";
            try { ret = URLEncoder.encode(ret, "UTF-8"); } catch (Exception ignored) { }
            web.loadUrl("https://github.com/login?return_to=" + ret);
            return;
        }
        String name = prefs.getString("codespace", "");
        if (name.isEmpty()) {
            createPc();
            return;
        }
        startCodespace(name, "https://" + name + ".github.dev/");
    }

    void createPc() {
        state = "creating";
        setDesktopMode(false);
        web.loadUrl(createUrl());
    }

    void onCodespaceUrl(String name, String url) {
        prefs.edit().putString("codespace", name).apply();
        CookieManager.getInstance().flush();
        startCodespace(name, url);
    }

    void startCodespace(String name, String url) {
        state = "starting";
        startingSince = SystemClock.elapsedRealtime();
        probes = 0;
        probeBusy = false;
        probeNextAt = 0;
        probeNote = "";
        probeWhere = "";
        probeCode = 0;
        probeGithub = 0;
        ghTitle = "";
        ghText = "";
        ghWorkbench = false;
        problem = "";
        setDesktopMode(false);
        ensureBg().loadUrl(url);
        if (!webUrl.startsWith(HOME)) web.loadUrl(HOME);
        else web.evaluateJavascript("window.homeRefresh && homeRefresh()", null);
        rememberFlow(null);
        ui.removeCallbacks(probeTask);
        // If the PC is already on, the portal answers at once: no need to wait.
        ui.postDelayed(probeTask, 300);
        ui.removeCallbacks(bgWatch);
        ui.postDelayed(bgWatch, 1500);
    }

    /**
     * Asks the PC's port whether the Cloud PC portal is up. A load is never cut
     * short: GitHub's sign-in for the port is a chain of redirects that has to
     * finish to set its cookie, and on slow mobile data that takes a while.
     */
    void probePortal() {
        if (!"starting".equals(state)) return;
        String name = prefs.getString("codespace", "");
        if (name.isEmpty()) return;
        ui.removeCallbacks(probeTask);
        ui.postDelayed(probeTask, 700);
        long now = SystemClock.elapsedRealtime();
        if (probeBusy && now - probeAt < 30000) return;
        if (!probeBusy && now < probeNextAt) return;
        probes++;
        probeBusy = true;
        probeAt = now;
        probeHttp = 0;
        probeFailed = false;
        ensureProbe().loadUrl(portalBase(name) + "probe.html?t=" + System.currentTimeMillis());
    }

    void probeEnded(String where, String what, int code) {
        probeBusy = false;
        long since = SystemClock.elapsedRealtime() - startingSince;
        long wait = since < 120000 ? 1500 : since < 600000 ? 3000 : 6000;
        // On a GitHub page the sign-in may still move on by itself: give it time.
        if ("github".equals(where)) wait = Math.max(wait, 6000);
        probeNextAt = SystemClock.elapsedRealtime() + wait;
        if (where != null) probeWhere = where;
        if (what != null) probeNote = what;
        probeCode = code;
        probeGithub = "github".equals(where) ? probeGithub + 1 : 0;
    }

    void probeFinished(WebView view, String url) {
        if (probeFailed) return;
        Uri u = Uri.parse(url);
        String host = u.getHost() == null ? "" : u.getHost();
        String path = u.getPath() == null ? "" : u.getPath();
        int code = probeHttp;
        if (PORTAL_HOST.matcher(host).matches()) {
            String title = view.getTitle() == null ? "" : view.getTitle();
            if (code >= 500) {
                probeEnded("portal", "your PC is on, its Cloud PC service is not answering yet (" + code + ")", code);
            } else if (code == 404) {
                probeEnded("portal", "your PC's port is not open yet (404)", code);
            } else if (code >= 400) {
                probeEnded("portal", "GitHub did not let the app in yet (" + code + ")", code);
            } else if (path.startsWith("/probe.html") && "Cloud PC".equals(title)) {
                probeEnded("portal", "connected, opening your PC", 200);
            } else if (path.startsWith("/probe.html")) {
                probeEnded("portal", "GitHub shows: " + clip(title, 80), code);
            } else {
                // Back from GitHub's sign-in on another page: ask again right away.
                probeEnded("portal", "signed in to your PC", code);
                probeNextAt = 0;
            }
        } else if (host.equals("github.com") || host.endsWith(".github.com") || host.equals("github.dev") || host.endsWith(".github.dev")) {
            String title = view.getTitle() == null ? "" : view.getTitle();
            probeEnded("github", "GitHub is checking it's you" + (title.isEmpty() ? "" : ": " + clip(title, 60)), code);
        } else {
            probeEnded("", host, code);
        }
    }

    static String clip(String s, int max) {
        if (s == null) return "";
        s = s.replaceAll("\\s+", " ").trim();
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }

    /** Reads what GitHub's codespace page shows (it is hidden behind the home screen). */
    static final String BG_JS =
            "(function(){try{"
            + "var c=function(s){return (s||'').replace(/\\s+/g,' ').trim()};"
            + "var pick=function(q){var o=[],e=document.querySelectorAll(q);for(var i=0;i<e.length&&i<4;i++){var t=c(e[i].innerText);if(t)o.push(t)}return o.join(' | ')};"
            + "var wb=!!document.querySelector('.monaco-workbench');var p=[];"
            + "var d=pick('.monaco-dialog-box');if(d)p.push(d);"
            + "var n=pick('.notification-toast');if(n)p.push(n);"
            + "var clicked='';"
            + "if(wb){var sb=pick('.part.statusbar');if(sb)p.push(sb)}"
            + "else{p.push(c(document.body?document.body.innerText:'').slice(0,320));"
            // A stopped codespace may show a button to start it: press it for the user.
            + "var b=document.querySelectorAll('button,a[role=button],input[type=submit]');"
            + "for(var j=0;j<b.length;j++){var bt=c(b[j].innerText||b[j].value);"
            + "if(/^(re)?start( this)?( codespace)?$|^resume( codespace)?$/i.test(bt)&&!b[j].disabled){"
            + "var last=+(window.__cpcClick||0);if(Date.now()-last>15000){window.__cpcClick=Date.now();b[j].click();clicked=bt}break}}}"
            + "return JSON.stringify({t:document.title||'',x:p.join(' | ').slice(0,500),wb:wb,k:clicked});"
            + "}catch(e){return JSON.stringify({t:'',x:'',wb:false,k:''})}})()";

    void watchBg() {
        if (!"starting".equals(state) || bg == null) return;
        try {
            bg.evaluateJavascript(BG_JS, this::onBgStatus);
        } catch (Exception ignored) { }
        ui.removeCallbacks(bgWatch);
        ui.postDelayed(bgWatch, 2000);
    }

    void onBgStatus(String v) {
        if (v == null || "null".equals(v)) return;
        try {
            JSONObject o = new JSONObject(new JSONArray("[" + v + "]").getString(0));
            ghTitle = clip(o.optString("t", ""), 160);
            ghText = clip(o.optString("x", ""), 400);
            ghWorkbench = o.optBoolean("wb", false);
            String k = o.optString("k", "");
            if (!k.isEmpty()) ghText = "(the app pressed \"" + k + "\") " + ghText;
            String low = (ghTitle + " " + ghText).toLowerCase(Locale.ROOT);
            if (!ghWorkbench && "starting".equals(state) && (low.contains("not found") || low.contains("not the web page you are looking for")
                    || low.contains("does not exist") || low.contains("doesn't exist") || low.contains("no longer exist")
                    || low.contains("has been deleted") || low.contains("was deleted"))) {
                // The saved Cloud PC is gone (for example deleted under My codespaces).
                ui.post(() -> {
                    if (!"starting".equals(state)) return;
                    stopStarting();
                    state = "missing";
                    note = "GitHub says this Cloud PC does not exist any more (it was deleted).";
                    refreshHome();
                });
                return;
            }
            if (low.contains("recovery mode")) problem = "recovery";
            else if (low.contains("usage limit") || low.contains("spending limit") || low.contains("limit reached")
                    || low.contains("limit has been reached") || low.contains("used all") || low.contains("exceeded")) problem = "limit";
            else if (low.contains("you are offline") || low.contains("you're offline") || low.contains("no internet")) problem = "offline";
            else problem = "";
        } catch (Exception ignored) { }
    }

    /** Shows the real GitHub page (the codespace starting, or VS Code) instead of the home screen. */
    void showBg(boolean on) {
        if (on && bg == null) {
            String name = prefs.getString("codespace", "");
            if (name.isEmpty()) return;
            ensureBg().loadUrl("https://" + name + ".github.dev/");
        }
        bgShown = on;
        if (web != null) web.setVisibility(on ? View.INVISIBLE : View.VISIBLE);
        if (on) {
            if (backPill == null) {
                backPill = new TextView(this);
                backPill.setText("\u2039  Back to Cloud PC");
                backPill.setTextColor(Color.WHITE);
                backPill.setTextSize(15);
                backPill.setTypeface(Typeface.DEFAULT_BOLD);
                backPill.setPadding(dp(20), dp(11), dp(20), dp(11));
                GradientDrawable pill = new GradientDrawable();
                pill.setColor(Color.parseColor("#1D4ED8"));
                pill.setCornerRadius(dp(24));
                backPill.setBackground(pill);
                backPill.setElevation(dp(8));
                backPill.setOnClickListener(x -> showBg(false));
                FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
                lp.bottomMargin = dp(40);
                root.addView(backPill, lp);
            }
            backPill.setVisibility(View.VISIBLE);
            backPill.bringToFront();
        } else {
            if (backPill != null) backPill.setVisibility(View.GONE);
            if (web != null) web.evaluateJavascript("window.homeRefresh && homeRefresh()", null);
        }
    }

    void onPortalReady() {
        if (!"starting".equals(state) && !"portal".equals(state)) return;
        boolean wasStarting = "starting".equals(state);
        ui.removeCallbacks(probeTask);
        ui.removeCallbacks(bgWatch);
        if (wasStarting && !foreground) notifyReady("Your Cloud PC is on", "Tap to open Windows.");
        destroyView(probe);
        probe = null;
        prefs.edit().putLong("portalOk", System.currentTimeMillis()).apply();
        openPortal();
        // On phones with very little memory, let the VS Code page go once the
        // portal is up; the codespace keeps running on its own.
        ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
        if (am != null && am.isLowRamDevice()) {
            ui.postDelayed(() -> { destroyView(bg); bg = null; }, 60000);
        }
    }

    void openPortal() {
        String name = prefs.getString("codespace", "");
        if (name.isEmpty()) {
            goHome();
            return;
        }
        state = "portal";
        note = "";
        if (bgShown) showBg(false);
        rememberFlow(null);
        web.loadUrl(portalBase(name));
    }

    void goHome() {
        setDesktopMode(false);
        if ("portal".equals(state)) state = "idle";
        if (web != null) web.loadUrl(HOME);
    }

    void forgetPc() {
        prefs.edit().remove("codespace").remove("portalOk").apply();
        if (bgShown) showBg(false);
        ui.removeCallbacks(probeTask);
        ui.removeCallbacks(bgWatch);
        state = "idle";
        destroyView(bg);
        bg = null;
        destroyView(probe);
        probe = null;
    }

    void refreshHome() {
        if (web == null) return;
        if (!webUrl.startsWith(HOME)) web.loadUrl(HOME);
        else web.evaluateJavascript("window.homeRefresh && homeRefresh()", null);
    }

    void stopStarting() {
        if (bgShown) showBg(false);
        ui.removeCallbacks(probeTask);
        ui.removeCallbacks(bgWatch);
        state = "idle";
        destroyView(probe);
        probe = null;
    }

    // ------------------------------------------------------------------ desktop mode
    void setDesktopMode(boolean on) {
        desktopMode = on;
        setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        Window w = getWindow();
        if (on) w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        w.setSoftInputMode(on ? WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING
                : WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        applyImmersive(on);
        lastInset = -1;
    }

    @SuppressWarnings("deprecation")
    void applyImmersive(boolean on) {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(!on);
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                if (on) {
                    c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                } else {
                    c.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                }
            }
        } else {
            int flags = on
                    ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    : View.SYSTEM_UI_FLAG_VISIBLE;
            w.getDecorView().setSystemUiVisibility(flags);
        }
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = on ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
            w.setAttributes(lp);
        }
    }

    // The desktop page moves itself above the phone keyboard; tell it how tall the keyboard is.
    void watchKeyboard() {
        root.getViewTreeObserver().addOnGlobalLayoutListener(new ViewTreeObserver.OnGlobalLayoutListener() {
            @Override
            public void onGlobalLayout() {
                if (!desktopMode || web == null) return;
                int ime = 0;
                if (Build.VERSION.SDK_INT >= 30) {
                    WindowInsets insets = root.getRootWindowInsets();
                    if (insets != null) ime = insets.getInsets(WindowInsets.Type.ime()).bottom;
                } else {
                    Rect r = new Rect();
                    root.getWindowVisibleDisplayFrame(r);
                    int h = root.getRootView().getHeight();
                    int diff = h - r.bottom;
                    ime = diff > h * 0.15 ? diff : 0;
                }
                if (ime != lastInset) {
                    lastInset = ime;
                    float css = ime / getResources().getDisplayMetrics().density;
                    web.evaluateJavascript("window.cpc && window.cpc.setKeyboardInset(" + css + ")", null);
                }
            }
        });
    }

    // ------------------------------------------------------------------ phone info
    String deviceInfo() {
        JSONObject o = new JSONObject();
        try {
            ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            o.put("ramMb", mi.totalMem / (1024 * 1024));
            o.put("lowRam", am.isLowRamDevice());
            o.put("cores", Runtime.getRuntime().availableProcessors());
            DisplayMetrics dm = new DisplayMetrics();
            getWindowManager().getDefaultDisplay().getRealMetrics(dm);
            o.put("screenShort", Math.min(dm.widthPixels, dm.heightPixels));
            o.put("screenLong", Math.max(dm.widthPixels, dm.heightPixels));
            o.put("density", dm.density);
            o.put("perfClass", Build.VERSION.SDK_INT >= 31 ? Build.VERSION.MEDIA_PERFORMANCE_CLASS : 0);
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("model", Build.MANUFACTURER + " " + Build.MODEL);
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            String net = "none";
            boolean metered = true;
            Network n = cm.getActiveNetwork();
            NetworkCapabilities nc = n == null ? null : cm.getNetworkCapabilities(n);
            if (nc != null) {
                if (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) net = "wifi";
                else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) net = "ethernet";
                else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) net = "cellular";
                else net = "other";
                metered = !nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
                o.put("downKbps", nc.getLinkDownstreamBandwidthKbps());
            }
            o.put("network", net);
            o.put("metered", metered);
            o.put("dataSaver", cm.getRestrictBackgroundStatus() == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED);
        } catch (Exception ignored) { }
        return o.toString();
    }

    void watchNetwork() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            netCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                    ui.post(() -> {
                        if (web != null && isPortal(webUrl)) {
                            web.evaluateJavascript("window.cpc && window.cpc.deviceChanged && window.cpc.deviceChanged()", null);
                        }
                    });
                }
            };
            cm.registerDefaultNetworkCallback(netCallback);
        } catch (Exception ignored) { }
    }

    // ------------------------------------------------------------------ downloads, files
    static String guessName(String url, String disposition) {
        String name = null;
        if (disposition != null) {
            Matcher m = Pattern.compile("filename\\*=UTF-8''([^;]+)").matcher(disposition);
            if (m.find()) name = Uri.decode(m.group(1));
            else {
                m = Pattern.compile("filename=\"?([^\";]+)").matcher(disposition);
                if (m.find()) name = m.group(1);
            }
        }
        if (name == null) {
            String p = Uri.parse(url).getQueryParameter("path");
            if (p != null) name = p.substring(p.lastIndexOf('/') + 1);
        }
        if (name == null || name.isEmpty()) name = "download";
        return name.replaceAll("[\\\\/:*?\"<>|]", "_");
    }

    void startDownload(String url, String name, String mime) {
        if (Build.VERSION.SDK_INT <= 28
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            pendingDownload = new String[]{url, name, mime};
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, PERMISSION_REQUEST);
            return;
        }
        try {
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null) r.addRequestHeader("Cookie", cookies);
            if (web != null) r.addRequestHeader("User-Agent", web.getSettings().getUserAgentString());
            r.setTitle(name);
            r.setDescription("From your Cloud PC");
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "CloudPC/" + name);
            if (name.toLowerCase().endsWith(".apk")) r.setMimeType("application/vnd.android.package-archive");
            else if (mime != null && !mime.isEmpty()) r.setMimeType(mime);
            dm.enqueue(r);
            toast("Downloading " + name + " to Downloads/CloudPC");
        } catch (Exception e) {
            toast("Download failed: " + e.getMessage());
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == PERMISSION_REQUEST && pendingDownload != null) {
            String[] d = pendingDownload;
            pendingDownload = null;
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) startDownload(d[0], d[1], d[2]);
            else toast("Storage permission is needed to save downloads");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_REQUEST || fileCallback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null && clip.getItemCount() > 0) {
                result = new Uri[clip.getItemCount()];
                for (int i = 0; i < clip.getItemCount(); i++) result[i] = clip.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                result = new Uri[]{data.getData()};
            }
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
    }

    // ------------------------------------------------------------------ small helpers
    void openExternal(String url) {
        try {
            Intent i = url.startsWith("intent:") ? Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
                    : new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(i);
        } catch (Exception e) {
            toast("No app can open this link");
        }
    }

    void toast(String text) {
        ui.post(() -> Toast.makeText(this, text, Toast.LENGTH_SHORT).show());
    }

    void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Cloud PC", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Tells you when your Cloud PC is ready");
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    void askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && !prefs.getBoolean("askedNotify", false)
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            prefs.edit().putBoolean("askedNotify", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, PERMISSION_REQUEST + 1);
        }
    }

    @SuppressWarnings("deprecation")
    void notifyReady(String title, String text) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
            b.setSmallIcon(android.R.drawable.stat_sys_download_done)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setContentIntent(pi)
                    .setAutoCancel(true);
            nm.notify(1, b.build());
        } catch (Exception ignored) { }
    }

    @SuppressWarnings("deprecation")
    void vibrate(int ms) {
        try {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(Math.max(5, Math.min(ms, 300)), VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(Math.max(5, Math.min(ms, 300)));
        } catch (Exception ignored) { }
    }

    // ------------------------------------------------------------------ JavaScript bridge
    /** Methods for the home page and the portal page. Only those two may call them. */
    class Bridge {
        final WebView owner;

        Bridge(WebView owner) { this.owner = owner; }

        boolean ok() { return trusted(urlOf(owner)); }

        @JavascriptInterface
        public String getState() {
            if (!ok()) return "{}";
            JSONObject o = new JSONObject();
            try {
                o.put("signedIn", signedIn());
                o.put("codespace", prefs.getString("codespace", ""));
                o.put("state", state);
                o.put("note", note);
                o.put("elapsed", startingSince > 0 && "starting".equals(state) ? (SystemClock.elapsedRealtime() - startingSince) / 1000 : 0);
                o.put("probes", probes);
                o.put("portalOk", prefs.getLong("portalOk", 0));
                o.put("phase", lastPhase);
                o.put("version", BuildConfig.VERSION_NAME);
                o.put("repo", repo());
                o.put("branch", branch());
                o.put("autoStart", prefs.getBoolean("autoStart", true));
                o.put("ghTitle", ghTitle);
                o.put("ghText", ghText);
                o.put("ghWb", ghWorkbench);
                o.put("problem", problem);
                o.put("probeNote", probeNote);
                o.put("probeWhere", probeWhere);
                o.put("probeCode", probeCode);
                o.put("probeGithub", probeGithub);
                o.put("firstTime", prefs.getLong("portalOk", 0) == 0);
            } catch (Exception ignored) { }
            return o.toString();
        }

        @JavascriptInterface
        public String deviceInfo() { return ok() ? MainActivity.this.deviceInfo() : "{}"; }

        @JavascriptInterface
        public void startPc() { if (ok()) ui.post(MainActivity.this::startPc); }

        @JavascriptInterface
        public void createPc() { if (ok()) ui.post(MainActivity.this::createPc); }

        @JavascriptInterface
        public void createNewPc() {
            if (!ok()) return;
            ui.post(() -> { MainActivity.this.forgetPc(); MainActivity.this.createPc(); });
        }

        @JavascriptInterface
        public void openPc() { if (ok()) ui.post(MainActivity.this::openPortal); }

        @JavascriptInterface
        public void cancelStart() { if (ok()) ui.post(MainActivity.this::stopStarting); }

        @JavascriptInterface
        public void forgetPc() { if (ok()) ui.post(MainActivity.this::forgetPc); }

        @JavascriptInterface
        public void setAutoStart(boolean on) { if (ok()) prefs.edit().putBoolean("autoStart", on).apply(); }

        @JavascriptInterface
        public void signOutGithub() {
            if (!ok()) return;
            ui.post(() -> {
                CookieManager.getInstance().removeAllCookies(null);
                CookieManager.getInstance().flush();
                forgetPc();
                web.evaluateJavascript("window.homeRefresh && homeRefresh()", null);
            });
        }

        @JavascriptInterface
        public void openCodespaces() { if (ok()) ui.post(() -> { setDesktopMode(false); state = "idle"; web.loadUrl("https://github.com/codespaces"); }); }

        @JavascriptInterface
        public void openGithub(String path) {
            if (!ok() || path == null || !path.startsWith("/")) return;
            ui.post(() -> { setDesktopMode(false); web.loadUrl("https://github.com" + path); });
        }

        @JavascriptInterface
        public void showGithub() { if (ok()) ui.post(() -> showBg(true)); }

        @JavascriptInterface
        public void connectNow() { if (ok()) ui.post(MainActivity.this::openPortal); }

        @JavascriptInterface
        public void openCodespacePage() {
            if (!ok()) return;
            String name = prefs.getString("codespace", "");
            if (!name.isEmpty()) ui.post(() -> { stopStarting(); web.loadUrl("https://" + name + ".github.dev/"); });
        }

        @JavascriptInterface
        public void openUrl(String url) { if (ok() && url != null && url.startsWith("https://")) ui.post(() -> openExternal(url)); }

        @JavascriptInterface
        public void portalReady(String json) {
            if (owner == probe) ui.post(MainActivity.this::onPortalReady);
        }

        @JavascriptInterface
        public void portalError(String error) { note = "Waiting for the Cloud PC portal"; }

        @JavascriptInterface
        public void pageReady(String which) { }

        @JavascriptInterface
        public void setDesktopMode(boolean on) { if (ok()) ui.post(() -> MainActivity.this.setDesktopMode(on)); }

        @JavascriptInterface
        public void onPhase(String phase, String title) {
            if (!ok()) return;
            String before = lastPhase;
            lastPhase = phase == null ? "" : phase;
            if ("ready".equals(lastPhase) && !before.isEmpty() && !"ready".equals(before) && !foreground) {
                notifyReady("Your Cloud PC is ready", "Windows and Unity are set up. Tap to open.");
            }
        }

        @JavascriptInterface
        public void onDesktop(String s) { }

        @JavascriptInterface
        public void onKeyboard(boolean visible) { }

        @JavascriptInterface
        public void setClipboard(String text) {
            if (!ok()) return;
            ui.post(() -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    cm.setPrimaryClip(ClipData.newPlainText("Cloud PC", text));
                } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface
        public String getClipboard() {
            if (!ok()) return null;
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                ClipData c = cm.getPrimaryClip();
                if (c == null || c.getItemCount() == 0) return "";
                CharSequence t = c.getItemAt(0).coerceToText(MainActivity.this);
                return t == null ? "" : t.toString();
            } catch (Exception e) {
                return null;
            }
        }

        @JavascriptInterface
        public void vibrate(int ms) { if (ok()) MainActivity.this.vibrate(ms); }

        @JavascriptInterface
        public boolean download(String url, String name) {
            if (!ok() || url == null || !isPortal(url)) return false;
            ui.post(() -> startDownload(url, guessName(url, null).equals("download") ? name : guessName(url, null), null));
            return true;
        }

        @JavascriptInterface
        public void home() { if (ok()) ui.post(MainActivity.this::goHome); }

        @JavascriptInterface
        public void toast(String text) { if (ok()) MainActivity.this.toast(text); }
    }
}
