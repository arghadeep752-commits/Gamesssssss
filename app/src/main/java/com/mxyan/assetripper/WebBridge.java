package com.mxyan.assetripper;

import android.webkit.JavascriptInterface;
import android.widget.Toast;

import java.io.File;

/**
 * Exposed to AssetRipper's pages as {@code window.AndroidBridge} (see assets/inject.js).
 * Only pages served by the local AssetRipper server are loaded in the WebView; every
 * other link opens in the phone's browser.
 */
final class WebBridge {
    private final MainActivity act;

    WebBridge(MainActivity act) {
        this.act = act;
    }

    /** The 3D viewer's close button. */
    @JavascriptInterface
    public void closeViewer() {
        act.closeViewer();
    }

    /** Asynchronous request; the answer comes back through window.__arResolve(id, value). */
    @JavascriptInterface
    public void request(final String id, final String action, final String arg) {
        act.runOnUiThread(() -> act.onBridgeRequest(id, action, arg));
    }

    @JavascriptInterface
    public void busy(final String message) {
        act.runOnUiThread(() -> act.showBusyFromPage(message));
    }

    @JavascriptInterface
    public void loadPath(final String path) {
        act.runOnUiThread(() -> act.loadPath(path));
    }

    /** kind: "UnityProject" or "PrimaryContent"; createSubfolder: "true"/"false". */
    @JavascriptInterface
    public void exportGame(final String kind, final String path, final String createSubfolder) {
        act.runOnUiThread(() -> act.exportGame(kind, path, "true".equals(createSubfolder)));
    }

    /** kind: "UnityProject" or "PrimaryContent"; exports and packs everything into one ZIP. */
    @JavascriptInterface
    public void exportZip(final String kind) {
        act.runOnUiThread(() -> act.exportZip(kind));
    }

    @JavascriptInterface
    public void openExport() {
        act.runOnUiThread(() -> act.showExportSheet());
    }

    @JavascriptInterface
    public void openPlay() {
        act.runOnUiThread(() -> act.showPlaySheet());
    }

    @JavascriptInterface
    public void download(final String url, final String fileName) {
        act.runOnUiThread(() -> act.downloadFromServer(url, fileName));
    }

    @JavascriptInterface
    public void toast(final String message) {
        act.runOnUiThread(() -> Toast.makeText(act, message, Toast.LENGTH_SHORT).show());
    }

    @JavascriptInterface
    public String defaultExportDir() {
        File f = Util.defaultExportFolder();
        //noinspection ResultOfMethodCallIgnored
        f.mkdirs();
        return f.getAbsolutePath();
    }
}
