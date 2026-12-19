package com.unimobile.editor;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** window.UniNative: file system, import, APK export, install/share and device helpers for the editor. */
public class Bridge {
    private static final int REQ_PICK = 4101, REQ_ZIP = 4102;
    private final MainActivity act;
    private final File root;
    private int pickId; private String pickDest; private int zipId; private String zipRoot;

    Bridge(MainActivity a) { act = a; root = a.getFilesDir(); }

    private File f(String rel) { if (rel == null || rel.contains("..")) throw new IllegalArgumentException("bad path"); return new File(root, rel); }
    private void callback(int id, JSONObject o) { act.js("window.__uniCallback && window.__uniCallback(" + id + "," + JSONObject.quote(o.toString()) + ")"); }
    private void progress(int id, String msg, int pct) { act.js("window.__uniProgress && window.__uniProgress(" + id + "," + JSONObject.quote(msg) + "," + pct + ")"); }
    private static JSONObject err(Throwable t) { JSONObject o = new JSONObject(); try { o.put("ok", false); o.put("error", t.getMessage() == null ? t.toString() : t.getMessage()); } catch (Exception ignored) {} return o; }

    /* ---------------------------------------------------------------- files */
    @JavascriptInterface public String listDir(String rel) {
        JSONArray a = new JSONArray(); File[] list = f(rel).listFiles();
        if (list != null) for (File x : list) { try { JSONObject o = new JSONObject(); o.put("name", x.getName()); o.put("dir", x.isDirectory()); o.put("size", x.length()); o.put("mtime", x.lastModified()); a.put(o); } catch (Exception ignored) {} }
        return a.toString();
    }
    @JavascriptInterface public String readText(String rel) { try { File x = f(rel); if (!x.isFile()) return null; return new String(readAll(new FileInputStream(x)), StandardCharsets.UTF_8); } catch (Exception e) { return null; } }
    @JavascriptInterface public boolean writeText(String rel, String text) { return write(rel, text.getBytes(StandardCharsets.UTF_8)); }
    @JavascriptInterface public boolean writeBase64(String rel, String b64) { return write(rel, Base64.decode(b64, Base64.DEFAULT)); }
    private boolean write(String rel, byte[] data) { try { File x = f(rel); File p = x.getParentFile(); if (p != null) p.mkdirs(); File tmp = new File(x.getPath() + ".tmp"); try (OutputStream o = new FileOutputStream(tmp)) { o.write(data); } if (x.exists()) x.delete(); return tmp.renameTo(x); } catch (Exception e) { return false; } }
    @JavascriptInterface public boolean deletePath(String rel) { return del(f(rel)); }
    private boolean del(File x) { File[] k = x.listFiles(); if (k != null) for (File c : k) del(c); return !x.exists() || x.delete(); }
    @JavascriptInterface public boolean rename(String a, String b) { File fa = f(a), fb = f(b); if (!fa.exists()) return false; File p = fb.getParentFile(); if (p != null) p.mkdirs(); return fa.renameTo(fb); }
    @JavascriptInterface public boolean copyPath(String a, String b) { try { copy(f(a), f(b)); return true; } catch (Exception e) { return false; } }
    private void copy(File a, File b) throws Exception { if (a.isDirectory()) { b.mkdirs(); File[] k = a.listFiles(); if (k != null) for (File c : k) copy(c, new File(b, c.getName())); } else { File p = b.getParentFile(); if (p != null) p.mkdirs(); try (InputStream in = new FileInputStream(a); OutputStream o = new FileOutputStream(b)) { pipe(in, o); } } }
    @JavascriptInterface public boolean mkdirs(String rel) { File x = f(rel); return x.isDirectory() || x.mkdirs(); }
    @JavascriptInterface public boolean exists(String rel) { return f(rel).exists(); }
    @JavascriptInterface public String appVersion() { try { return act.getPackageManager().getPackageInfo(act.getPackageName(), 0).versionName; } catch (Exception e) { return "?"; } }

    /* ---------------------------------------------------------------- import */
    @JavascriptInterface public void pickFiles(int id, String destRel) {
        pickId = id; pickDest = destRel;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT); i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("*/*"); i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        act.runOnUiThread(() -> { try { act.startActivityForResult(i, REQ_PICK); } catch (Exception e) { callback(id, err(e)); } });
    }
    void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_PICK) {
            final int id = pickId; final String dest = pickDest;
            new Thread(() -> {
                JSONObject o = new JSONObject(); JSONArray names = new JSONArray();
                try {
                    List<Uri> uris = uris(res, data);
                    File dir = f(dest); dir.mkdirs();
                    for (Uri u : uris) { String name = displayName(u); File out = unique(new File(dir, name)); try (InputStream in = act.getContentResolver().openInputStream(u); OutputStream os = new FileOutputStream(out)) { pipe(in, os); } names.put(out.getName()); }
                    o.put("ok", true); o.put("files", names);
                } catch (Exception e) { o = err(e); }
                callback(id, o);
            }).start();
        } else if (req == REQ_ZIP) {
            final int id = zipId;
            new Thread(() -> {
                try {
                    List<Uri> uris = uris(res, data); if (uris.isEmpty()) { callback(id, new JSONObject().put("ok", false)); return; }
                    Uri u = uris.get(0); String base = displayName(u).replaceAll("\\.zip$", "").replaceAll("[\\\\/:*?\"<>|]", "");
                    File dir = unique(new File(f(zipRoot), base.isEmpty() ? "Imported" : base)); dir.mkdirs();
                    try (ZipInputStream z = new ZipInputStream(act.getContentResolver().openInputStream(u))) {
                        ZipEntry e; String strip = null;
                        while ((e = z.getNextEntry()) != null) {
                            String n = e.getName(); if (n.contains("..")) continue;
                            if (strip == null) { int s = n.indexOf('/'); strip = (s > 0 && !n.startsWith("Assets/") && !n.startsWith("ProjectSettings/")) ? n.substring(0, s + 1) : ""; }
                            if (!strip.isEmpty() && n.startsWith(strip)) n = n.substring(strip.length());
                            if (n.isEmpty()) continue;
                            File out = new File(dir, n);
                            if (e.isDirectory()) { out.mkdirs(); continue; }
                            File p = out.getParentFile(); if (p != null) p.mkdirs();
                            try (OutputStream os = new FileOutputStream(out)) { pipe(z, os); }
                        }
                    }
                    if (!new File(dir, "ProjectSettings/ProjectSettings.json").isFile()) { del(dir); callback(id, err(new Exception("This zip is not a Uni Mobile project (ProjectSettings/ProjectSettings.json missing)."))); return; }
                    callback(id, new JSONObject().put("ok", true).put("name", dir.getName()));
                } catch (Exception e) { callback(id, err(e)); }
            }).start();
        }
    }
    private List<Uri> uris(int res, Intent data) { List<Uri> l = new ArrayList<>(); if (res != Activity.RESULT_OK || data == null) return l; if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) l.add(data.getClipData().getItemAt(i).getUri()); else if (data.getData() != null) l.add(data.getData()); return l; }
    private String displayName(Uri u) { String n = null; try (Cursor c = act.getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst()) n = c.getString(0); } catch (Exception ignored) {} if (n == null) n = u.getLastPathSegment(); return n == null ? "file" : n.replaceAll("[\\\\/:*?\"<>|]", "_"); }
    private static File unique(File f) { if (!f.exists()) return f; String n = f.getName(); int dot = n.lastIndexOf('.'); String b = dot > 0 ? n.substring(0, dot) : n, ext = dot > 0 ? n.substring(dot) : ""; for (int i = 1; ; i++) { File c = new File(f.getParentFile(), b + " " + i + ext); if (!c.exists()) return c; } }

    /* ---------------------------------------------------------------- APK export */
    @JavascriptInterface public void exportApk(int id, String projectDirRel, String projectJson, String optsJson) {
        new Thread(() -> {
            try {
                JSONObject opts = new JSONObject(optsJson);
                progress(id, "Building Android APK…", 18);
                ApkBuilder.Options o = new ApkBuilder.Options();
                o.packageName = opts.optString("packageName", "com.company.game"); o.label = opts.optString("label", "Game");
                o.versionName = opts.optString("versionName", "1.0"); o.versionCode = opts.optInt("versionCode", 1);
                o.projectDir = f(projectDirRel); o.projectJson = projectJson.getBytes(StandardCharsets.UTF_8);
                o.files = new ArrayList<>(); JSONArray fl = opts.getJSONArray("files"); for (int i = 0; i < fl.length(); i++) o.files.add(fl.getString(i));
                String icon = opts.optString("icon", "");
                if (!icon.isEmpty() && !"null".equals(icon)) {
                    Bitmap src = BitmapFactory.decodeFile(new File(o.projectDir, icon).getPath());
                    if (src != null) o.icon = (w, h) -> { Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); Canvas c = new Canvas(b); Paint p = new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG); int s = Math.min(src.getWidth(), src.getHeight()); Rect from = new Rect((src.getWidth() - s) / 2, (src.getHeight() - s) / 2, (src.getWidth() + s) / 2, (src.getHeight() + s) / 2); c.drawBitmap(src, from, new Rect(0, 0, w, h), p); ByteArrayOutputStream bo = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.PNG, 100, bo); return bo.toByteArray(); };
                }
                File out = new File(root, "builds"); out.mkdirs();
                String name = opts.optString("fileName", "Game.apk").replaceAll("[\\\\/:*?\"<>|]", "_");
                File signed = new File(out, name), unsigned = new File(out, "unsigned.tmp.apk");
                Object[] kc;
                try (InputStream k = act.getAssets().open("export_key.pk8"); InputStream c = act.getAssets().open("export_cert.der")) { kc = ApkBuilder.loadKey(k, c); }
                try (InputStream tpl = act.getAssets().open("player_template.apk")) {
                    ApkBuilder.build(tpl, o, (java.security.PrivateKey) kc[0], (java.security.cert.X509Certificate) kc[1], unsigned, signed, (m, p) -> progress(id, m, p));
                }
                String pub = saveToDownloads(signed, "application/vnd.android.package-archive");
                JSONObject r = new JSONObject(); r.put("ok", true); r.put("path", "builds/" + name); r.put("publicPath", pub == null ? JSONObject.NULL : pub); r.put("size", signed.length());
                callback(id, r);
            } catch (Throwable t) { callback(id, err(t)); }
        }).start();
    }
    private String saveToDownloads(File file, String mime) {
        if (Build.VERSION.SDK_INT < 29) return null;
        try {
            ContentResolver cr = act.getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, file.getName()); v.put(MediaStore.Downloads.MIME_TYPE, mime); v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/UniMobile");
            Uri u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); if (u == null) return null;
            try (OutputStream o = cr.openOutputStream(u); InputStream in = new FileInputStream(file)) { pipe(in, o); }
            return "Download/UniMobile/" + file.getName();
        } catch (Exception e) { return null; }
    }
    @JavascriptInterface public void installApk(String rel) {
        act.runOnUiThread(() -> {
            try {
                if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
                    act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.getPackageName())));
                    android.widget.Toast.makeText(act, "Allow \"Install unknown apps\" for Uni Mobile, then tap Install again.", android.widget.Toast.LENGTH_LONG).show();
                    return;
                }
                Intent i = new Intent(Intent.ACTION_VIEW); i.setDataAndType(FilesProvider.uriFor(f(rel), root), "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK); act.startActivity(i);
            } catch (Exception e) { android.widget.Toast.makeText(act, "Install failed: " + e.getMessage(), android.widget.Toast.LENGTH_LONG).show(); }
        });
    }
    @JavascriptInterface public void shareFile(String rel, String mime) {
        act.runOnUiThread(() -> { try { Intent i = new Intent(Intent.ACTION_SEND); i.setType(mime); i.putExtra(Intent.EXTRA_STREAM, FilesProvider.uriFor(f(rel), root)); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); act.startActivity(Intent.createChooser(i, "Share")); } catch (Exception ignored) {} });
    }

    /* ---------------------------------------------------------------- project zip */
    @JavascriptInterface public void exportProjectZip(int id, String dirRel, String name) {
        new Thread(() -> {
            try {
                File dir = f(dirRel); File outDir = new File(root, "builds"); outDir.mkdirs();
                File zip = new File(outDir, name.replaceAll("[\\\\/:*?\"<>|]", "_") + ".zip");
                try (ZipOutputStream z = new ZipOutputStream(new FileOutputStream(zip))) { zipDir(z, dir, name + "/"); }
                String pub = saveToDownloads(zip, "application/zip");
                callback(id, new JSONObject().put("ok", true).put("path", "builds/" + zip.getName()).put("publicPath", pub == null ? JSONObject.NULL : pub));
            } catch (Exception e) { callback(id, err(e)); }
        }).start();
    }
    private void zipDir(ZipOutputStream z, File dir, String prefix) throws Exception { File[] k = dir.listFiles(); if (k == null) return; for (File c : k) { if (c.isDirectory()) zipDir(z, c, prefix + c.getName() + "/"); else { z.putNextEntry(new ZipEntry(prefix + c.getName())); try (InputStream in = new FileInputStream(c)) { pipe(in, z); } z.closeEntry(); } } }
    @JavascriptInterface public void importProjectZip(int id, String rootRel) {
        zipId = id; zipRoot = rootRel;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT); i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("application/zip");
        act.runOnUiThread(() -> { try { act.startActivityForResult(i, REQ_ZIP); } catch (Exception e) { callback(id, err(e)); } });
    }

    /* ---------------------------------------------------------------- device */
    @JavascriptInterface public void openUrl(String url) { act.runOnUiThread(() -> { try { act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {} }); }
    @JavascriptInterface public void vibrate(int ms) { try { Vibrator v = (Vibrator) act.getSystemService(Activity.VIBRATOR_SERVICE); if (v == null) return; if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE)); else v.vibrate(ms); } catch (Exception ignored) {} }
    @JavascriptInterface public void keepScreenOn(boolean on) { act.keepScreenOn(on); }
    @JavascriptInterface public void setOrientation(int o) {}
    @JavascriptInterface public void quit() {}
    @JavascriptInterface public void quitApp() { act.runOnUiThread(act::finish); }

    static byte[] readAll(InputStream in) throws Exception { try (InputStream i = in) { ByteArrayOutputStream o = new ByteArrayOutputStream(); pipe(i, o); return o.toByteArray(); } }
    static void pipe(InputStream in, OutputStream o) throws Exception { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); }
}
