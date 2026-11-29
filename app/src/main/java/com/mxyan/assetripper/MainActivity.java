package com.mxyan.assetripper;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.text.InputType;
import android.view.Gravity;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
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
import java.util.Locale;

/**
 * The app's single screen: shows AssetRipper's own web interface (served by the local
 * AssetRipper process) in a WebView, plus Android-native file pickers and status screens.
 */
public class MainActivity extends Activity implements ServerController.Listener {
    private static final int REQ_FILE_CHOOSER = 7;

    private static final int M_LOAD = 1;
    private static final int M_EXPORT = 2;
    private static final int M_LOAD_APP = 3;
    private static final int M_HOME = 4;
    private static final int M_RELOAD = 5;
    private static final int M_SETTINGS = 6;
    private static final int M_LOG = 7;
    private static final int M_FILES = 8;
    private static final int M_RESTART = 9;
    private static final int M_CLEAN = 10;
    private static final int M_ABOUT = 11;
    private static final int M_EXIT = 12;

    private ServerController server;
    private FrameLayout root;
    private WebView web;
    private ProgressBar pageProgress;
    private LinearLayout statusPanel;
    private ProgressBar statusSpinner;
    private TextView statusTitle;
    private TextView statusDetail;
    private Button statusStart;
    private LinearLayout busyPanel;
    private TextView busyTitle;
    private TextView busyDetail;
    private TextView busyLog;

    private String loadedBase;
    private String pendingLoad;
    private String injectScript;
    private ValueCallback<Uri[]> fileChooserCallback;
    private boolean busyActive;
    private boolean busyNavStarted;
    private boolean busyFromNative;
    private long busySince;
    private boolean askedPermissionThisRun;

    private final Runnable busyTicker = new Runnable() {
        @Override
        public void run() {
            if (!busyActive) {
                return;
            }
            long s = (SystemClock.elapsedRealtime() - busySince) / 1000;
            busyLog.setText(String.format(Locale.US, "Elapsed %d:%02d\n%s", s / 60, s % 60, server.lastLogLine()));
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
        if (web != null && web.canGoBack() && statusPanel.getVisibility() != View.VISIBLE) {
            web.goBack();
            return;
        }
        new AlertDialog.Builder(this)
                .setTitle("Leave AssetRipper?")
                .setMessage("\"Keep running\" leaves AssetRipper working in the background (for example during a long export).")
                .setPositiveButton("Stop and exit", (d, w) -> exitApp())
                .setNeutralButton("Keep running", (d, w) -> moveTaskToBack(true))
                .setNegativeButton("Cancel", null)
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
                    .setMessage("Without it AssetRipper cannot read game files from your storage or save exports there. "
                            + "Installed games can still be loaded.\n\nYou can allow it later in Android settings → Apps → "
                            + getString(R.string.app_name) + " → Permissions.")
                    .setPositiveButton("Open settings", (d, w) -> StoragePermission.openAppSettings(this))
                    .setNegativeButton("Not now", null)
                    .show();
        }
    }

    // ------------------------------------------------------------------ UI

    private void buildUi() {
        root = new FrameLayout(this);
        web = createWebView();
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        pageProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        pageProgress.setMax(100);
        pageProgress.setVisibility(View.GONE);
        root.addView(pageProgress, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                Util.dp(this, 4), Gravity.TOP));

        int pad = Util.dp(this, 24);
        statusPanel = new LinearLayout(this);
        statusPanel.setOrientation(LinearLayout.VERTICAL);
        statusPanel.setGravity(Gravity.CENTER_HORIZONTAL);
        statusPanel.setPadding(pad, pad * 2, pad, pad);
        statusPanel.setBackgroundColor(Color.rgb(250, 250, 252));
        statusPanel.setClickable(true);
        statusSpinner = new ProgressBar(this);
        statusPanel.addView(statusSpinner);
        statusTitle = new TextView(this);
        statusTitle.setTextSize(20);
        statusTitle.setTypeface(Typeface.DEFAULT_BOLD);
        statusTitle.setGravity(Gravity.CENTER);
        statusTitle.setPadding(0, pad / 2, 0, pad / 2);
        statusPanel.addView(statusTitle);
        ScrollView detailScroll = new ScrollView(this);
        statusDetail = new TextView(this);
        statusDetail.setTextSize(13);
        statusDetail.setTextIsSelectable(true);
        detailScroll.addView(statusDetail);
        statusPanel.addView(detailScroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        LinearLayout buttons = new LinearLayout(this);
        buttons.setGravity(Gravity.CENTER);
        statusStart = new Button(this);
        statusStart.setText("Start AssetRipper");
        statusStart.setOnClickListener(v -> ServerService.start(this));
        buttons.addView(statusStart);
        Button logs = new Button(this);
        logs.setText("View log");
        logs.setOnClickListener(v -> startActivity(new Intent(this, LogActivity.class)));
        buttons.addView(logs);
        statusPanel.addView(buttons);
        root.addView(statusPanel, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        busyPanel = new LinearLayout(this);
        busyPanel.setOrientation(LinearLayout.VERTICAL);
        busyPanel.setGravity(Gravity.CENTER);
        busyPanel.setPadding(pad, pad, pad, pad);
        busyPanel.setBackgroundColor(Color.argb(215, 15, 16, 20));
        busyPanel.setClickable(true);
        busyPanel.setVisibility(View.GONE);
        busyPanel.addView(new ProgressBar(this));
        busyTitle = new TextView(this);
        busyTitle.setTextColor(Color.WHITE);
        busyTitle.setTextSize(18);
        busyTitle.setGravity(Gravity.CENTER);
        busyTitle.setPadding(0, pad / 2, 0, pad / 3);
        busyPanel.addView(busyTitle);
        busyDetail = new TextView(this);
        busyDetail.setTextColor(Color.LTGRAY);
        busyDetail.setGravity(Gravity.CENTER);
        busyPanel.addView(busyDetail);
        busyLog = new TextView(this);
        busyLog.setTextColor(Color.rgb(160, 200, 160));
        busyLog.setTypeface(Typeface.MONOSPACE);
        busyLog.setTextSize(11);
        busyLog.setGravity(Gravity.CENTER);
        busyLog.setMaxLines(4);
        busyLog.setPadding(0, pad / 2, 0, pad / 2);
        busyPanel.addView(busyLog);
        LinearLayout busyButtons = new LinearLayout(this);
        busyButtons.setGravity(Gravity.CENTER);
        Button busyLogBtn = new Button(this);
        busyLogBtn.setText("View log");
        busyLogBtn.setOnClickListener(v -> startActivity(new Intent(this, LogActivity.class)));
        busyButtons.addView(busyLogBtn);
        Button busyHide = new Button(this);
        busyHide.setText("Hide");
        busyHide.setOnClickListener(v -> hideBusy());
        busyButtons.addView(busyHide);
        busyPanel.addView(busyButtons);
        root.addView(busyPanel, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private WebView createWebView() {
        WebView w = new WebView(this);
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
        w.addJavascriptInterface(new WebBridge(this), "AndroidBridge");
        w.setWebViewClient(new Client());
        w.setWebChromeClient(new Chrome());
        w.setDownloadListener((url, userAgent, contentDisposition, mimeType, length) ->
                downloadFromServer(url, URLUtil.guessFileName(url, contentDisposition, mimeType)));
        return w;
    }

    private void recreateWebView() {
        if (web != null) {
            root.removeView(web);
            try {
                web.destroy();
            } catch (Throwable ignored) {
            }
        }
        web = createWebView();
        root.addView(web, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        loadedBase = null;
        if (server.isRunning()) {
            loadedBase = server.baseUrl();
            web.loadUrl(loadedBase);
        }
    }

    private void showStatus(String title, String detail, boolean spinning, boolean showStart) {
        statusPanel.setVisibility(View.VISIBLE);
        statusTitle.setText(title);
        statusDetail.setText(detail);
        statusSpinner.setVisibility(spinning ? View.VISIBLE : View.GONE);
        statusStart.setVisibility(showStart ? View.VISIBLE : View.GONE);
    }

    void showBusy(String title, String detail) {
        busyActive = true;
        busyNavStarted = false;
        busySince = SystemClock.elapsedRealtime();
        busyTitle.setText(title);
        busyDetail.setText(detail);
        busyLog.setText("");
        busyPanel.setVisibility(View.VISIBLE);
        Util.MAIN.removeCallbacks(busyTicker);
        Util.MAIN.post(busyTicker);
    }

    /** Busy overlay requested by a page (a form we did not take over); hidden when the next page loads. */
    void showBusyFromPage(String title) {
        if (actionRunning) {
            return;
        }
        busyFromNative = false;
        showBusy(title, "Big games can take several minutes. Keep this app open. Tap \"View log\" to watch progress.");
    }

    private void hideBusy() {
        busyActive = false;
        busyPanel.setVisibility(View.GONE);
        Util.MAIN.removeCallbacks(busyTicker);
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
        switch (state) {
            case INSTALLING:
                showStatus("Setting up AssetRipper", detail, true, false);
                break;
            case STARTING:
                showStatus("Starting AssetRipper", detail, true, false);
                break;
            case STOPPING:
                showStatus("Stopping AssetRipper", detail, true, false);
                break;
            case RUNNING:
                statusPanel.setVisibility(View.GONE);
                String base = server.baseUrl();
                if (!base.equals(loadedBase)) {
                    loadedBase = base;
                    web.loadUrl(base);
                }
                if (pendingLoad != null) {
                    String p = pendingLoad;
                    pendingLoad = null;
                    loadPath(p);
                }
                break;
            case FAILED:
                hideBusy();
                loadedBase = null;
                showStatus("AssetRipper stopped", detail + "\n\nLast output:\n" + lastLines(server.logSnapshot(), 15),
                        false, true);
                statusStart.setText("Start again");
                break;
            case IDLE:
            default:
                hideBusy();
                loadedBase = null;
                showStatus("AssetRipper is not running", "Tap \"Start AssetRipper\" to launch it.", false, true);
                statusStart.setText("Start AssetRipper");
                break;
        }
    }

    // ------------------------------------------------------------------ menu

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        menu.add(0, M_LOAD, 0, "Load").setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS | MenuItem.SHOW_AS_ACTION_WITH_TEXT);
        menu.add(0, M_EXPORT, 1, "Export").setShowAsAction(MenuItem.SHOW_AS_ACTION_IF_ROOM | MenuItem.SHOW_AS_ACTION_WITH_TEXT);
        menu.add(0, M_LOAD_APP, 2, "Load installed game");
        menu.add(0, M_HOME, 3, "Home");
        menu.add(0, M_RELOAD, 4, "Reload page");
        menu.add(0, M_SETTINGS, 5, "AssetRipper settings");
        menu.add(0, M_LOG, 6, "View log");
        menu.add(0, M_FILES, 7, "Where are my files?");
        menu.add(0, M_RESTART, 8, "Restart AssetRipper");
        menu.add(0, M_CLEAN, 9, "Free up space");
        menu.add(0, M_ABOUT, 10, "About");
        menu.add(0, M_EXIT, 11, "Stop and exit");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        switch (item.getItemId()) {
            case M_LOAD:
                chooseLoadSource();
                return true;
            case M_EXPORT:
                openPage("Commands");
                return true;
            case M_LOAD_APP:
                pickInstalledGame();
                return true;
            case M_HOME:
                openPage("");
                return true;
            case M_RELOAD:
                if (server.isRunning()) {
                    web.reload();
                }
                return true;
            case M_SETTINGS:
                openPage("Settings/Edit");
                return true;
            case M_LOG:
                startActivity(new Intent(this, LogActivity.class));
                return true;
            case M_FILES:
                showFilesInfo();
                return true;
            case M_RESTART:
                hideBusy();
                server.restart();
                ServerService.start(this);
                return true;
            case M_CLEAN:
                confirmClean();
                return true;
            case M_ABOUT:
                showAbout();
                return true;
            case M_EXIT:
                exitApp();
                return true;
            default:
                return super.onOptionsItemSelected(item);
        }
    }

    private void openPage(String path) {
        if (!server.isRunning()) {
            Toast.makeText(this, "AssetRipper is not running yet", Toast.LENGTH_SHORT).show();
            return;
        }
        web.loadUrl(server.baseUrl() + path);
    }

    private void exitApp() {
        hideBusy();
        ServerService.stop(this);
        finishAndRemoveTask();
    }

    // ------------------------------------------------------------------ loading games

    private void chooseLoadSource() {
        String[] items = {
                "📄  A file or folder on this phone",
                "🎮  An installed app or game",
                "⌨  Type a path",
        };
        new AlertDialog.Builder(this)
                .setTitle("Load game files")
                .setItems(items, (d, which) -> {
                    if (which == 0) {
                        PathPicker.show(this, PathPicker.Mode.LOAD, null, p -> {
                            if (p != null) {
                                loadPath(p);
                            }
                        });
                    } else if (which == 1) {
                        pickInstalledGame();
                    } else {
                        askTypedPath();
                    }
                })
                .show();
    }

    private void pickInstalledGame() {
        AppPicker.show(this, p -> {
            if (p != null) {
                loadPath(p);
            }
        });
    }

    private void askTypedPath() {
        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        input.setText(Util.primaryStorage().getAbsolutePath() + "/");
        int pad = Util.dp(this, 16);
        LinearLayout wrap = new LinearLayout(this);
        wrap.setPadding(pad, pad / 2, pad, 0);
        wrap.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        new AlertDialog.Builder(this)
                .setTitle("Path to a file or folder")
                .setView(wrap)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Load", (d, w) -> {
                    String p = input.getText().toString().trim();
                    if (new File(p).exists()) {
                        loadPath(p);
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

    /** Asks AssetRipper to load a file or folder (same as its own "Load" button). */
    void loadPath(String path) {
        if (path == null || path.trim().isEmpty()) {
            return;
        }
        final String p = path.trim();
        if (!server.isRunning()) {
            pendingLoad = p;
            Toast.makeText(this, "AssetRipper is starting; the game will load when it is ready", Toast.LENGTH_LONG).show();
            return;
        }
        if (!new File(p).exists()) {
            Toast.makeText(this, "Not found: " + p, Toast.LENGTH_LONG).show();
            return;
        }
        runServerAction("LoadFolder", "Path=" + formValue(p), "Loading " + new File(p).getName() + "…", () -> {
            if (server.isRunning()) {
                web.loadUrl(server.baseUrl());
            }
        });
    }

    /** Runs an export (same as the buttons on AssetRipper's Commands page). */
    void exportGame(String kind, String path, boolean createSubfolder) {
        if (!"UnityProject".equals(kind) && !"PrimaryContent".equals(kind)) {
            return;
        }
        if (path == null || path.trim().isEmpty()) {
            Toast.makeText(this, "Choose an export folder first", Toast.LENGTH_LONG).show();
            return;
        }
        if (!server.isRunning()) {
            Toast.makeText(this, "AssetRipper is not running", Toast.LENGTH_SHORT).show();
            return;
        }
        final String p = path.trim();
        final long started = System.currentTimeMillis();
        String title = "UnityProject".equals(kind) ? "Exporting Unity project…" : "Exporting primary content…";
        String body = "Path=" + formValue(p) + "&CreateSubfolder=" + (createSubfolder ? "true" : "false");
        runServerAction("Export/" + kind, body, title, () -> {
            showExportResult(p, createSubfolder, started);
            if (server.isRunning()) {
                web.reload();
            }
        });
    }

    private boolean actionRunning;

    /**
     * Sends a long-running command to AssetRipper from the app (not from the WebView), so it
     * cannot time out or be cancelled by page navigation, and shows progress meanwhile.
     */
    private void runServerAction(String endpoint, String body, String title, Runnable onSuccess) {
        if (actionRunning) {
            Toast.makeText(this, "AssetRipper is still busy with the previous task", Toast.LENGTH_LONG).show();
            showBusyAgain();
            return;
        }
        actionRunning = true;
        showBusy(title, "Big games can take several minutes. Keep this app open. Tap \"View log\" to watch progress.");
        busyFromNative = true;
        final String url = server.baseUrl() + endpoint;
        final byte[] data = body.getBytes(StandardCharsets.UTF_8);
        server.log("[app] POST /" + endpoint);
        new Thread(() -> {
            String error = null;
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection(Proxy.NO_PROXY);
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
                    error = "AssetRipper answered HTTP " + code + ". See the log for details.";
                }
            } catch (IOException e) {
                error = "Lost connection to AssetRipper (" + e.getMessage() + ").";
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
                            .setPositiveButton("View log", (d, w) -> startActivity(new Intent(this, LogActivity.class)))
                            .setNegativeButton("Close", null)
                            .show();
                } else {
                    onSuccess.run();
                }
            });
        }, "server-action").start();
    }

    private void showBusyAgain() {
        busyPanel.setVisibility(View.VISIBLE);
        busyActive = true;
        Util.MAIN.removeCallbacks(busyTicker);
        Util.MAIN.post(busyTicker);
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
                            .setMessage("AssetRipper did not write any files to\n" + Util.displayPath(ft.getAbsolutePath())
                                    + "\n\nThe log usually says why (for example a folder that is not empty).")
                            .setPositiveButton("View log", (d, w) -> startActivity(new Intent(this, LogActivity.class)))
                            .setNegativeButton("Close", null)
                            .show();
                    return;
                }
                new AlertDialog.Builder(this)
                        .setTitle("Export finished")
                        .setMessage(count + " files saved to:\n\n" + Util.displayPath(ft.getAbsolutePath())
                                + "\n\nOpen this folder with your file manager to use the files.")
                        .setPositiveButton("Open file manager", (d, w) -> openFileManager())
                        .setNeutralButton("Copy path", (d, w) -> {
                            ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                            cm.setPrimaryClip(ClipData.newPlainText("path", ft.getAbsolutePath()));
                            Toast.makeText(this, "Path copied", Toast.LENGTH_SHORT).show();
                        })
                        .setNegativeButton("OK", null)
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
            loadPath(direct);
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
                    loadPath(fo.getAbsolutePath());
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
                        .setMessage("AssetRipper only exports into an empty folder:\n\n" + Util.displayPath(arg)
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

    private String injectScript() {
        if (injectScript == null) {
            try (InputStream in = getAssets().open("inject.js")) {
                injectScript = Util.readAll(in);
            } catch (IOException e) {
                injectScript = "";
            }
        }
        return injectScript;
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
                c = (HttpURLConnection) new URL(url).openConnection(Proxy.NO_PROXY);
                c.setConnectTimeout(5000);
                c.setReadTimeout(120_000);
                int code = c.getResponseCode();
                if (code != 200) {
                    throw new IOException("server answered HTTP " + code);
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

    // ------------------------------------------------------------------ misc dialogs

    private void askStoragePermission() {
        if (askedPermissionThisRun) {
            return;
        }
        askedPermissionThisRun = true;
        new AlertDialog.Builder(this)
                .setTitle("Allow access to your files")
                .setMessage("AssetRipper needs storage access to read game files (APK, XAPK, OBB, bundles) and to save "
                        + "exports to Internal storage/AssetRipper.")
                .setPositiveButton("Allow", (d, w) -> StoragePermission.request(this))
                .setNegativeButton("Not now", null)
                .show();
    }

    private void ensureUserFolders() {
        //noinspection ResultOfMethodCallIgnored
        Util.defaultExportFolder().mkdirs();
    }

    private void showFilesInfo() {
        String exports = Util.displayPath(Util.defaultExportFolder().getAbsolutePath());
        String saved = Util.displayPath(Util.downloadFolder().getAbsolutePath());
        new AlertDialog.Builder(this)
                .setTitle("Where are my files?")
                .setMessage("Exports (default): " + exports + "\n\n"
                        + "Files saved from previews: " + saved + "\n\n"
                        + "Open them with your phone's file manager (for example \"My Files\").")
                .setPositiveButton("Open file manager", (d, w) -> openFileManager())
                .setNeutralButton("Copy path", (d, w) -> {
                    ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                    cm.setPrimaryClip(ClipData.newPlainText("path", Util.defaultExportFolder().getAbsolutePath()));
                    Toast.makeText(this, "Path copied", Toast.LENGTH_SHORT).show();
                })
                .setNegativeButton("Close", null)
                .show();
    }

    private void openFileManager() {
        Intent folder = new Intent(Intent.ACTION_VIEW).setDataAndType(
                DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:AssetRipper/Exports"),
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
                + Util.dirSize(new File(RuntimeInstaller.runtimeDir(this), "temp"));
        new AlertDialog.Builder(this)
                .setTitle("Free up space?")
                .setMessage("Deletes unpacked games and temporary files (about " + Util.formatSize(size)
                        + ") and restarts AssetRipper, which unloads the current game. Your exports are not touched.")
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
                        + "AssetRipper build: " + BuildInfo.assetRipperBuild(this) + "\n\n"
                        + "An unofficial Android port: it runs the AssetRipper Linux ARM64 program on your phone and shows "
                        + "its interface here.\n\n"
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
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            if (busyActive && !busyFromNative) {
                busyNavStarted = true;
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            inject(view);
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
