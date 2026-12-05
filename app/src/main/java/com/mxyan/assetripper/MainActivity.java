package com.mxyan.assetripper;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UnsupportedEncodingException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Asset Digger's single screen: the engine's web interface (AssetRipper, running locally)
 * inside a WebView, wrapped in a native top bar, bottom navigation, bottom sheets, file pickers,
 * progress cards and ZIP export.
 */
public class MainActivity extends Activity implements ServerController.Listener {
    private static final int REQ_FILE_CHOOSER = 7;
    private static final Pattern PROGRESS = Pattern.compile("\\((\\d+)/(\\d+)\\)");

    private ServerController server;
    private LinearLayout root;
    private TextView statusChip;
    private FrameLayout content;
    private WebView web;
    private ProgressBar pageProgress;

    private View startPanel;
    private TextView startTitle;
    private TextView startDetail;
    private ProgressBar startProgress;
    private TextView startPrimary;

    private FrameLayout busyPanel;
    private TextView busyTitle;
    private TextView busyDetail;
    private ProgressBar busyBar;
    private TextView busyLog;

    private final List<View[]> navItems = new ArrayList<>();

    private String loadedBase;
    private String pendingLoad;
    private String pendingLoadLabel;
    private String injectScript;
    private String themeCss;
    private ValueCallback<Uri[]> fileChooserCallback;
    private boolean busyActive;
    private boolean busyNavStarted;
    private boolean busyFromNative;
    private boolean zipPhase;
    private String busyLive;
    private long busySince;
    private boolean askedPermissionThisRun;
    private boolean actionRunning;
    private GameFormat.Result loadedFormat;
    private String loadedFormatPath;
    /** GLB files the 3D viewer may load, by id (served under /__ad/glb/<id>/). */
    private final java.util.concurrent.ConcurrentHashMap<String, File> viewerFiles =
            new java.util.concurrent.ConcurrentHashMap<>();
    private final java.util.concurrent.atomic.AtomicInteger viewerSeq = new java.util.concurrent.atomic.AtomicInteger();

    private final Runnable busyTicker = new Runnable() {
        @Override
        public void run() {
            if (!busyActive) {
                return;
            }
            long s = (SystemClock.elapsedRealtime() - busySince) / 1000;
            String line = server.lastLogLine();
            if (!zipPhase) {
                Matcher m = PROGRESS.matcher(line == null ? "" : line);
                if (m.find()) {
                    try {
                        int a = Integer.parseInt(m.group(1));
                        int b = Integer.parseInt(m.group(2));
                        if (b > 0 && a <= b) {
                            setBusyProgress(a * 1000 / b);
                        }
                    } catch (NumberFormatException ignored) {
                    }
                }
            }
            String live = zipPhase && busyLive != null ? busyLive : line;
            busyLog.setText(String.format(Locale.US, "%d:%02d  ·  %s", s / 60, s % 60, live == null ? "" : live));
            Util.MAIN.postDelayed(this, 1000);
        }
    };

    // ------------------------------------------------------------------ lifecycle

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        server = ServerController.get(this);
        buildUi();
        setContentView(root);
        handleIntent(getIntent());
        ServerService.start(this);
        if (!StoragePermission.granted(this)) {
            askStoragePermission();
        } else {
            ensureUserFolders();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        server.addListener(this);
        onServerState(server.getState(), server.getDetail());
        if (server.getState() == ServerController.State.IDLE) {
            ServerService.start(this);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        server.removeListener(this);
    }

    @Override
    protected void onDestroy() {
        Util.MAIN.removeCallbacks(busyTicker);
        Util.MAIN.removeCallbacks(installTicker);
        if (web != null) {
            web.destroy();
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (busyPanel.getVisibility() == View.VISIBLE) {
            hideBusy();
            return;
        }
        if (web != null && web.canGoBack() && startPanel.getVisibility() != View.VISIBLE) {
            web.goBack();
            return;
        }
        new Sheet(this, "Leave Asset Digger?", "Keep it running to finish a long export in the background.")
                .action(R.drawable.ic_home, Ui.TEAL, "Keep running", "Go to the home screen", true, () -> moveTaskToBack(true))
                .action(R.drawable.ic_power, Ui.RED, "Stop and exit", "Stops the engine", true, this::exitApp)
                .show();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && fileChooserCallback != null) {
            fileChooserCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            fileChooserCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != StoragePermission.REQUEST_CODE) {
            return;
        }
        if (StoragePermission.granted(this)) {
            ensureUserFolders();
            Toast.makeText(this, "Storage access granted", Toast.LENGTH_SHORT).show();
        } else {
            new AlertDialog.Builder(this)
                    .setTitle("No storage access")
                    .setMessage("Without it, Asset Digger cannot read game files from your storage or save exports there. "
                            + "Installed games can still be opened.\n\nYou can allow it later in Android settings → Apps → "
                            + getString(R.string.app_name) + " → Permissions.")
                    .setPositiveButton("Open settings", (d, w) -> StoragePermission.openAppSettings(this))
                    .setNegativeButton("Not now", null)
                    .show();
        }
    }

    // ------------------------------------------------------------------ UI

    private void buildUi() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Ui.BG);

        FrameLayout logo = Ui.logo(this, 38);
        LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams) logo.getLayoutParams();
        lp.leftMargin = Util.dp(this, 8);
        TextView title = Ui.title(this, getString(R.string.app_name), 19);
        statusChip = Ui.statusChip(this);
        Ui.setStatus(this, statusChip, "Starting", Ui.ACCENT);
        LinearLayout statusRow = new LinearLayout(this);
        statusRow.addView(statusChip);
        root.addView(Ui.topBar(this, logo, title, statusRow,
                Ui.iconButton(this, R.drawable.ic_refresh, "Reload", v -> reloadPage()),
                Ui.iconButton(this, R.drawable.ic_terminal, "Engine log", v -> openLog())));

        content = new FrameLayout(this);
        web = createWebView();
        content.addView(web, matchParent());
        pageProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        pageProgress.setMax(100);
        Ui.tint(pageProgress);
        pageProgress.setVisibility(View.GONE);
        content.addView(pageProgress, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                Util.dp(this, 3), Gravity.TOP));
        startPanel = buildStartPanel();
        content.addView(startPanel, matchParent());
        busyPanel = buildBusyPanel();
        content.addView(busyPanel, matchParent());
        root.addView(content, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        root.addView(buildBottomNav());
    }

    private static FrameLayout.LayoutParams matchParent() {
        return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

    private View buildStartPanel() {
        ScrollView sv = new ScrollView(this);
        sv.setFillViewport(true);
        sv.setBackgroundColor(Ui.BG);
        sv.setClickable(true);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = Util.dp(this, 22);
        col.setPadding(pad, Util.dp(this, 36), pad, pad);

        FrameLayout logo = Ui.logo(this, 92);
        col.addView(logo);
        TextView name = Ui.title(this, getString(R.string.app_name), 27);
        name.setGravity(Gravity.CENTER);
        name.setPadding(0, Util.dp(this, 18), 0, Util.dp(this, 6));
        col.addView(name);
        TextView tag = Ui.text(this, "Open Unity games, preview their assets and export a ready-to-open Unity project, "
                + "right on your phone.", 14.5f, Ui.TEXT2, Ui.REGULAR);
        tag.setGravity(Gravity.CENTER);
        tag.setLineSpacing(0, 1.15f);
        col.addView(tag);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(Ui.outlined(this, Ui.SURFACE, Ui.BORDER, 22));
        int cp = Util.dp(this, 18);
        card.setPadding(cp, cp, cp, cp);
        startTitle = Ui.title(this, "Starting", 17);
        card.addView(startTitle);
        startDetail = Ui.text(this, "", 13.5f, Ui.TEXT2, Ui.REGULAR);
        startDetail.setTextIsSelectable(true);
        startDetail.setLineSpacing(0, 1.15f);
        startDetail.setPadding(0, Util.dp(this, 6), 0, Util.dp(this, 12));
        card.addView(startDetail);
        startProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        startProgress.setMax(1000);
        startProgress.setIndeterminate(true);
        Ui.tint(startProgress);
        card.addView(startProgress, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Util.dp(this, 8)));
        LinearLayout buttons = new LinearLayout(this);
        buttons.setPadding(0, Util.dp(this, 14), 0, 0);
        startPrimary = Ui.pill(this, "Start engine", R.drawable.ic_power, true);
        startPrimary.setOnClickListener(v -> ServerService.start(this));
        buttons.addView(startPrimary, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView logBtn = Ui.pill(this, "View log", R.drawable.ic_terminal, false);
        logBtn.setOnClickListener(v -> openLog());
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        blp.leftMargin = Util.dp(this, 10);
        buttons.addView(logBtn, blp);
        card.addView(buttons);
        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        cardLp.topMargin = Util.dp(this, 26);
        col.addView(card, cardLp);

        TextView foot = Ui.text(this, "Powered by AssetRipper (GPL-3.0)", 12, Ui.TEXT3, Ui.REGULAR);
        foot.setGravity(Gravity.CENTER);
        foot.setPadding(0, Util.dp(this, 20), 0, 0);
        col.addView(foot);
        sv.addView(col);
        return sv;
    }

    private FrameLayout buildBusyPanel() {
        FrameLayout scrim = new FrameLayout(this);
        scrim.setBackgroundColor(0xD907080B);
        scrim.setClickable(true);
        scrim.setVisibility(View.GONE);
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setBackground(Ui.outlined(this, Ui.SURFACE, Ui.BORDER, 26));
        int p = Util.dp(this, 22);
        card.setPadding(p, p, p, Util.dp(this, 18));
        ProgressBar spinner = new ProgressBar(this);
        Ui.tint(spinner);
        card.addView(spinner, new LinearLayout.LayoutParams(Util.dp(this, 44), Util.dp(this, 44)));
        busyTitle = Ui.title(this, "", 18);
        busyTitle.setGravity(Gravity.CENTER);
        busyTitle.setPadding(0, Util.dp(this, 14), 0, Util.dp(this, 4));
        card.addView(busyTitle);
        busyDetail = Ui.text(this, "", 13.5f, Ui.TEXT2, Ui.REGULAR);
        busyDetail.setGravity(Gravity.CENTER);
        card.addView(busyDetail);
        busyBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        busyBar.setMax(1000);
        Ui.tint(busyBar);
        busyBar.setVisibility(View.GONE);
        LinearLayout.LayoutParams barLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Util.dp(this, 8));
        barLp.topMargin = Util.dp(this, 14);
        card.addView(busyBar, barLp);
        busyLog = Ui.text(this, "", 11, 0xFF9FE6D8, Ui.MONO);
        busyLog.setGravity(Gravity.CENTER);
        busyLog.setMaxLines(3);
        busyLog.setPadding(Util.dp(this, 10), Util.dp(this, 8), Util.dp(this, 10), Util.dp(this, 8));
        busyLog.setBackground(Ui.rounded(this, 0xFF0A0C10, 12));
        LinearLayout.LayoutParams logLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        logLp.topMargin = Util.dp(this, 14);
        card.addView(busyLog, logLp);
        LinearLayout row = new LinearLayout(this);
        row.setPadding(0, Util.dp(this, 14), 0, 0);
        TextView log = Ui.pill(this, "View log", R.drawable.ic_terminal, false);
        log.setOnClickListener(v -> openLog());
        row.addView(log, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView hide = Ui.pill(this, "Hide", 0, false);
        hide.setOnClickListener(v -> hideBusy());
        LinearLayout.LayoutParams hlp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        hlp.leftMargin = Util.dp(this, 10);
        row.addView(hide, hlp);
        card.addView(row, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        FrameLayout.LayoutParams clp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        int m = Util.dp(this, 18);
        clp.setMargins(m, m, m, m);
        scrim.addView(card, clp);
        return scrim;
    }

    private View buildBottomNav() {
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setBackgroundColor(Ui.SURFACE);
        wrap.addView(Ui.divider(this));
        LinearLayout nav = new LinearLayout(this);
        nav.setOrientation(LinearLayout.HORIZONTAL);
        nav.setPadding(Util.dp(this, 6), Util.dp(this, 6), Util.dp(this, 6), Util.dp(this, 8));
        nav.addView(navItem(R.drawable.ic_home, "Home", v -> openPage("")), navLp());
        nav.addView(navItem(R.drawable.ic_folder_open, "Open", v -> showOpenSheet()), navLp());
        nav.addView(navItem(R.drawable.ic_gamepad, "Play", v -> showPlaySheet()), navLp());
        nav.addView(navItem(R.drawable.ic_archive, "Export", v -> showExportSheet()), navLp());
        nav.addView(navItem(R.drawable.ic_more_horiz, "More", v -> showMoreSheet()), navLp());
        wrap.addView(nav);
        return wrap;
    }

    private static LinearLayout.LayoutParams navLp() {
        return new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
    }

    private View navItem(int iconRes, String label, View.OnClickListener onClick) {
        LinearLayout item = new LinearLayout(this);
        item.setOrientation(LinearLayout.VERTICAL);
        item.setGravity(Gravity.CENTER_HORIZONTAL);
        item.setPadding(0, Util.dp(this, 4), 0, Util.dp(this, 2));
        item.setBackground(Ui.rippleOnly(this, 18));
        item.setClickable(true);
        item.setFocusable(true);
        item.setOnClickListener(onClick);
        FrameLayout pill = new FrameLayout(this);
        ImageView icon = new ImageView(this);
        icon.setImageResource(iconRes);
        icon.setImageTintList(ColorStateList.valueOf(Ui.TEXT2));
        pill.addView(icon, new FrameLayout.LayoutParams(Util.dp(this, 22), Util.dp(this, 22), Gravity.CENTER));
        item.addView(pill, new LinearLayout.LayoutParams(Util.dp(this, 60), Util.dp(this, 30)));
        TextView text = Ui.text(this, label, 12, Ui.TEXT2, Ui.MEDIUM);
        text.setPadding(0, Util.dp(this, 3), 0, 0);
        item.addView(text);
        navItems.add(new View[]{pill, icon, text});
        return item;
    }

    private void selectNav(int index) {
        for (int i = 0; i < navItems.size(); i++) {
            View[] v = navItems.get(i);
            boolean on = i == index;
            v[0].setBackground(on ? Ui.rounded(this, Ui.ACCENT_SOFT, 999) : null);
            ((ImageView) v[1]).setImageTintList(ColorStateList.valueOf(on ? Ui.ACCENT : Ui.TEXT2));
            ((TextView) v[2]).setTextColor(on ? Ui.TEXT : Ui.TEXT2);
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private WebView createWebView() {
        WebView w = new WebView(this);
        w.setBackgroundColor(Ui.BG);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE); // pages change whenever a game is loaded
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
        w.addJavascriptInterface(new WebBridge(this), "AndroidBridge");
        w.setWebViewClient(new Client());
        w.setWebChromeClient(new Chrome());
        w.setDownloadListener((url, userAgent, contentDisposition, mimeType, length) ->
                downloadFromServer(url, URLUtil.guessFileName(url, contentDisposition, mimeType)));
        return w;
    }

    private void recreateWebView() {
        if (web != null) {
            content.removeView(web);
            try {
                web.destroy();
            } catch (Throwable ignored) {
            }
        }
        web = createWebView();
        content.addView(web, 0, matchParent());
        loadedBase = null;
        if (server.isRunning()) {
            loadedBase = server.baseUrl();
            loadEngine(loadedBase);
        }
    }

    /** Seeds the per-session token cookie (so the private proxy admits it), then navigates. */
    private void loadEngine(String url) {
        String token = server.token();
        if (server.isProxied() && token != null) {
            try {
                String origin = server.baseUrl();
                origin = origin.endsWith("/") ? origin.substring(0, origin.length() - 1) : origin;
                CookieManager.getInstance().setCookie(origin,
                        EngineProxy.cookieName() + "=" + token + "; Path=/");
                CookieManager.getInstance().flush();
            } catch (Throwable ignored) {
            }
        }
        web.loadUrl(url);
    }

    private final Runnable installTicker = new Runnable() {
        @Override
        public void run() {
            int p = server.installProgress();
            if (p >= 0) {
                startProgress.setIndeterminate(false);
                startProgress.setProgress(p);
            }
            if (server.getState() == ServerController.State.INSTALLING) {
                Util.MAIN.postDelayed(this, 300);
            }
        }
    };

    private void showStatus(String title, String detail, boolean working, boolean showStart) {
        startPanel.setVisibility(View.VISIBLE);
        startTitle.setText(title);
        startDetail.setText(detail);
        startProgress.setVisibility(working ? View.VISIBLE : View.GONE);
        startProgress.setIndeterminate(true);
        startPrimary.setVisibility(showStart ? View.VISIBLE : View.GONE);
    }

    void showBusy(String title, String detail) {
        busyActive = true;
        busyNavStarted = false;
        zipPhase = false;
        busyLive = null;
        busySince = SystemClock.elapsedRealtime();
        busyTitle.setText(title);
        busyDetail.setText(detail);
        busyLog.setText("");
        busyBar.setVisibility(View.GONE);
        busyPanel.setVisibility(View.VISIBLE);
        Ui.setStatus(this, statusChip, "Working", Ui.ACCENT);
        Util.MAIN.removeCallbacks(busyTicker);
        Util.MAIN.post(busyTicker);
    }

    private void setBusyProgress(int permille) {
        busyBar.setVisibility(View.VISIBLE);
        busyBar.setProgress(Math.max(0, Math.min(1000, permille)));
    }

    /** Busy overlay requested by a page (a form we did not take over); hidden when the next page loads. */
    void showBusyFromPage(String title) {
        if (actionRunning) {
            return;
        }
        busyFromNative = false;
        showBusy(title, "Big games can take several minutes. Keep this app open.");
    }

    private void hideBusy() {
        busyActive = false;
        busyPanel.setVisibility(View.GONE);
        Util.MAIN.removeCallbacks(busyTicker);
        refreshStatusChip();
    }

    private void showBusyAgain() {
        busyPanel.setVisibility(View.VISIBLE);
        busyActive = true;
        Util.MAIN.removeCallbacks(busyTicker);
        Util.MAIN.post(busyTicker);
    }

    private void refreshStatusChip() {
        if (actionRunning) {
            Ui.setStatus(this, statusChip, "Working", Ui.ACCENT);
            return;
        }
        switch (server.getState()) {
            case RUNNING:
                Ui.setStatus(this, statusChip, "Ready", Ui.TEAL);
                break;
            case INSTALLING:
            case STARTING:
                Ui.setStatus(this, statusChip, "Starting", Ui.ACCENT);
                break;
            case STOPPING:
                Ui.setStatus(this, statusChip, "Stopping", Ui.ACCENT);
                break;
            default:
                Ui.setStatus(this, statusChip, "Stopped", Ui.RED);
                break;
        }
    }

    private static String lastLines(String text, int n) {
        String[] lines = text.split("\n");
        StringBuilder b = new StringBuilder();
        for (int i = Math.max(0, lines.length - n); i < lines.length; i++) {
            b.append(lines[i]).append('\n');
        }
        return b.toString();
    }

    // ------------------------------------------------------------------ server state

    @Override
    public void onServerState(ServerController.State state, String detail) {
        refreshStatusChip();
        switch (state) {
            case INSTALLING:
                showStatus("Setting things up", detail + "\nThis happens only once after installing or updating.", true, false);
                Util.MAIN.removeCallbacks(installTicker);
                Util.MAIN.post(installTicker);
                break;
            case STARTING:
                showStatus("Starting the engine", detail, true, false);
                break;
            case STOPPING:
                showStatus("Stopping the engine", detail, true, false);
                break;
            case RUNNING:
                startPanel.setVisibility(View.GONE);
                String base = server.baseUrl();
                if (!base.equals(loadedBase)) {
                    loadedBase = base;
                    loadEngine(base);
                }
                if (pendingLoad != null) {
                    String p = pendingLoad;
                    String l = pendingLoadLabel;
                    pendingLoad = null;
                    pendingLoadLabel = null;
                    loadPath(p, l);
                }
                break;
            case FAILED:
                hideBusy();
                loadedBase = null;
                showStatus("The engine stopped", detail + "\n\nLast output:\n" + lastLines(server.logSnapshot(), 12),
                        false, true);
                startPrimary.setText("Start again");
                break;
            case IDLE:
            default:
                hideBusy();
                loadedBase = null;
                showStatus("Engine stopped", "Tap \"Start engine\" to launch it.", false, true);
                startPrimary.setText("Start engine");
                break;
        }
    }

    // ------------------------------------------------------------------ sheets

    void showOpenSheet() {
        Sheet s = new Sheet(this, "Open a game", "APK, XAPK, APKS, OBB, asset bundles or a whole data folder");
        s.action(R.drawable.ic_folder_open, "Browse files", "Pick a game file or folder on this phone",
                () -> PathPicker.show(this, PathPicker.Mode.LOAD, null, p -> {
                    if (p != null) {
                        loadPath(p, null);
                    }
                }));
        s.action(R.drawable.ic_gamepad, "Installed games", "Unpack a game installed on this phone (all its APKs)",
                this::pickInstalledGame);
        s.action(R.drawable.ic_keyboard, "Type a path", "e.g. /storage/emulated/0/Download/game.apk", this::askTypedPath);
        List<String[]> recents = recents();
        if (!recents.isEmpty()) {
            s.section("Recent");
            for (final String[] r : recents) {
                s.action(R.drawable.ic_history, Ui.TEAL, r[1], Util.displayPath(r[0]), true, () -> loadPath(r[0], r[1]));
            }
        }
        s.show();
    }

    void showExportSheet() {
        if (!server.isRunning()) {
            Toast.makeText(this, "The engine is not running yet", Toast.LENGTH_SHORT).show();
            return;
        }
        checkLoaded(loaded -> {
            if (isFinishing()) {
                return;
            }
            if (loaded) {
                withFormat(fmt -> showExportSheetWith(true, fmt));
            } else {
                showExportSheetWith(false, GameFormat.UNKNOWN_RESULT);
            }
        });
    }

    private void showExportSheetWith(final boolean loaded, final GameFormat.Result fmt) {
        {
            final boolean il2cpp = fmt.kind == GameFormat.Kind.IL2CPP;
            // Checkbox state for "include the game's own code files"; read when an export runs.
            final boolean[] includeCode = {false};
            String sub = loaded ? fmt.summary() : "Open a game first, then export it here.";
            Sheet s = new Sheet(this, "Export", sub);
            if (loaded && fmt.kind == GameFormat.Kind.MONO) {
                s.note("Mono game — the export includes the real decompiled C# source.");
            } else if (il2cpp) {
                s.note("IL2CPP game — its C# was compiled to machine code when the game was built, so the script "
                        + "files export as empty outlines (names only, no code). Assets still export fully. No tool "
                        + "can rebuild IL2CPP source; the method map below gives names and addresses for a desktop "
                        + "disassembler.");
            }
            s.section("For Unity");
            s.action(R.drawable.ic_zip, Ui.ACCENT, "Unity project as ZIP",
                    "Recommended. One ZIP: unzip it and open the folder in Unity Hub", loaded,
                    () -> exportZip("UnityProject", includeCode[0]));
            s.action(R.drawable.ic_cube, Ui.ACCENT, "Unity project as folder", "Saved to AssetDigger/Exports", loaded,
                    () -> exportGame("UnityProject", Util.defaultExportFolder().getAbsolutePath(), true));
            s.section("Assets only");
            s.action(R.drawable.ic_zip, Ui.TEAL, "Assets as ZIP", "Images, audio, models and text in one ZIP", loaded,
                    () -> exportZip("PrimaryContent", includeCode[0]));
            s.action(R.drawable.ic_image, Ui.TEAL, "Assets as folder", "Saved to AssetDigger/Exports", loaded,
                    () -> exportGame("PrimaryContent", Util.defaultExportFolder().getAbsolutePath(), true));
            if (il2cpp) {
                s.section("IL2CPP code");
                s.action(R.drawable.ic_search, Ui.TEAL, "Method map", mapActionSub(fmt), loaded,
                        () -> showMethodMapSheet(fmt));
                if (fmt.hasOriginalCode()) {
                    s.view(codeCheckbox(includeCode, fmt));
                }
            }
            s.section("More");
            s.action(R.drawable.ic_tune, Ui.TEXT2, "Advanced export", "Choose any folder and options", true,
                    () -> openPage("Commands"));
            if (!loaded) {
                s.action(R.drawable.ic_folder_open, Ui.ACCENT, "Open a game", null, true, this::showOpenSheet);
            }
            s.show();
        }
    }

    private String mapActionSub(GameFormat.Result fmt) {
        if (fmt.canMapMethods()) {
            return "Names + addresses of every method (for IDA / Ghidra)";
        }
        return fmt.metadataProtected || fmt.libProtected ? "This game's code is protected — no map" : "Needs an IL2CPP game";
    }

    /** Checkbox for "include the game's own code files" in an export. */
    private CheckBox codeCheckbox(boolean[] holder, GameFormat.Result fmt) {
        CheckBox cb = new CheckBox(this);
        String what = fmt.packageName != null ? "the game's APKs, libil2cpp.so and global-metadata.dat"
                : "libil2cpp.so and global-metadata.dat";
        cb.setText("Also include the game's own code files (" + what + ")");
        cb.setTextColor(Ui.TEXT2);
        cb.setTextSize(13f);
        cb.setButtonTintList(ColorStateList.valueOf(Ui.ACCENT));
        cb.setPadding(Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 6), Ui.dp(this, 8));
        cb.setChecked(holder[0]);
        cb.setOnCheckedChangeListener((v, checked) -> holder[0] = checked);
        return cb;
    }

    private void showMoreSheet() {
        new Sheet(this, "More", null)
                .action(R.drawable.ic_search, "Search assets", "Find assets by name", () -> openPage("Search/View"))
                .action(R.drawable.ic_terminal, "IL2CPP method map", "Names + addresses for IDA / Ghidra",
                        this::openMethodMap)
                .action(R.drawable.ic_settings, "Engine settings", "Export formats, script and texture options",
                        () -> openPage("Settings/Edit"))
                .action(R.drawable.ic_tune, "Configuration files", null, () -> openPage("ConfigurationFiles"))
                .action(R.drawable.ic_folder, "My files", "Where exports and saved assets go", this::showFilesInfo)
                .action(R.drawable.ic_terminal, "Engine log", "Live output of the engine", this::openLog)
                .action(R.drawable.ic_restart, "Restart engine", "Closes the open game", this::restartEngine)
                .action(R.drawable.ic_sweep, "Free up space", "Delete unpacked games and temporary files", this::confirmClean)
                .action(R.drawable.ic_info, "About", null, this::showAbout)
                .action(R.drawable.ic_power, Ui.RED, "Stop and exit", null, true, this::exitApp)
                .show();
    }

    // ------------------------------------------------------------------ navigation helpers

    private void openPage(String path) {
        if (!server.isRunning()) {
            Toast.makeText(this, "The engine is not running yet", Toast.LENGTH_SHORT).show();
            return;
        }
        loadEngine(server.baseUrl() + path);
    }

    private void reloadPage() {
        if (server.isRunning()) {
            web.reload();
        } else {
            ServerService.start(this);
        }
    }

    private void openLog() {
        startActivity(new Intent(this, LogActivity.class));
    }

    private void restartEngine() {
        hideBusy();
        server.restart();
        ServerService.start(this);
    }

    private void exitApp() {
        hideBusy();
        ServerService.stop(this);
        finishAndRemoveTask();
    }

    interface BoolCallback {
        void on(boolean value);
    }

    /** Asks the engine whether a game is loaded (its Commands page then shows export options). */
    private void checkLoaded(BoolCallback cb) {
        final String url = server.baseUrl() + "Commands";
        new Thread(() -> {
            boolean loaded = false;
            HttpURLConnection c = null;
            try {
                c = server.openConnection(url);
                c.setConnectTimeout(3000);
                c.setReadTimeout(8000);
                try (InputStream in = c.getInputStream()) {
                    loaded = Util.readAll(in).contains("export_path");
                }
            } catch (IOException ignored) {
            } finally {
                if (c != null) {
                    c.disconnect();
                }
            }
            final boolean fl = loaded;
            runOnUiThread(() -> cb.on(fl));
        }, "check-loaded").start();
    }

    // ------------------------------------------------------------------ opening games

    private void pickInstalledGame() {
        AppPicker.show(this, p -> {
            if (p != null) {
                loadPath(p, null);
            }
        });
    }

    private void askTypedPath() {
        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        input.setText(Util.primaryStorage().getAbsolutePath() + "/");
        input.setTextColor(Ui.TEXT);
        int pad = Util.dp(this, 20);
        LinearLayout wrap = new LinearLayout(this);
        wrap.setPadding(pad, pad / 2, pad, 0);
        wrap.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        new AlertDialog.Builder(this)
                .setTitle("Path to a file or folder")
                .setView(wrap)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Open", (d, w) -> {
                    String p = input.getText().toString().trim();
                    if (new File(p).exists()) {
                        loadPath(p, null);
                    } else {
                        Toast.makeText(this, "Not found: " + p, Toast.LENGTH_LONG).show();
                    }
                })
                .show();
    }

    private static String formValue(String v) {
        try {
            return URLEncoder.encode(v, "UTF-8");
        } catch (UnsupportedEncodingException e) {
            return v;
        }
    }

    /** Called from the page (WebBridge). */
    void loadPath(String path) {
        loadPath(path, null);
    }

    /** Asks the engine to load a file or folder (same as its own "Load" button). */
    void loadPath(String path, String label) {
        if (path == null || path.trim().isEmpty()) {
            return;
        }
        final String p = path.trim();
        final String name = label != null ? label : labelForPath(p);
        if (!server.isRunning()) {
            pendingLoad = p;
            pendingLoadLabel = name;
            Toast.makeText(this, "The engine is starting; the game opens when it is ready", Toast.LENGTH_LONG).show();
            return;
        }
        if (!new File(p).exists()) {
            Toast.makeText(this, "Not found: " + p, Toast.LENGTH_LONG).show();
            return;
        }
        runServerAction("LoadFolder", "Path=" + formValue(p), "Opening " + name, () -> {
            setGameName(name);
            setGamePath(p);
            synchronized (this) {
                loadedFormat = null;
                loadedFormatPath = null;
            }
            prewarmFormat();
            addRecent(p, name);
            if (server.isRunning()) {
                loadEngine(server.baseUrl());
            }
        });
    }

    private String labelForPath(String path) {
        File f = new File(path);
        File staging = new File(getFilesDir(), "staging");
        if (staging.getAbsolutePath().equals(f.getParent())) {
            try {
                PackageManager pm = getPackageManager();
                return String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(f.getName(), 0)));
            } catch (Exception ignored) {
                return f.getName();
            }
        }
        String n = f.getName();
        String lower = n.toLowerCase(Locale.US);
        for (String ext : new String[]{".apk", ".xapk", ".apks", ".obb", ".zip", ".unity3d", ".bundle"}) {
            if (lower.endsWith(ext) && n.length() > ext.length()) {
                return n.substring(0, n.length() - ext.length());
            }
        }
        return n.isEmpty() ? "Game" : n;
    }

    private SharedPreferences prefs() {
        return getSharedPreferences("state", MODE_PRIVATE);
    }

    private String gameName() {
        String n = prefs().getString("game", null);
        return n == null || n.isEmpty() ? "Game" : n;
    }

    private void setGameName(String name) {
        prefs().edit().putString("game", name).apply();
    }

    /** Absolute path of the currently loaded game's input folder (the unpacked APK), or null. */
    private String gamePath() {
        String p = prefs().getString("gamePath", null);
        return p == null || p.isEmpty() || !new File(p).exists() ? null : p;
    }

    private void setGamePath(String path) {
        prefs().edit().putString("gamePath", path == null ? "" : path).apply();
    }

    interface FormatCallback {
        void onFormat(GameFormat.Result fmt);
    }

    /**
     * Runs {@code cb} on the UI thread with the game check (Mono / IL2CPP, Unity version, where the
     * code files are). The scan reads the whole folder / archive, so the first time it runs on a
     * worker thread; after that the cached result is used.
     */
    private void withFormat(final FormatCallback cb) {
        final String p = gamePath();
        GameFormat.Result cached = cachedFormat(p);
        if (p == null || cached != null) {
            cb.onFormat(cached != null ? cached : GameFormat.UNKNOWN_RESULT);
            return;
        }
        Toast.makeText(this, "Checking the game…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            final GameFormat.Result r = computeFormat(p);
            runOnUiThread(() -> {
                if (!isFinishing()) {
                    cb.onFormat(r);
                }
            });
        }, "game-check").start();
    }

    /** Starts the game check in the background right after a game opens. */
    private void prewarmFormat() {
        final String p = gamePath();
        if (p == null || cachedFormat(p) != null) {
            return;
        }
        new Thread(() -> computeFormat(p), "game-check").start();
    }

    private synchronized GameFormat.Result cachedFormat(String p) {
        return loadedFormat != null && p != null && p.equals(loadedFormatPath) ? loadedFormat : null;
    }

    private GameFormat.Result computeFormat(String p) {
        GameFormat.Result r = GameFormat.inspect(this, p);
        synchronized (this) {
            loadedFormat = r;
            loadedFormatPath = p;
        }
        return r;
    }

    private List<String[]> recents() {
        List<String[]> out = new ArrayList<>();
        String raw = prefs().getString("recents", "");
        for (String line : raw.split("\n")) {
            int tab = line.indexOf('\t');
            if (tab > 0) {
                String p = line.substring(0, tab);
                if (new File(p).exists()) {
                    out.add(new String[]{p, line.substring(tab + 1)});
                }
            }
        }
        return out;
    }

    private void addRecent(String path, String label) {
        StringBuilder b = new StringBuilder(path).append('\t').append(label.replace('\n', ' ').replace('\t', ' '));
        int n = 1;
        for (String[] r : recents()) {
            if (r[0].equals(path) || n >= 5) {
                continue;
            }
            b.append('\n').append(r[0]).append('\t').append(r[1]);
            n++;
        }
        prefs().edit().putString("recents", b.toString()).apply();
    }

    // ------------------------------------------------------------------ export

    /** Exports to a folder (same as the buttons on the engine's Commands page). */
    void exportGame(String kind, String path, boolean createSubfolder) {
        if (!"UnityProject".equals(kind) && !"PrimaryContent".equals(kind)) {
            return;
        }
        if (path == null || path.trim().isEmpty()) {
            Toast.makeText(this, "Choose an export folder first", Toast.LENGTH_LONG).show();
            return;
        }
        if (!server.isRunning()) {
            Toast.makeText(this, "The engine is not running", Toast.LENGTH_SHORT).show();
            return;
        }
        if (!StoragePermission.granted(this) && path.startsWith(Util.primaryStorage().getAbsolutePath())) {
            StoragePermission.request(this);
            Toast.makeText(this, "Allow storage access, then export again", Toast.LENGTH_LONG).show();
            return;
        }
        final String p = path.trim();
        //noinspection ResultOfMethodCallIgnored
        new File(p).mkdirs();
        final long started = System.currentTimeMillis();
        String title = "UnityProject".equals(kind) ? "Exporting Unity project" : "Exporting assets";
        String body = "Path=" + formValue(p) + "&CreateSubfolder=" + (createSubfolder ? "true" : "false");
        runServerAction("Export/" + kind, body, title, () -> {
            showExportResult(p, createSubfolder, started);
            if (server.isRunning()) {
                web.reload();
            }
        });
    }

    void exportZip(String kind) {
        exportZip(kind, false);
    }

    /** Exports to a private folder, then packs everything into one ZIP in AssetDigger/Exports. */
    void exportZip(String kind, boolean includeCode) {
        if (!"UnityProject".equals(kind) && !"PrimaryContent".equals(kind)) {
            return;
        }
        if (!server.isRunning()) {
            Toast.makeText(this, "The engine is not running", Toast.LENGTH_SHORT).show();
            return;
        }
        if (!StoragePermission.granted(this)) {
            StoragePermission.request(this);
            Toast.makeText(this, "Allow storage access, then export again", Toast.LENGTH_LONG).show();
            return;
        }
        final boolean project = "UnityProject".equals(kind);
        withFormat(fmt -> exportZipWith(kind, includeCode, project, fmt));
    }

    private void exportZipWith(final String kind, final boolean includeCode, final boolean project,
            final GameFormat.Result fmt) {
        // Before a Unity-project export of an IL2CPP game, make sure the user knows the scripts
        // will be empty — so they aren't surprised after waiting for a long export.
        if (project && fmt.kind == GameFormat.Kind.IL2CPP) {
            new AlertDialog.Builder(this)
                    .setTitle("IL2CPP game — scripts will be empty")
                    .setMessage("This game was built with IL2CPP, so Unity turned its C# into machine code when "
                            + "the game was built. The exported scripts will be empty outlines (class and field "
                            + "names, no code inside), and the project won't play in Unity as-is. This is true of "
                            + "every IL2CPP game and every tool — the original C# source can't be recovered.\n\n"
                            + "You'll still get every asset: images, audio, models, scenes and prefabs.\n\nExport anyway?")
                    .setPositiveButton("Export", (d, w) -> runZipExport(kind, project, includeCode, fmt))
                    .setNegativeButton("Cancel", null)
                    .show();
            return;
        }
        runZipExport(kind, project, includeCode, fmt);
    }

    private void runZipExport(String kind, boolean project, boolean includeCode, GameFormat.Result fmt) {
        final String name = zipSafe(gameName());
        final File work = new File(getFilesDir(), "zip_work");
        Util.deleteRecursive(work);
        //noinspection ResultOfMethodCallIgnored
        work.mkdirs();
        final File exportDir = new File(work, "export");
        String body = "Path=" + formValue(exportDir.getAbsolutePath()) + "&CreateSubfolder=false";
        runServerAction("Export/" + kind, body, project ? "Exporting Unity project" : "Exporting assets",
                () -> packZip(project, name, work, exportDir, includeCode, fmt));
    }

    private static String zipSafe(String s) {
        String n = Util.sanitizeFileName(s).replace(' ', '_');
        return n.isEmpty() ? "Game" : n;
    }

    private void packZip(boolean project, String name, File work, File exportDir, boolean includeCode,
            GameFormat.Result fmt) {
        final File projectDir = new File(exportDir, "ExportedProject");
        final List<ZipExporter.Part> parts = new ArrayList<>();
        final String rootName;
        if (project && projectDir.isDirectory()) {
            rootName = name;
            parts.add(new ZipExporter.Part(projectDir, rootName));
            File aux = new File(exportDir, "AuxiliaryFiles");
            if (aux.isDirectory()) {
                parts.add(new ZipExporter.Part(aux, rootName + "/AuxiliaryFiles"));
            }
        } else {
            rootName = name + (project ? "_UnityProject" : "_Assets");
            parts.add(new ZipExporter.Part(exportDir, rootName));
        }
        // The game's own code files are streamed straight from the game (no extra copy on disk).
        final List<ZipExporter.Source> sources = new ArrayList<>();
        final boolean codeIncluded = includeCode && fmt != null && fmt.hasOriginalCode();
        if (codeIncluded) {
            String base = rootName + "/_OriginalCode";
            for (GameFormat.Item it : fmt.nativeLibs) {
                sources.add(ZipExporter.itemSource(it, base + "/lib/" + it.name() + (it.abi().isEmpty() ? ""
                        : "." + it.abi())));
            }
            if (fmt.metadata != null) {
                sources.add(ZipExporter.itemSource(fmt.metadata, base + "/global-metadata.dat"));
            }
            for (GameFormat.Item it : fmt.managed) {
                sources.add(ZipExporter.itemSource(it, base + "/Managed/" + it.name()));
            }
            for (File pkg : fmt.packages) {
                sources.add(ZipExporter.fileSource(pkg, base + "/packages/" + pkg.getName()));
            }
        }
        final String checksums = codeIncluded ? rootName + "/_OriginalCode/SHA256SUMS.txt" : null;
        String stamp = new SimpleDateFormat("yyyyMMdd-HHmm", Locale.US).format(new Date());
        final File out = new File(Util.defaultExportFolder(), name + (project ? "_UnityProject_" : "_Assets_") + stamp + ".zip");

        actionRunning = true;
        busyFromNative = true;
        showBusy("Creating ZIP", "Packing everything into one file…");
        busyFromNative = true;
        zipPhase = true;
        setBusyProgress(0);
        new Thread(() -> {
            String error = null;
            int files = 0;
            String ver = "";
            int scripts = 0;
            try {
                long total = ZipExporter.totalSize(parts) + ZipExporter.sourcesSize(sources);
                if (total == 0) {
                    throw new IOException("The engine did not export any files. Open \"Engine log\" to see why.");
                }
                File dir = out.getParentFile();
                if (dir != null && !dir.isDirectory() && !dir.mkdirs()) {
                    throw new IOException("Cannot create " + dir);
                }
                long free = dir != null ? dir.getUsableSpace() : 0;
                if (free < total + 64L * 1024 * 1024) {
                    throw new IOException("Not enough free space for the ZIP: it needs up to " + Util.formatSize(total)
                            + ", only " + Util.formatSize(free) + " is free.");
                }
                if (project) {
                    ver = ZipExporter.unityVersion(projectDir);
                    scripts = ZipExporter.countByExtension(projectDir, "cs");
                }
                List<String[]> extras = new ArrayList<>();
                extras.add(new String[]{rootName + "/README_ASSET_DIGGER.txt",
                        readme(project, rootName, ver, scripts, fmt, codeIncluded)});
                if (codeIncluded) {
                    extras.add(new String[]{rootName + "/_OriginalCode/README.txt", originalCodeReadme(fmt)});
                }
                files = ZipExporter.zip(parts, sources, extras, checksums, rootName + "/_OriginalCode", out,
                        (fd, ft, bd, bt) -> runOnUiThread(() -> {
                            if (bt > 0) {
                                setBusyProgress((int) (bd * 1000 / bt));
                            }
                            busyLive = String.format(Locale.US, "%,d / %,d files  ·  %s / %s", fd, ft, Util.formatSize(bd),
                                    Util.formatSize(bt));
                        }));
                MediaScannerConnection.scanFile(this, new String[]{out.getAbsolutePath()}, null, null);
            } catch (Exception e) {
                error = e.getMessage() != null ? e.getMessage() : e.toString();
            } finally {
                Util.deleteRecursive(work);
            }
            final String fe = error;
            final int ff = files;
            final String fv = ver;
            final int fs = scripts;
            runOnUiThread(() -> {
                actionRunning = false;
                busyFromNative = false;
                zipPhase = false;
                hideBusy();
                if (isFinishing()) {
                    return;
                }
                if (fe != null) {
                    new AlertDialog.Builder(this)
                            .setTitle("ZIP export failed")
                            .setMessage(fe)
                            .setPositiveButton("Engine log", (d, w) -> openLog())
                            .setNegativeButton("Close", null)
                            .show();
                } else {
                    showZipResult(out, ff, fv, fs, project, rootName, fmt, codeIncluded);
                }
            });
        }, "zip-export").start();
    }

    private String readme(boolean project, String rootName, String unityVersion, int scripts,
            GameFormat.Result fmt, boolean codeIncluded) {
        String date = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(new Date());
        GameFormat.Kind kind = fmt != null ? fmt.kind : GameFormat.Kind.UNKNOWN;
        StringBuilder b = new StringBuilder();
        b.append("Asset Digger export\n===================\n\n");
        b.append("Game: ").append(gameName()).append('\n');
        b.append("Exported: ").append(date).append('\n');
        b.append("Scripting backend: ").append(GameFormat.label(kind));
        if (kind == GameFormat.Kind.MONO) {
            b.append("  (real C# source can be decompiled)\n");
        } else if (kind == GameFormat.Kind.IL2CPP) {
            b.append("  (C# compiled to machine code - scripts are empty outlines)\n");
        } else {
            b.append('\n');
        }
        if (project) {
            b.append("Unity version of the game: ").append(unityVersion.isEmpty() ? "unknown" : unityVersion).append('\n');
            b.append("C# script files: ").append(scripts).append("\n\n");
            b.append("How to open it in Unity\n-----------------------\n");
            b.append("1. Unzip this file (on a computer).\n");
            b.append("2. Unity Hub -> Add -> Add project from disk -> choose the \"").append(rootName).append("\" folder.\n");
            b.append("3. Open it with Unity ").append(unityVersion.isEmpty() ? "(the game's version)" : unityVersion)
                    .append(" - the same version avoids upgrade problems.\n\n");
            b.append("About the scripts\n-----------------\n");
            if (kind == GameFormat.Kind.MONO) {
                b.append("- This is a Mono game, so the decompiled C# source is in Assets/Scripts and should build.\n");
            } else if (kind == GameFormat.Kind.IL2CPP) {
                b.append("- This is an IL2CPP game. The script files are empty outlines (class and field names,\n");
                b.append("  no method bodies), because the C# was compiled to machine code when the game was built.\n");
                b.append("  The original source cannot be recovered by any tool - the gameplay code has to be rewritten.\n");
                b.append("  Use \"Method map\" in Asset Digger for the names and addresses of every method.\n");
            } else {
                b.append("- Mono games include decompiled C# source; IL2CPP games include only empty script stubs.\n");
            }
            b.append("- Some shaders cannot be recovered; materials using them may look pink until replaced.\n");
            b.append("- AuxiliaryFiles/ holds extra data from the export; Unity ignores it.\n\n");
        } else {
            b.append("\nThis ZIP holds the game's assets as normal files (images, audio, models, text).\n\n");
        }
        if (codeIncluded) {
            b.append("Original code files\n-------------------\n");
            b.append("_OriginalCode/ holds copies of the game's own code files (the same ones already inside its\n");
            b.append("APK): see _OriginalCode/README.txt and SHA256SUMS.txt. They are not C# source and Unity does\n");
            b.append("not use them.\n\n");
        }
        b.append("Exported with Asset Digger (powered by AssetRipper, GPL-3.0). Only use content from games you\n");
        b.append("own or have permission to use.\n");
        return b.toString();
    }

    /** README placed alongside the game's own code files. */
    private String originalCodeReadme(GameFormat.Result fmt) {
        StringBuilder b = new StringBuilder();
        b.append("Original game code files\n========================\n\n");
        b.append("These are unchanged copies of files that are already inside the game you loaded. They are kept\n");
        b.append("here so everything about the game is in one place, and SHA256SUMS.txt lets you check them.\n\n");
        if (!fmt.nativeLibs.isEmpty()) {
            b.append("  lib/libil2cpp.so.<abi>  - the game's code, compiled to native machine code (per ABI)\n");
        }
        if (fmt.metadata != null) {
            b.append("  global-metadata.dat     - names and layout of the game's types and methods\n");
        }
        if (!fmt.managed.isEmpty()) {
            b.append("  Managed/*.dll           - the game's managed assemblies (Mono games only)\n");
        }
        if (!fmt.packages.isEmpty()) {
            b.append("  packages/               - the game's own APK / split APK / OBB files\n");
        }
        b.append("\nFor an IL2CPP game these native files are NOT C# source: the original source cannot be\n");
        b.append("recovered by any tool. To study the code you disassemble libil2cpp.so in a desktop tool such\n");
        b.append("as IDA or Ghidra, using the method map (dump.cs / script.json) Asset Digger can make. That is a\n");
        b.append("separate, manual job on a computer; Asset Digger does not modify the game.\n\n");
        b.append("Only use files from games you own or have permission to use.\n");
        return b.toString();
    }

    private void showZipResult(File zip, int files, String unityVersion, int scripts, boolean project, String rootName,
            GameFormat.Result fmt, boolean codeIncluded) {
        GameFormat.Kind kind = fmt != null ? fmt.kind : GameFormat.Kind.UNKNOWN;
        Sheet s = new Sheet(this, "ZIP ready", zip.getName());
        LinearLayout info = new LinearLayout(this);
        info.setOrientation(LinearLayout.VERTICAL);
        info.setBackground(Ui.outlined(this, Ui.SURFACE2, Ui.BORDER, 16));
        int p = Util.dp(this, 14);
        info.setPadding(p, p, p, p);
        info.addView(infoLine("Size", Util.formatSize(zip.length()) + "  ·  " + String.format(Locale.US, "%,d", files) + " files"));
        if (project) {
            info.addView(infoLine("Unity version", unityVersion.isEmpty() ? "unknown" : unityVersion));
            if (kind != GameFormat.Kind.UNKNOWN) {
                info.addView(infoLine("Scripting", GameFormat.label(kind)));
            }
            String scriptsVal = String.format(Locale.US, "%,d", scripts)
                    + (kind == GameFormat.Kind.IL2CPP ? "  (empty stubs)" : "");
            info.addView(infoLine("C# scripts", scriptsVal));
        }
        if (codeIncluded) {
            info.addView(infoLine("Includes", "_OriginalCode (the game's own code files)"));
        }
        info.addView(infoLine("Saved in", Util.displayPath(zip.getParent())));
        s.view(info);
        if (project && kind == GameFormat.Kind.IL2CPP) {
            s.note("Heads up: this is an IL2CPP game, so the script files are empty outlines — the real C# "
                    + "source isn't in there (no tool can recover it). All the assets are fine.");
        }
        s.view(Ui.space(this, 6));
        s.action(R.drawable.ic_download, "Save to Downloads", "Copies it to Download/AssetDigger", () -> saveToDownloads(zip));
        s.action(R.drawable.ic_share, "Share ZIP", "Send it to Drive, Telegram or a computer", () -> shareFile(zip));
        s.action(R.drawable.ic_folder_open, "Open file manager", null, this::openFileManager);
        s.action(R.drawable.ic_copy, "Copy path", null, () -> copyText(zip.getAbsolutePath()));
        if (kind == GameFormat.Kind.IL2CPP && fmt.canMapMethods()) {
            s.action(R.drawable.ic_search, Ui.TEAL, "Make a method map", "Names + addresses for IDA / Ghidra", true,
                    () -> showMethodMapSheet(fmt));
        }
        if (project) {
            s.note("Open in Unity: unzip it on a computer, then Unity Hub → Add → Add project from disk → choose the \""
                    + rootName + "\" folder. Details are in README_ASSET_DIGGER.txt inside the ZIP.");
        }
        s.show();
    }

    // ------------------------------------------------------------------ play & 3D preview

    /** The "Play" tab: play the real game, or walk through its levels in 3D. */
    void showPlaySheet() {
        if (!server.isRunning()) {
            Toast.makeText(this, "The engine is not running yet", Toast.LENGTH_SHORT).show();
            return;
        }
        checkLoaded(loaded -> {
            if (isFinishing()) {
                return;
            }
            if (!loaded) {
                new Sheet(this, "Play & preview", "Open a game first")
                        .note("Open a game (installed or from a file). Then you can play the original game and walk "
                                + "through its levels in 3D right here.")
                        .action(R.drawable.ic_folder_open, Ui.ACCENT, "Open a game", null, true, this::showOpenSheet)
                        .show();
                return;
            }
            withFormat(this::showPlaySheetWith);
        });
    }

    private void showPlaySheetWith(final GameFormat.Result fmt) {
        {
            final String path = gamePath();
            final String pkg = GameLauncher.packageName(this, fmt, path);
            final boolean installed = GameLauncher.isInstalled(this, pkg);
            final boolean installable = !GameLauncher.installableApks(path).isEmpty();
            Sheet s = new Sheet(this, "Play & preview", gameName());
            s.section("The real game");
            if (installed) {
                s.action(R.drawable.ic_gamepad, Ui.ACCENT, "Play the original game",
                        "Opens " + GameLauncher.appLabel(this, pkg), true, () -> {
                            if (!GameLauncher.launch(this, pkg)) {
                                Toast.makeText(this, "This game can't be opened directly", Toast.LENGTH_LONG).show();
                            }
                        });
            } else if (installable) {
                s.action(R.drawable.ic_download, Ui.ACCENT, "Install and play",
                        "Installs the game from this file (Android asks you to confirm)", true, () -> installGame(path));
            } else {
                s.note("This game isn't installed on the phone and the opened item has no APK, so it can't be played "
                        + "from here.");
            }
            s.section("3D preview");
            s.action(R.drawable.ic_cube, Ui.TEAL, "Walk through the levels",
                    "Every scene in 3D — orbit, fly, or walk with touch controls", true, () -> openPreview(true));
            s.action(R.drawable.ic_image, Ui.TEAL, "Browse the 3D models", "Characters, props and meshes", true,
                    () -> openPreview(false));
            s.note("The exported Unity project itself can't run on a phone (the Unity editor is desktop-only). "
                    + "The 3D preview shows the levels and models from the game files; game scripts, enemies and "
                    + "effects don't run in it. For real gameplay use \"Play the original game\".");
            s.show();
        }
    }

    private void installGame(String path) {
        final List<GameFormat.Item> apks = GameLauncher.installableApks(path);
        if (apks.isEmpty()) {
            Toast.makeText(this, "No APK to install was found in this file", Toast.LENGTH_LONG).show();
            return;
        }
        if (!GameLauncher.canInstall(this)) {
            new AlertDialog.Builder(this)
                    .setTitle("Allow installing apps")
                    .setMessage("To install the game, allow Asset Digger to install apps on the next screen, then "
                            + "come back and tap \"Install and play\" again.")
                    .setPositiveButton("Open settings", (d, w) -> GameLauncher.openInstallPermission(this))
                    .setNegativeButton("Cancel", null)
                    .show();
            return;
        }
        if (actionRunning) {
            Toast.makeText(this, "Still busy with the previous task", Toast.LENGTH_LONG).show();
            return;
        }
        final List<GameFormat.Item> obbs = GameLauncher.bundledObbs(path);
        long total = 0;
        for (GameFormat.Item it : apks) {
            total += Math.max(0, it.size);
        }
        final long ftotal = total;
        actionRunning = true;
        busyFromNative = true;
        zipPhase = true;
        showBusy("Installing the game", "Handing the APK" + (apks.size() > 1 ? "s" : "") + " to Android's installer…");
        busyFromNative = true;
        zipPhase = true;
        setBusyProgress(0);
        new Thread(() -> {
            String error = null;
            int placed = 0;
            try {
                if (!obbs.isEmpty()) {
                    runOnUiThread(() -> busyLive = "Placing the game's OBB data…");
                    placed = GameLauncher.placeObbs(obbs);
                }
                GameLauncher.install(this, apks, bytes -> runOnUiThread(() -> {
                    if (ftotal > 0) {
                        setBusyProgress((int) Math.min(1000, bytes * 1000 / ftotal));
                    }
                    busyLive = Util.formatSize(bytes) + (ftotal > 0 ? " / " + Util.formatSize(ftotal) : "");
                }));
            } catch (Exception e) {
                error = e.getMessage() != null ? e.getMessage() : e.toString();
            }
            final String fe = error;
            final int fplaced = placed;
            runOnUiThread(() -> {
                actionRunning = false;
                busyFromNative = false;
                zipPhase = false;
                hideBusy();
                if (isFinishing()) {
                    return;
                }
                if (fe != null) {
                    new AlertDialog.Builder(this).setTitle("Install failed").setMessage(fe)
                            .setPositiveButton("Close", null).show();
                } else if (!obbs.isEmpty() && fplaced < obbs.size()) {
                    new AlertDialog.Builder(this).setTitle("One more step")
                            .setMessage("Android is installing the game. Its OBB data could not be copied automatically "
                                    + "on this phone: copy the Android/obb folder from the XAPK into Internal storage "
                                    + "with a file manager before playing.")
                            .setPositiveButton("OK", null).show();
                }
            });
        }, "install-game").start();
    }

    private File previewDir() {
        return new File(getFilesDir(), "preview");
    }

    private static String previewKey(String path) {
        File f = new File(path);
        return path + "|" + f.length() + "|" + f.lastModified();
    }

    /** Opens the level / model list, preparing the 3D export once per game. */
    private void openPreview(final boolean levels) {
        final String path = gamePath();
        if (path == null) {
            Toast.makeText(this, "Open a game first", Toast.LENGTH_SHORT).show();
            return;
        }
        final String key = previewKey(path);
        File root = previewDir();
        File out = new File(root, "export");
        File keyFile = new File(root, "key.txt");
        if (keyFile.isFile() && key.equals(Util.readText(keyFile).trim()) && out.isDirectory()) {
            showPreviewList(out, levels);
            return;
        }
        new AlertDialog.Builder(this)
                .setTitle("Prepare the 3D preview?")
                .setMessage("Asset Digger exports this game's 3D content once into its own storage. Big games can take "
                        + "a few minutes. After that the preview opens instantly.")
                .setPositiveButton("Prepare", (d, w) -> runPreviewExport(key, levels))
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void runPreviewExport(final String key, final boolean levels) {
        final File root = previewDir();
        Util.deleteRecursive(root);
        //noinspection ResultOfMethodCallIgnored
        root.mkdirs();
        final File out = new File(root, "export");
        runServerAction("Export/PrimaryContent",
                "Path=" + formValue(out.getAbsolutePath()) + "&CreateSubfolder=false", "Preparing the 3D preview", () -> {
                    // keep only the 3D files (each GLB carries its own textures); the rest is not needed here
                    new Thread(() -> {
                        pruneToGlb(out);
                        try {
                            Util.writeText(new File(root, "key.txt"), key);
                        } catch (IOException ignored) {
                        }
                        runOnUiThread(() -> {
                            if (!isFinishing()) {
                                showPreviewList(out, levels);
                            }
                        });
                    }, "preview-prune").start();
                });
    }

    private static void pruneToGlb(File dir) {
        File[] kids = dir.listFiles();
        if (kids == null) {
            return;
        }
        for (File k : kids) {
            if (k.isDirectory()) {
                pruneToGlb(k);
                String[] left = k.list();
                if (left != null && left.length == 0) {
                    //noinspection ResultOfMethodCallIgnored
                    k.delete();
                }
            } else if (!k.getName().toLowerCase(Locale.US).endsWith(".glb")) {
                //noinspection ResultOfMethodCallIgnored
                k.delete();
            }
        }
    }

    private static void collectGlb(File dir, List<File> out, int depth) {
        File[] kids = dir.listFiles();
        if (kids == null || depth > 12) {
            return;
        }
        for (File k : kids) {
            if (out.size() >= 5000) {
                return;
            }
            if (k.isDirectory()) {
                collectGlb(k, out, depth + 1);
            } else if (k.getName().toLowerCase(Locale.US).endsWith(".glb")) {
                out.add(k);
            }
        }
    }

    /** Scenes come out under Assets/SceneHierarchyObject/; everything else is a single model. */
    private void showPreviewList(File out, boolean levels) {
        List<File> all = new ArrayList<>();
        collectGlb(out, all, 0);
        final List<File> scenes = new ArrayList<>();
        final List<File> models = new ArrayList<>();
        for (File f : all) {
            (f.getAbsolutePath().contains("/SceneHierarchyObject/") ? scenes : models).add(f);
        }
        java.util.Collections.sort(scenes, (a, b) -> a.getName().compareToIgnoreCase(b.getName()));
        java.util.Collections.sort(models, (a, b) -> Long.compare(b.length(), a.length()));
        if (all.isEmpty()) {
            new AlertDialog.Builder(this).setTitle("No 3D content")
                    .setMessage("This game's export has no levels or models to show.")
                    .setPositiveButton("OK", null).show();
            return;
        }
        if (!levels) {
            showModelList(models.isEmpty() ? scenes : models);
            return;
        }
        Sheet s = new Sheet(this, "Levels", gameName());
        if (scenes.isEmpty()) {
            s.note("No levels (scenes) were found in this game's files. You can still browse its 3D models.");
        } else {
            s.section(scenes.size() + (scenes.size() == 1 ? " level" : " levels"));
            for (File f : scenes) {
                s.action(R.drawable.ic_cube, Ui.TEAL, glbName(f), Util.formatSize(f.length()), true,
                        () -> openViewer(f, "level"));
            }
        }
        if (!models.isEmpty()) {
            s.section("Models");
            s.action(R.drawable.ic_image, Ui.TEXT2, "Browse " + models.size() + " models", null, true,
                    () -> showModelList(models));
        }
        s.show();
    }

    private void showModelList(List<File> models) {
        Sheet s = new Sheet(this, "3D models", models.size() + " in " + gameName());
        int n = 0;
        for (File f : models) {
            if (++n > 200) {
                s.note("Showing the 200 largest models.");
                break;
            }
            s.action(R.drawable.ic_cube, Ui.TEAL, glbName(f), Util.formatSize(f.length()), true,
                    () -> openViewer(f, "model"));
        }
        s.show();
    }

    private static String glbName(File f) {
        String n = f.getName();
        return n.toLowerCase(Locale.US).endsWith(".glb") ? n.substring(0, n.length() - 4) : n;
    }

    private void openViewer(final File glb, final String kind) {
        if (glb.length() > 200L * 1024 * 1024) {
            new AlertDialog.Builder(this).setTitle("Very big level")
                    .setMessage(glbName(glb) + " is " + Util.formatSize(glb.length()) + ". It may load slowly or not "
                            + "fit in this phone's graphics memory.")
                    .setPositiveButton("Open anyway", (d, w) -> showViewer(glb, kind))
                    .setNegativeButton("Cancel", null).show();
            return;
        }
        showViewer(glb, kind);
    }

    private void showViewer(File glb, String kind) {
        String id = Integer.toString(viewerSeq.incrementAndGet());
        viewerFiles.put(id, glb);
        String src = "/__ad/glb/" + id + "/model.glb";
        loadEngine(server.baseUrl() + "__ad/viewer.html?src=" + Uri.encode(src) + "&name=" + Uri.encode(glbName(glb))
                + "&kind=" + kind);
    }

    /** Called by the viewer's close button (through the JS bridge). */
    void closeViewer() {
        runOnUiThread(() -> {
            if (web != null && web.canGoBack()) {
                web.goBack();
            } else {
                openPage("");
            }
        });
    }

    /** Serves the 3D viewer page and the GLB files it opens (never reaches the engine). */
    private WebResourceResponse serveViewer(String path) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        try {
            if ("/__ad/viewer.html".equals(path) || "/__ad/viewer.js".equals(path)) {
                boolean html = path.endsWith(".html");
                byte[] data = asset("viewer/" + (html ? "viewer.html" : "viewer.js")).getBytes(StandardCharsets.UTF_8);
                return new WebResourceResponse(html ? "text/html" : "application/javascript", "utf-8", 200, "OK",
                        headers, new ByteArrayInputStream(data));
            }
            if (path.startsWith("/__ad/glb/")) {
                String[] parts = path.split("/");
                File f = parts.length > 3 ? viewerFiles.get(parts[3]) : null;
                if (f != null && f.isFile()) {
                    headers.put("Content-Length", String.valueOf(f.length()));
                    return new WebResourceResponse("model/gltf-binary", null, 200, "OK", headers,
                            new FileInputStream(f));
                }
            }
        } catch (IOException ignored) {
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers,
                new ByteArrayInputStream(new byte[0]));
    }

    /** Copies a finished ZIP into Download/AssetDigger, where every file manager shows it. */
    private void saveToDownloads(final File zip) {
        if (!StoragePermission.granted(this)) {
            StoragePermission.request(this);
            return;
        }
        Toast.makeText(this, "Saving to Downloads…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            String msg;
            try {
                File dir = Util.downloadFolder();
                if (!dir.isDirectory() && !dir.mkdirs()) {
                    throw new IOException("Cannot create " + dir);
                }
                if (dir.getUsableSpace() < zip.length() + 16L * 1024 * 1024) {
                    throw new IOException("Not enough free space");
                }
                File dst = Util.uniqueFile(dir, zip.getName());
                try (InputStream in = new FileInputStream(zip); OutputStream os = new FileOutputStream(dst)) {
                    Util.copy(in, os, null);
                }
                MediaScannerConnection.scanFile(this, new String[]{dst.getAbsolutePath()}, null, null);
                msg = "Saved to Download/AssetDigger/" + dst.getName();
            } catch (IOException e) {
                msg = "Could not save: " + e.getMessage();
            }
            final String fm = msg;
            runOnUiThread(() -> Toast.makeText(this, fm, Toast.LENGTH_LONG).show());
        }, "save-downloads").start();
    }

    // ------------------------------------------------------------------ method map (IL2CPP)

    /** From the More menu: map for the loaded game, or the last map made, or an explanation. */
    private void openMethodMap() {
        if (!server.isRunning()) {
            Toast.makeText(this, "The engine is not running yet", Toast.LENGTH_SHORT).show();
            return;
        }
        checkLoaded(loaded -> {
            if (isFinishing()) {
                return;
            }
            if (loaded) {
                withFormat(this::showMethodMapSheet);
                return;
            }
            MethodMapper.MapInfo last = MethodMapper.last(this);
            if (last != null) {
                showMapResult(last);
            } else {
                new AlertDialog.Builder(this)
                        .setTitle("Method map")
                        .setMessage("Open an IL2CPP game first (Open → Installed games or Browse files). Then the "
                                + "method map lists every method with its address, for use in a desktop disassembler "
                                + "like IDA or Ghidra.")
                        .setPositiveButton("Open a game", (d, w) -> showOpenSheet())
                        .setNegativeButton("What is IL2CPP?", (d, w) -> showIl2cppHelp())
                        .show();
            }
        });
    }

    /** Explains and offers the IL2CPP method map (names + addresses, for a desktop disassembler). */
    private void showMethodMapSheet(GameFormat.Result fmt) {
        Sheet s = new Sheet(this, "Method map", "IL2CPP game: " + gameName());
        if (!fmt.canMapMethods()) {
            s.note(fmt.mapProblem());
            s.section("");
            s.action(R.drawable.ic_info, Ui.TEXT2, "What is this?", "Why IL2CPP code can't be turned back into C#",
                    true, this::showIl2cppHelp);
            s.show();
            return;
        }
        s.note("A method map lists every class, field and method in the game with its address (RVA) and file "
                + "offset in libil2cpp.so — the same output as Il2CppDumper on a PC. It does NOT recover the C# "
                + "code; you use it to find a function in a disassembler like IDA or Ghidra on a computer.");
        MethodMapper.MapInfo cached = MethodMapper.cached(this, fmt);
        if (cached != null) {
            s.section("Ready — made " + MethodMapper.describeCreated(cached.created));
            s.action(R.drawable.ic_search, Ui.TEAL, "Find a method", String.format(Locale.US, "%,d methods mapped",
                    cached.methods), true, () -> showMethodFinder(cached));
            s.action(R.drawable.ic_zip, Ui.ACCENT, "Export map as ZIP", "dump.cs, script.json, il2cpp.h, DummyDll",
                    true, () -> exportMapZip(cached));
            s.action(R.drawable.ic_refresh, Ui.TEXT2, "Re-create the map", null, true, () -> runMethodMap(fmt));
        } else {
            s.section("");
            s.action(R.drawable.ic_search, Ui.TEAL, "Create the method map", "Runs on your phone — a minute or two",
                    true, () -> runMethodMap(fmt));
        }
        s.show();
    }

    private void showIl2cppHelp() {
        new AlertDialog.Builder(this)
                .setTitle("Mono vs IL2CPP")
                .setMessage("Unity games are built one of two ways.\n\n"
                        + "• Mono keeps the C# as Assembly-CSharp.dll, so the real source can be decompiled.\n\n"
                        + "• IL2CPP translates the C# to C++ and compiles it to native machine code "
                        + "(libil2cpp.so) when the game is built. The method bodies become machine code; the "
                        + "original C# is gone and no tool can bring it back.\n\n"
                        + "For an IL2CPP game, the most you can recover is the structure — every type, field and "
                        + "method name, and where each method lives in libil2cpp.so. That is the \"method map\". "
                        + "You then read the machine code in a desktop disassembler (IDA, Ghidra).")
                .setPositiveButton("Got it", null)
                .show();
    }

    private void runMethodMap(GameFormat.Result fmt) {
        final AtomicBoolean cancel = new AtomicBoolean(false);
        final String game = gameName();
        actionRunning = true;
        busyFromNative = true;
        zipPhase = true; // show the live tool output, not the (n/m) engine progress
        showBusy("Making the method map", "Reading the game's code with Il2CppDumper…");
        busyFromNative = true;
        zipPhase = true;
        new Thread(() -> {
            String error = null;
            MethodMapper.MapInfo info = null;
            try {
                info = MethodMapper.make(this, fmt, game, line -> runOnUiThread(() -> busyLive = line), cancel);
            } catch (Exception e) {
                error = e.getMessage() != null ? e.getMessage() : e.toString();
            }
            final String fe = error;
            final MethodMapper.MapInfo fi = info;
            runOnUiThread(() -> {
                actionRunning = false;
                busyFromNative = false;
                zipPhase = false;
                hideBusy();
                if (isFinishing()) {
                    return;
                }
                if (fe != null) {
                    new AlertDialog.Builder(this)
                            .setTitle("Could not make the method map")
                            .setMessage(fe)
                            .setPositiveButton("Close", null)
                            .show();
                } else {
                    showMapResult(fi);
                }
            });
        }, "method-map").start();
    }

    private void showMapResult(MethodMapper.MapInfo map) {
        Sheet s = new Sheet(this, "Method map ready", map.game);
        LinearLayout info = new LinearLayout(this);
        info.setOrientation(LinearLayout.VERTICAL);
        info.setBackground(Ui.outlined(this, Ui.SURFACE2, Ui.BORDER, 16));
        int p = Util.dp(this, 14);
        info.setPadding(p, p, p, p);
        info.addView(infoLine("Methods", String.format(Locale.US, "%,d", map.methods)));
        if (!map.abi.isEmpty()) {
            info.addView(infoLine("Library", "libil2cpp.so (" + map.abi + ")"));
        }
        if (!map.unityVersion.isEmpty()) {
            info.addView(infoLine("Unity", map.unityVersion));
        }
        if (map.metadataVersion > 0) {
            info.addView(infoLine("Metadata", "v" + map.metadataVersion));
        }
        s.view(info);
        s.view(Ui.space(this, 6));
        s.action(R.drawable.ic_search, Ui.TEAL, "Find a method", "Search by class or method name", true,
                () -> showMethodFinder(map));
        s.action(R.drawable.ic_zip, Ui.ACCENT, "Export map as ZIP", "dump.cs, script.json, il2cpp.h, DummyDll",
                true, () -> exportMapZip(map));
        if (!map.arm64()) {
            s.note("This map is for the " + map.abi + " build. Most phones run arm64-v8a; addresses differ per ABI.");
        }
        s.note("Next step is on a computer: open libil2cpp.so in IDA or Ghidra and jump to a method's offset. "
                + "Export the ZIP to get script.json (for the IDA/Ghidra scripts) and DummyDll.");
        s.show();
    }

    /** A simple search box over the method index; tap a result to copy its address/offset. */
    private void showMethodFinder(MethodMapper.MapInfo map) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = Util.dp(this, 16);
        box.setPadding(pad, pad / 2, pad, 0);

        final EditText input = new EditText(this);
        input.setHint("Class or method name, e.g. PlayerController jump");
        input.setSingleLine(true);
        input.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        input.setTextColor(Ui.TEXT);
        input.setHintTextColor(Ui.TEXT3);
        box.addView(input);

        final TextView status = Ui.text(this, "Type at least 2 letters.", 12.5f, Ui.TEXT2, Ui.REGULAR);
        status.setPadding(Util.dp(this, 2), Util.dp(this, 8), 0, Util.dp(this, 6));
        box.addView(status);

        final LinearLayout results = new LinearLayout(this);
        results.setOrientation(LinearLayout.VERTICAL);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(results);
        box.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Util.dp(this, 360)));

        final AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("Find a method")
                .setView(box)
                .setNegativeButton("Close", null)
                .create();

        final Runnable search = () -> {
            String q = input.getText().toString().trim();
            results.removeAllViews();
            if (q.length() < 2) {
                status.setText("Type at least 2 letters.");
                return;
            }
            List<MethodMapper.Hit> hits = MethodMapper.search(map.index, q, 200);
            if (hits.isEmpty()) {
                status.setText("No match for \"" + q + "\".");
                return;
            }
            status.setText(hits.size() >= 200 ? "First 200 matches:" : hits.size() + " match"
                    + (hits.size() == 1 ? "" : "es") + ":");
            for (MethodMapper.Hit h : hits) {
                results.addView(methodHitRow(map, h));
            }
        };
        input.addTextChangedListener(new android.text.TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int st, int c, int a) {
            }

            @Override
            public void onTextChanged(CharSequence s, int st, int b, int c) {
                Util.MAIN.removeCallbacks(finderSearch);
                finderSearch = search;
                Util.MAIN.postDelayed(search, 180);
            }

            @Override
            public void afterTextChanged(android.text.Editable s) {
            }
        });
        dialog.show();
    }

    private Runnable finderSearch;

    private View methodHitRow(MethodMapper.MapInfo map, MethodMapper.Hit h) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.VERTICAL);
        int p = Util.dp(this, 10);
        row.setPadding(p, p, p, p);
        row.setBackground(Ui.outlined(this, Ui.SURFACE2, Ui.BORDER, 12));
        TextView type = Ui.text(this, h.type, 12.5f, Ui.TEAL, Ui.MEDIUM);
        row.addView(type);
        TextView member = Ui.text(this, h.member, 13.5f, Ui.TEXT, Ui.REGULAR);
        row.addView(member);
        String addr = h.hasAddress() ? "RVA " + h.rva + "   ·   Offset " + h.offset : "no address (abstract / not compiled)";
        TextView meta = Ui.text(this, addr, 12f, h.hasAddress() ? Ui.ACCENT : Ui.TEXT3, Ui.MONO);
        meta.setPadding(0, Util.dp(this, 4), 0, 0);
        row.addView(meta);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = Util.dp(this, 8);
        row.setLayoutParams(lp);
        if (h.hasAddress()) {
            row.setBackground(Ui.ripple(Ui.outlined(this, Ui.SURFACE2, Ui.BORDER, 12), this, 12));
            row.setOnClickListener(v -> {
                copyText(h.offset);
                Toast.makeText(this, "Copied file offset " + h.offset + " — paste it in your disassembler",
                        Toast.LENGTH_LONG).show();
            });
        }
        return row;
    }

    /** Zips the method map (dump.cs, script.json, il2cpp.h, DummyDll, scripts) into Exports. */
    private void exportMapZip(MethodMapper.MapInfo map) {
        if (!StoragePermission.granted(this)) {
            StoragePermission.request(this);
            Toast.makeText(this, "Allow storage access, then export again", Toast.LENGTH_LONG).show();
            return;
        }
        final String name = zipSafe(map.game);
        String stamp = new SimpleDateFormat("yyyyMMdd-HHmm", Locale.US).format(new Date());
        final File out = new File(Util.defaultExportFolder(), name + "_MethodMap_" + stamp + ".zip");
        final File toolScripts = new File(MethodMapper.toolDir(this), "scripts");
        actionRunning = true;
        busyFromNative = true;
        zipPhase = true;
        showBusy("Creating ZIP", "Packing the method map…");
        busyFromNative = true;
        zipPhase = true;
        setBusyProgress(0);
        new Thread(() -> {
            String error = null;
            int files = 0;
            try {
                List<ZipExporter.Part> parts = new ArrayList<>();
                String root = name + "_MethodMap";
                parts.add(new ZipExporter.Part(map.dir, root));
                if (toolScripts.isDirectory()) {
                    parts.add(new ZipExporter.Part(toolScripts, root + "/ida-ghidra-scripts"));
                }
                File dir = out.getParentFile();
                if (dir != null && !dir.isDirectory() && !dir.mkdirs()) {
                    throw new IOException("Cannot create " + dir);
                }
                List<String[]> extras = new ArrayList<>();
                extras.add(new String[]{root + "/README_METHOD_MAP.txt", methodMapReadme(map, root)});
                files = ZipExporter.zip(parts, null, extras, null, null, out, (fd, ft, bd, bt) -> runOnUiThread(() -> {
                    if (bt > 0) {
                        setBusyProgress((int) (bd * 1000 / bt));
                    }
                    busyLive = String.format(Locale.US, "%,d / %,d files", fd, ft);
                }));
                MediaScannerConnection.scanFile(this, new String[]{out.getAbsolutePath()}, null, null);
            } catch (Exception e) {
                error = e.getMessage() != null ? e.getMessage() : e.toString();
            }
            final String fe = error;
            final int ff = files;
            runOnUiThread(() -> {
                actionRunning = false;
                busyFromNative = false;
                zipPhase = false;
                hideBusy();
                if (isFinishing()) {
                    return;
                }
                if (fe != null) {
                    new AlertDialog.Builder(this).setTitle("ZIP export failed").setMessage(fe)
                            .setPositiveButton("Close", null).show();
                } else {
                    Sheet s = new Sheet(this, "Method map ZIP ready", out.getName());
                    LinearLayout info = new LinearLayout(this);
                    info.setOrientation(LinearLayout.VERTICAL);
                    info.setBackground(Ui.outlined(this, Ui.SURFACE2, Ui.BORDER, 16));
                    int p = Util.dp(this, 14);
                    info.setPadding(p, p, p, p);
                    info.addView(infoLine("Size", Util.formatSize(out.length()) + "  ·  "
                            + String.format(Locale.US, "%,d", ff) + " files"));
                    info.addView(infoLine("Saved in", Util.displayPath(out.getParent())));
                    s.view(info);
                    s.view(Ui.space(this, 6));
                    s.action(R.drawable.ic_download, "Save to Downloads", "Copies it to Download/AssetDigger",
                            () -> saveToDownloads(out));
                    s.action(R.drawable.ic_share, "Share ZIP", "Send it to a computer", () -> shareFile(out));
                    s.action(R.drawable.ic_folder_open, "Open file manager", null, this::openFileManager);
                    s.action(R.drawable.ic_copy, "Copy path", null, () -> copyText(out.getAbsolutePath()));
                    s.note("On a computer: open libil2cpp.so in IDA or Ghidra, then run the matching script from "
                            + "ida-ghidra-scripts/ and pick script.json to name every function.");
                    s.show();
                }
            });
        }, "map-zip").start();
    }

    private String methodMapReadme(MethodMapper.MapInfo map, String root) {
        StringBuilder b = new StringBuilder();
        b.append("Asset Digger — IL2CPP method map\n================================\n\n");
        b.append("Game: ").append(map.game).append('\n');
        b.append("Made: ").append(MethodMapper.describeCreated(map.created)).append('\n');
        if (!map.abi.isEmpty()) {
            b.append("Library: libil2cpp.so (").append(map.abi).append(")\n");
        }
        if (!map.unityVersion.isEmpty()) {
            b.append("Unity: ").append(map.unityVersion).append('\n');
        }
        b.append("Methods mapped: ").append(String.format(Locale.US, "%,d", map.methods)).append("\n\n");
        b.append("What's here (made by Il2CppDumper, MIT licence)\n");
        b.append("-----------------------------------------------\n");
        b.append("  dump.cs            every type, field and method with its RVA, file offset and VA\n");
        b.append("  script.json        method addresses + names, for the IDA / Ghidra scripts\n");
        b.append("  il2cpp.h           C structs for the game's types\n");
        b.append("  stringliteral.json the game's string literals and their addresses\n");
        b.append("  DummyDll/          the game's assemblies with full signatures (no method bodies)\n");
        b.append("  ida-ghidra-scripts/ the Il2CppDumper scripts for IDA, Ghidra and others\n\n");
        b.append("How to use it (on a computer)\n-----------------------------\n");
        b.append("1. Get the game's own libil2cpp.so (export it from Asset Digger with \"include the game's own\n");
        b.append("   code files\", or take it from the game's APK under lib/<abi>/).\n");
        b.append("2. Open libil2cpp.so in IDA or Ghidra.\n");
        b.append("3. Run the matching script (e.g. ida_with_struct_py3.py) and select script.json and il2cpp.h.\n");
        b.append("   Every function gets its real name, so you can read the machine code of the method you want.\n\n");
        b.append("This is for studying a game you own. Asset Digger does not modify the game, and the map alone\n");
        b.append("does not recover the original C# source — IL2CPP compiles it away when the game is built.\n");
        return b.toString();
    }

    private LinearLayout infoLine(String label, String value) {
        LinearLayout row = new LinearLayout(this);
        row.setPadding(0, Util.dp(this, 3), 0, Util.dp(this, 3));
        TextView l = Ui.text(this, label, 13, Ui.TEXT2, Ui.REGULAR);
        row.addView(l, new LinearLayout.LayoutParams(Util.dp(this, 110), ViewGroup.LayoutParams.WRAP_CONTENT));
        TextView v = Ui.text(this, value, 13, Ui.TEXT, Ui.MEDIUM);
        row.addView(v, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        return row;
    }

    private void shareFile(File f) {
        try {
            startActivity(FileShareProvider.shareIntent(this, f, f.getName().endsWith(".zip") ? "application/zip" : "*/*"));
        } catch (Exception e) {
            Toast.makeText(this, "No app can share this file", Toast.LENGTH_SHORT).show();
        }
    }

    private void copyText(String text) {
        ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
        cm.setPrimaryClip(ClipData.newPlainText("path", text));
        Toast.makeText(this, "Copied", Toast.LENGTH_SHORT).show();
    }

    /**
     * Sends a long-running command to the engine from the app (not from the WebView), so it
     * cannot time out or be cancelled by page navigation, and shows progress meanwhile.
     */
    private void runServerAction(String endpoint, String body, String title, Runnable onSuccess) {
        if (actionRunning) {
            Toast.makeText(this, "Still busy with the previous task", Toast.LENGTH_LONG).show();
            showBusyAgain();
            return;
        }
        actionRunning = true;
        showBusy(title, "Big games can take several minutes. Keep this app open.");
        busyFromNative = true;
        final String url = server.baseUrl() + endpoint;
        final byte[] data = body.getBytes(StandardCharsets.UTF_8);
        server.log("[app] POST /" + endpoint);
        new Thread(() -> {
            String error = null;
            HttpURLConnection c = null;
            try {
                c = server.openConnection(url);
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setConnectTimeout(10_000);
                c.setReadTimeout(0); // loads and exports may take a long time
                c.setInstanceFollowRedirects(false);
                c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                c.setFixedLengthStreamingMode(data.length);
                try (OutputStream os = c.getOutputStream()) {
                    os.write(data);
                }
                int code = c.getResponseCode();
                if (code >= 400) {
                    error = "The engine answered HTTP " + code + ". Open \"Engine log\" for details.";
                }
            } catch (IOException e) {
                error = "Lost connection to the engine (" + e.getMessage() + ").";
            } finally {
                if (c != null) {
                    c.disconnect();
                }
            }
            final String fe = error;
            runOnUiThread(() -> {
                actionRunning = false;
                busyFromNative = false;
                hideBusy();
                if (isFinishing()) {
                    return;
                }
                if (fe != null) {
                    new AlertDialog.Builder(this)
                            .setTitle("Something went wrong")
                            .setMessage(fe)
                            .setPositiveButton("Engine log", (d, w) -> openLog())
                            .setNegativeButton("Close", null)
                            .show();
                } else {
                    onSuccess.run();
                }
            });
        }, "server-action").start();
    }

    private void showExportResult(String chosen, boolean subfolder, long startedAt) {
        new Thread(() -> {
            File target = new File(chosen);
            if (subfolder) {
                File[] subs = target.listFiles((d, n) -> n.startsWith("AssetRipper_export_"));
                File newest = null;
                if (subs != null) {
                    for (File s : subs) {
                        if (s.isDirectory() && (newest == null || s.lastModified() > newest.lastModified())) {
                            newest = s;
                        }
                    }
                }
                if (newest != null && newest.lastModified() >= startedAt - 120_000) {
                    target = newest;
                }
            }
            final File ft = target;
            final long count = countFiles(target, 1_000_000);
            runOnUiThread(() -> {
                if (isFinishing()) {
                    return;
                }
                if (count <= 0) {
                    new AlertDialog.Builder(this)
                            .setTitle("Nothing was exported")
                            .setMessage("The engine did not write any files to\n" + Util.displayPath(ft.getAbsolutePath())
                                    + "\n\nThe engine log usually says why.")
                            .setPositiveButton("Engine log", (d, w) -> openLog())
                            .setNegativeButton("Close", null)
                            .show();
                    return;
                }
                new Sheet(this, "Export finished", String.format(Locale.US, "%,d files saved to %s", count,
                        Util.displayPath(ft.getAbsolutePath())))
                        .action(R.drawable.ic_folder_open, "Open file manager", null, this::openFileManager)
                        .action(R.drawable.ic_copy, "Copy path", null, () -> copyText(ft.getAbsolutePath()))
                        .show();
            });
        }, "export-result").start();
    }

    private static long countFiles(File f, long limit) {
        if (f == null || !f.exists()) {
            return 0;
        }
        if (!f.isDirectory()) {
            return 1;
        }
        long n = 0;
        File[] kids = f.listFiles();
        if (kids != null) {
            for (File k : kids) {
                n += countFiles(k, limit - n);
                if (n >= limit) {
                    break;
                }
            }
        }
        return n;
    }

    // ------------------------------------------------------------------ "Open with"

    private void handleIntent(Intent intent) {
        if (intent == null) {
            return;
        }
        Uri uri = null;
        String action = intent.getAction();
        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        }
        if (uri == null) {
            return;
        }
        intent.setAction(Intent.ACTION_MAIN); // handle once
        final Uri fu = uri;
        String direct = resolveUriToPath(fu);
        if (direct != null && new File(direct).canRead()) {
            loadPath(direct, null);
            return;
        }
        importByCopy(fu);
    }

    private String resolveUriToPath(Uri uri) {
        try {
            if ("file".equals(uri.getScheme())) {
                return uri.getPath();
            }
            if (!"content".equals(uri.getScheme())) {
                return null;
            }
            if (DocumentsContract.isDocumentUri(this, uri)) {
                String id = DocumentsContract.getDocumentId(uri);
                String authority = uri.getAuthority();
                if ("com.android.externalstorage.documents".equals(authority)) {
                    int colon = id.indexOf(':');
                    if (colon > 0) {
                        String vol = id.substring(0, colon);
                        String rel = id.substring(colon + 1);
                        File base = "primary".equalsIgnoreCase(vol) ? Util.primaryStorage() : new File("/storage/" + vol);
                        return new File(base, rel).getAbsolutePath();
                    }
                } else if ("com.android.providers.downloads.documents".equals(authority) && id.startsWith("raw:")) {
                    return id.substring(4);
                }
            }
            try (Cursor c = getContentResolver().query(uri, new String[]{MediaStore.MediaColumns.DATA}, null, null, null)) {
                if (c != null && c.moveToFirst() && !c.isNull(0)) {
                    String p = c.getString(0);
                    if (p != null && p.startsWith("/")) {
                        return p;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private void importByCopy(final Uri uri) {
        String name = "imported";
        long size = -1;
        try (Cursor c = getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                int si = c.getColumnIndex(OpenableColumns.SIZE);
                if (ni >= 0 && !c.isNull(ni)) {
                    name = c.getString(ni);
                }
                if (si >= 0 && !c.isNull(si)) {
                    size = c.getLong(si);
                }
            }
        } catch (Exception ignored) {
        }
        final String fileName = Util.sanitizeFileName(name);
        final long total = size;
        final File dir = new File(getFilesDir(), "imports");
        final AlertDialog dlg = AppPicker.progressDialog(this, "Copying " + fileName + "…");
        dlg.show();
        new Thread(() -> {
            String error = null;
            File out = null;
            try {
                Util.deleteRecursive(dir); // keep only the latest import
                if (!dir.mkdirs() && !dir.isDirectory()) {
                    throw new IOException("Cannot create " + dir);
                }
                if (total > 0 && dir.getUsableSpace() < total + 32L * 1024 * 1024) {
                    throw new IOException("Not enough free space for " + Util.formatSize(total));
                }
                out = new File(dir, fileName);
                try (InputStream in = getContentResolver().openInputStream(uri);
                     OutputStream os = new FileOutputStream(out)) {
                    if (in == null) {
                        throw new IOException("Cannot open the shared file");
                    }
                    Util.copy(in, os, null);
                }
            } catch (Exception e) {
                error = e.getMessage() != null ? e.getMessage() : e.toString();
            }
            final String fe = error;
            final File fo = out;
            runOnUiThread(() -> {
                dlg.dismiss();
                if (fe != null) {
                    Toast.makeText(this, "Could not open the file: " + fe, Toast.LENGTH_LONG).show();
                } else {
                    loadPath(fo.getAbsolutePath(), null);
                }
            });
        }, "import-copy").start();
    }

    // ------------------------------------------------------------------ JS bridge

    void onBridgeRequest(String id, String action, String arg) {
        if (action == null) {
            action = "";
        }
        switch (action) {
            case "pickLoad":
                PathPicker.show(this, PathPicker.Mode.LOAD, arg, p -> resolveJs(id, p));
                break;
            case "pickFolder":
                PathPicker.show(this, PathPicker.Mode.FOLDER, arg, p -> resolveJs(id, p));
                break;
            case "pickSave":
                PathPicker.show(this, PathPicker.Mode.SAVE_FILE, arg, p -> resolveJs(id, p));
                break;
            case "pickApp":
                AppPicker.show(this, p -> resolveJs(id, p));
                break;
            case "confirmExport":
                new AlertDialog.Builder(this)
                        .setTitle("This folder is not empty")
                        .setMessage("Exports only go into an empty folder:\n\n" + Util.displayPath(arg)
                                + "\n\nExport into a new subfolder inside it instead? Nothing will be deleted.")
                        .setPositiveButton("Use a new subfolder", (d, w) -> resolveJs(id, "subfolder"))
                        .setNegativeButton("Cancel", (d, w) -> resolveJs(id, ""))
                        .setOnCancelListener(d -> resolveJs(id, ""))
                        .show();
                break;
            default:
                resolveJs(id, "");
        }
    }

    private void resolveJs(String id, String value) {
        if (web == null) {
            return;
        }
        web.evaluateJavascript("window.__arResolve&&window.__arResolve(" + Util.jsString(id) + ","
                + Util.jsString(value == null ? "" : value) + ")", null);
    }

    private String asset(String name) {
        try (InputStream in = getAssets().open(name)) {
            return Util.readAll(in);
        } catch (IOException e) {
            return "";
        }
    }

    private String injectScript() {
        if (injectScript == null) {
            injectScript = asset("inject.js");
        }
        return injectScript;
    }

    private synchronized String themeCss() {
        if (themeCss == null) {
            themeCss = asset("theme.css");
        }
        return themeCss;
    }

    private void inject(WebView view) {
        String js = injectScript();
        if (js.isEmpty()) {
            return;
        }
        String cfg = "window.__arConfig={exportDir:" + Util.jsString(Util.defaultExportFolder().getAbsolutePath())
                + ",storageOk:" + StoragePermission.granted(this) + "};";
        view.evaluateJavascript(cfg + js, null);
    }

    /** Serves the engine's site.css with the Asset Digger theme appended (applies before first paint). */
    private WebResourceResponse themedStylesheet(Uri url) {
        HttpURLConnection c = null;
        try {
            c = server.openConnection(url.toString());
            c.setConnectTimeout(3000);
            c.setReadTimeout(10_000);
            String original;
            try (InputStream in = c.getInputStream()) {
                original = Util.readAll(in);
            }
            byte[] css = (original + "\n" + themeCss()).getBytes(StandardCharsets.UTF_8);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse("text/css", "utf-8", 200, "OK", headers, new ByteArrayInputStream(css));
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) {
                c.disconnect();
            }
        }
    }

    // ------------------------------------------------------------------ downloads ("Save" buttons)

    void downloadFromServer(final String url, final String suggestedName) {
        if (url == null) {
            return;
        }
        if (!server.isRunning() || !url.startsWith(server.baseUrl())) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception ignored) {
            }
            return;
        }
        if (!StoragePermission.granted(this)) {
            StoragePermission.request(this);
            Toast.makeText(this, "Allow storage access, then tap Save again", Toast.LENGTH_LONG).show();
            return;
        }
        Toast.makeText(this, "Saving…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            String message;
            HttpURLConnection c = null;
            try {
                c = server.openConnection(url);
                c.setConnectTimeout(5000);
                c.setReadTimeout(120_000);
                int code = c.getResponseCode();
                if (code != 200) {
                    throw new IOException("the engine answered HTTP " + code);
                }
                String name = suggestedName;
                String cd = c.getHeaderField("Content-Disposition");
                String fromHeader = fileNameFromDisposition(cd);
                if (name == null || name.trim().isEmpty() || "downloadfile.bin".equals(name)) {
                    name = fromHeader != null ? fromHeader : URLUtil.guessFileName(url, cd, c.getContentType());
                }
                File dir = Util.downloadFolder();
                if (!dir.isDirectory() && !dir.mkdirs()) {
                    throw new IOException("cannot create " + dir);
                }
                File out = Util.uniqueFile(dir, Util.sanitizeFileName(name));
                try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(out)) {
                    Util.copy(in, os, null);
                }
                MediaScannerConnection.scanFile(this, new String[]{out.getAbsolutePath()}, null, null);
                message = "Saved to " + Util.displayPath(out.getAbsolutePath());
            } catch (Exception e) {
                message = "Save failed: " + (e.getMessage() != null ? e.getMessage() : e.toString());
            } finally {
                if (c != null) {
                    c.disconnect();
                }
            }
            final String fm = message;
            runOnUiThread(() -> Toast.makeText(this, fm, Toast.LENGTH_LONG).show());
        }, "download").start();
    }

    private static String fileNameFromDisposition(String cd) {
        if (cd == null) {
            return null;
        }
        try {
            for (String part : cd.split(";")) {
                String p = part.trim();
                if (p.toLowerCase(Locale.US).startsWith("filename*=")) {
                    String v = p.substring(10);
                    int q = v.indexOf("''");
                    if (q >= 0) {
                        v = v.substring(q + 2);
                    }
                    return URLDecoder.decode(v, "UTF-8");
                }
            }
            for (String part : cd.split(";")) {
                String p = part.trim();
                if (p.toLowerCase(Locale.US).startsWith("filename=")) {
                    return p.substring(9).replace("\"", "").trim();
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    // ------------------------------------------------------------------ misc

    private void askStoragePermission() {
        if (askedPermissionThisRun) {
            return;
        }
        askedPermissionThisRun = true;
        new AlertDialog.Builder(this)
                .setTitle("Allow access to your files")
                .setMessage("Asset Digger needs storage access to read game files (APK, XAPK, OBB, bundles) and to save "
                        + "exports to Internal storage/AssetDigger.")
                .setPositiveButton("Allow", (d, w) -> StoragePermission.request(this))
                .setNegativeButton("Not now", null)
                .show();
    }

    private void ensureUserFolders() {
        //noinspection ResultOfMethodCallIgnored
        Util.defaultExportFolder().mkdirs();
    }

    private void showFilesInfo() {
        new Sheet(this, "My files", "Open these folders with your file manager (for example \"My Files\").")
                .action(R.drawable.ic_archive, "Exports and ZIPs", Util.displayPath(Util.defaultExportFolder().getAbsolutePath()),
                        () -> copyText(Util.defaultExportFolder().getAbsolutePath()))
                .action(R.drawable.ic_download, "Saved assets", Util.displayPath(Util.downloadFolder().getAbsolutePath()),
                        () -> copyText(Util.downloadFolder().getAbsolutePath()))
                .action(R.drawable.ic_folder_open, "Open file manager", null, this::openFileManager)
                .note("Tap a folder to copy its path.")
                .show();
    }

    private void openFileManager() {
        Intent folder = new Intent(Intent.ACTION_VIEW).setDataAndType(
                DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:AssetDigger/Exports"),
                DocumentsContract.Document.MIME_TYPE_DIR);
        Intent[] tries = {
                getPackageManager().getLaunchIntentForPackage("com.sec.android.app.myfiles"),
                folder,
                getPackageManager().getLaunchIntentForPackage("com.google.android.documentsui"),
                getPackageManager().getLaunchIntentForPackage("com.android.documentsui"),
                getPackageManager().getLaunchIntentForPackage("com.google.android.apps.nbu.files"),
        };
        for (Intent i : tries) {
            if (i == null) {
                continue;
            }
            try {
                startActivity(i);
                return;
            } catch (ActivityNotFoundException | SecurityException ignored) {
            }
        }
        Toast.makeText(this, "No file manager found. Path: " + Util.defaultExportFolder(), Toast.LENGTH_LONG).show();
    }

    private void confirmClean() {
        File staging = new File(getFilesDir(), "staging");
        File imports = new File(getFilesDir(), "imports");
        long size = Util.dirSize(staging) + Util.dirSize(imports) + Util.dirSize(new File(getCacheDir(), "tmp"))
                + Util.dirSize(new File(RuntimeInstaller.runtimeDir(this), "temp"))
                + Util.dirSize(new File(getFilesDir(), "zip_work"))
                + Util.dirSize(previewDir()) + Util.dirSize(MethodMapper.root(this));
        new AlertDialog.Builder(this)
                .setTitle("Free up space?")
                .setMessage("Deletes unpacked games, the 3D preview, the last method map and temporary files (about "
                        + Util.formatSize(size) + ") and restarts the engine, which closes the open game. Your exports "
                        + "and ZIPs are not touched.")
                .setPositiveButton("Delete", (d, w) -> {
                    hideBusy();
                    new Thread(() -> {
                        server.stop();
                        long deadline = SystemClock.elapsedRealtime() + 10_000;
                        while (SystemClock.elapsedRealtime() < deadline
                                && server.getState() != ServerController.State.IDLE
                                && server.getState() != ServerController.State.FAILED) {
                            SystemClock.sleep(200);
                        }
                        Util.deleteRecursive(staging);
                        Util.deleteRecursive(imports);
                        Util.deleteRecursive(new File(getFilesDir(), "zip_work"));
                        Util.deleteRecursive(previewDir());
                        Util.deleteRecursive(MethodMapper.root(this));
                        Util.deleteRecursive(new File(getCacheDir(), "tmp"));
                        Util.deleteRecursive(new File(RuntimeInstaller.runtimeDir(this), "temp"));
                        runOnUiThread(() -> {
                            Toast.makeText(this, "Space freed", Toast.LENGTH_SHORT).show();
                            ServerService.start(this);
                        });
                    }, "clean").start();
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void showAbout() {
        new AlertDialog.Builder(this)
                .setTitle(getString(R.string.app_name))
                .setMessage("Version " + BuildInfo.versionName(this) + "\n"
                        + "Engine build: " + BuildInfo.assetRipperBuild(this) + "\n\n"
                        + "Asset Digger runs the AssetRipper engine (Linux ARM64 build) on your phone and wraps it in a "
                        + "mobile interface.\n\n"
                        + "AssetRipper is free software (GPL-3.0) by the AssetRipper contributors:\n"
                        + "github.com/AssetRipper/AssetRipper\n\n"
                        + "Only extract assets from games you own or have permission to use.")
                .setPositiveButton("OK", null)
                .setNeutralButton("Licenses", (d, w) -> openPage("Licenses"))
                .show();
    }

    // ------------------------------------------------------------------ WebView clients

    private boolean isLocal(Uri u) {
        String host = u.getHost();
        String scheme = u.getScheme();
        return ("http".equals(scheme) || "https".equals(scheme)) && ("127.0.0.1".equals(host) || "localhost".equals(host));
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            String scheme = u.getScheme();
            if (isLocal(u) || "about".equals(scheme) || "javascript".equals(scheme) || "data".equals(scheme)
                    || "blob".equals(scheme)) {
                return false;
            }
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, u));
            } catch (Exception e) {
                Toast.makeText(MainActivity.this, "No app can open " + u, Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (isLocal(u) && "/css/site.css".equals(u.getPath()) && "GET".equalsIgnoreCase(request.getMethod())) {
                return themedStylesheet(u);
            }
            if (isLocal(u) && u.getPath() != null && u.getPath().startsWith("/__ad/")) {
                return serveViewer(u.getPath());
            }
            return null;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            pageProgress.setVisibility(View.VISIBLE);
            if (busyActive && !busyFromNative) {
                busyNavStarted = true;
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            Uri u = Uri.parse(url);
            String path = u.getPath();
            boolean viewer = isLocal(u) && path != null && path.startsWith("/__ad/");
            if (!viewer) {
                inject(view);
            }
            selectNav(viewer ? 2 : isLocal(u) && (path == null || path.isEmpty() || "/".equals(path)) ? 0 : -1);
            if (busyActive && busyNavStarted && !busyFromNative) {
                hideBusy();
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                if (!busyFromNative) {
                    hideBusy();
                }
                if (server.isRunning()) {
                    Toast.makeText(MainActivity.this, "Page failed to load: " + error.getDescription(),
                            Toast.LENGTH_LONG).show();
                }
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
            // The page renderer crashed or was killed for memory; rebuild the WebView instead of crashing.
            recreateWebView();
            return true;
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            pageProgress.setProgress(newProgress);
            pageProgress.setVisibility(newProgress < 100 ? View.VISIBLE : View.GONE);
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileChooserCallback != null) {
                fileChooserCallback.onReceiveValue(null);
            }
            fileChooserCallback = callback;
            try {
                startActivityForResult(params.createIntent(), REQ_FILE_CHOOSER);
                return true;
            } catch (Exception e) {
                fileChooserCallback = null;
                return false;
            }
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                server.log("[page] " + m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
            }
            return true;
        }
    }
}
