package com.gravity.gamemaker;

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
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.view.WindowManager;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

import io.flutter.FlutterInjector;
import io.flutter.embedding.android.FlutterActivity;
import io.flutter.embedding.engine.FlutterEngine;
import io.flutter.plugin.common.MethodCall;
import io.flutter.plugin.common.MethodChannel;

/** Native side of the editor: storage, web bundle, APK export/install/share, file import, zips. */
public class MainActivity extends FlutterActivity {
    private static final int REQ_PICK = 4101, REQ_ZIP = 4102;
    private static final String OUT_DIR = "GravityGameMaker";
    private MethodChannel ch;
    private final Handler main = new Handler(Looper.getMainLooper());
    private MethodChannel.Result pickResult, zipResult;
    private String pickDest, zipRoot;

    @Override
    public void configureFlutterEngine(FlutterEngine engine) {
        super.configureFlutterEngine(engine);
        ch = new MethodChannel(engine.getDartExecutor().getBinaryMessenger(), "gravity/native");
        ch.setMethodCallHandler(this::onCall);
    }

    private void ok(MethodChannel.Result r, Object v) { main.post(() -> r.success(v)); }
    private static Map<String, Object> err(Throwable t) { Map<String, Object> m = new HashMap<>(); m.put("ok", false); m.put("error", t.getMessage() == null ? t.toString() : t.getMessage()); return m; }
    private void progress(String msg, int pct) { main.post(() -> { Map<String, Object> m = new HashMap<>(); m.put("msg", msg); m.put("pct", pct); ch.invokeMethod("progress", m); }); }
    private void bg(Runnable r) { new Thread(r, "gravity-native").start(); }

    private void onCall(MethodCall call, MethodChannel.Result result) {
        switch (call.method) {
            case "filesDir": result.success(getFilesDir().getAbsolutePath()); return;
            case "appVersion": try { result.success(getPackageManager().getPackageInfo(getPackageName(), 0).versionName); } catch (Exception e) { result.success("1.0"); } return;
            case "extractWeb": { String dest = call.argument("dest"); String version = call.argument("version"); bg(() -> { try { ok(result, extractWeb(new File(dest), version)); } catch (Throwable t) { ok(result, err(t)); } }); return; }
            case "exportApk": { Map<String, Object> a = call.arguments(); bg(() -> { try { ok(result, exportApk(a)); } catch (Throwable t) { ok(result, err(t)); } }); return; }
            case "installApk": installApk(new File((String) call.argument("path"))); result.success(null); return;
            case "shareFile": shareFile(new File((String) call.argument("path")), call.argument("mime")); result.success(null); return;
            case "pickFiles": pickFiles(call.argument("dest"), result); return;
            case "exportProjectZip": { String dir = call.argument("dir"); String name = call.argument("name"); bg(() -> { try { ok(result, exportZip(new File(dir), name)); } catch (Throwable t) { ok(result, err(t)); } }); return; }
            case "importProjectZip": importZip(call.argument("root"), result); return;
            case "openUrl": try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse((String) call.argument("url")))); } catch (Exception ignored) {} result.success(null); return;
            case "vibrate": vibrate(call.argument("ms") == null ? 200 : ((Number) call.argument("ms")).intValue()); result.success(null); return;
            case "keepScreenOn": { Boolean on = call.argument("on"); if (Boolean.TRUE.equals(on)) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); result.success(null); return; }
            default: result.notImplemented();
        }
    }

    /* ---------------------------------------------------------------- web bundle */
    private Map<String, Object> extractWeb(File dest, String version) throws Exception {
        long stamp = getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
        String tag = version + ":" + stamp;
        File marker = new File(dest, ".version");
        Map<String, Object> m = new HashMap<>(); m.put("ok", true);
        if (marker.isFile() && tag.equals(new String(readAll(new FileInputStream(marker)), "UTF-8"))) { m.put("extracted", false); return m; }
        deleteTree(dest); dest.mkdirs();
        String key = FlutterInjector.instance().flutterLoader().getLookupKeyForAsset("assets/web.zip");
        int n = 0;
        try (ZipInputStream z = new ZipInputStream(getAssets().open(key))) {
            ZipEntry e;
            while ((e = z.getNextEntry()) != null) {
                String name = e.getName(); if (name.contains("..")) continue;
                File out = new File(dest, name);
                if (e.isDirectory()) { out.mkdirs(); continue; }
                File p = out.getParentFile(); if (p != null) p.mkdirs();
                try (OutputStream os = new FileOutputStream(out)) { pipe(z, os); }
                n++;
            }
        }
        try (OutputStream os = new FileOutputStream(marker)) { os.write(tag.getBytes("UTF-8")); }
        m.put("extracted", true); m.put("files", n);
        return m;
    }

    /* ---------------------------------------------------------------- APK export */
    @SuppressWarnings("unchecked")
    private Map<String, Object> exportApk(Map<String, Object> a) throws Exception {
        progress("Building Android APK…", 18);
        ApkBuilder.Options o = new ApkBuilder.Options();
        o.packageName = str(a.get("packageName"), "com.company.game");
        o.label = str(a.get("label"), "Game");
        o.versionName = str(a.get("versionName"), "1.0");
        o.versionCode = a.get("versionCode") instanceof Number ? ((Number) a.get("versionCode")).intValue() : 1;
        o.orientation = str(a.get("orientation"), "Landscape");
        o.projectDir = new File(str(a.get("projectDir"), ""));
        o.projectJson = str(a.get("projectJson"), "{}").getBytes("UTF-8");
        o.files = new ArrayList<>();
        Object files = a.get("files");
        if (files instanceof List) for (Object f : (List<Object>) files) o.files.add(String.valueOf(f));
        Object icon = a.get("icon");
        if (icon instanceof String && !((String) icon).isEmpty()) {
            Bitmap src = BitmapFactory.decodeFile((String) icon);
            if (src != null) o.icon = (w, h) -> {
                Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); Canvas c = new Canvas(b);
                Paint p = new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG);
                int s = Math.min(src.getWidth(), src.getHeight());
                Rect from = new Rect((src.getWidth() - s) / 2, (src.getHeight() - s) / 2, (src.getWidth() + s) / 2, (src.getHeight() + s) / 2);
                c.drawBitmap(src, from, new Rect(0, 0, w, h), p);
                ByteArrayOutputStream bo = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.PNG, 100, bo); return bo.toByteArray();
            };
        }
        File out = new File(getFilesDir(), "builds"); out.mkdirs();
        String name = str(a.get("fileName"), "Game.apk").replaceAll("[\\\\/:*?\"<>|]", "_");
        File signed = new File(out, name), unsigned = new File(out, "unsigned.tmp.apk");
        Object[] kc;
        try (InputStream k = getAssets().open("export_key.pk8"); InputStream c = getAssets().open("export_cert.der")) { kc = ApkBuilder.loadKey(k, c); }
        try (InputStream tpl = getAssets().open("player_template.apk")) {
            ApkBuilder.build(tpl, o, (java.security.PrivateKey) kc[0], (java.security.cert.X509Certificate) kc[1], unsigned, signed, this::progress);
        }
        String pub = saveToDownloads(signed, "application/vnd.android.package-archive");
        Map<String, Object> r = new HashMap<>();
        r.put("ok", true); r.put("path", signed.getAbsolutePath()); r.put("publicPath", pub); r.put("size", signed.length());
        return r;
    }
    private static String str(Object v, String def) { return v == null ? def : String.valueOf(v); }

    private String saveToDownloads(File file, String mime) {
        if (Build.VERSION.SDK_INT < 29) return null;
        try {
            ContentResolver cr = getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, file.getName()); v.put(MediaStore.Downloads.MIME_TYPE, mime); v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + OUT_DIR);
            Uri u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); if (u == null) return null;
            try (OutputStream o = cr.openOutputStream(u); InputStream in = new FileInputStream(file)) { pipe(in, o); }
            return "Download/" + OUT_DIR + "/" + file.getName();
        } catch (Exception e) { return null; }
    }

    private void installApk(File f) {
        try {
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                Toast.makeText(this, "Allow \"Install unknown apps\" for Gravity Game Maker, then tap Install again.", Toast.LENGTH_LONG).show();
                return;
            }
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(FilesProvider.uriFor(f, getFilesDir()), "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) { Toast.makeText(this, "Install failed: " + e.getMessage(), Toast.LENGTH_LONG).show(); }
    }

    private void shareFile(File f, String mime) {
        try {
            Intent i = new Intent(Intent.ACTION_SEND); i.setType(mime == null ? "application/octet-stream" : mime);
            i.putExtra(Intent.EXTRA_STREAM, FilesProvider.uriFor(f, getFilesDir())); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(i, "Share"));
        } catch (Exception ignored) {}
    }

    /* ---------------------------------------------------------------- import files / zips */
    private void pickFiles(String dest, MethodChannel.Result r) {
        pickResult = r; pickDest = dest;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT); i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("*/*"); i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try { startActivityForResult(i, REQ_PICK); } catch (Exception e) { pickResult = null; r.success(err(e)); }
    }
    private void importZip(String root, MethodChannel.Result r) {
        zipResult = r; zipRoot = root;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT); i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("*/*");
        try { startActivityForResult(i, REQ_ZIP); } catch (Exception e) { zipResult = null; r.success(err(e)); }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_PICK && pickResult != null) {
            final MethodChannel.Result r = pickResult; final String dest = pickDest; pickResult = null;
            final List<Uri> uris = uris(res, data);
            bg(() -> {
                Map<String, Object> m = new HashMap<>(); List<String> names = new ArrayList<>();
                try {
                    File dir = new File(dest); dir.mkdirs();
                    for (Uri u : uris) {
                        File out = unique(new File(dir, displayName(u)));
                        try (InputStream in = getContentResolver().openInputStream(u); OutputStream os = new FileOutputStream(out)) { pipe(in, os); }
                        names.add(out.getName());
                    }
                    m.put("ok", true); m.put("files", names);
                } catch (Exception e) { m = err(e); }
                ok(r, m);
            });
        } else if (req == REQ_ZIP && zipResult != null) {
            final MethodChannel.Result r = zipResult; final String root = zipRoot; zipResult = null;
            final List<Uri> uris = uris(res, data);
            bg(() -> {
                try {
                    if (uris.isEmpty()) { Map<String, Object> m = new HashMap<>(); m.put("ok", false); ok(r, m); return; }
                    Uri u = uris.get(0); String base = displayName(u).replaceAll("\\.zip$", "");
                    File dir = unique(new File(root, base.isEmpty() ? "Imported" : base)); dir.mkdirs();
                    try (ZipInputStream z = new ZipInputStream(getContentResolver().openInputStream(u))) {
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
                    if (!new File(dir, "ProjectSettings/ProjectSettings.json").isFile()) { deleteTree(dir); ok(r, err(new Exception("This zip is not a Gravity Game Maker project (ProjectSettings/ProjectSettings.json is missing)."))); return; }
                    Map<String, Object> m = new HashMap<>(); m.put("ok", true); m.put("name", dir.getName()); ok(r, m);
                } catch (Exception e) { ok(r, err(e)); }
            });
        }
    }

    private Map<String, Object> exportZip(File dir, String name) throws Exception {
        File outDir = new File(getFilesDir(), "builds"); outDir.mkdirs();
        File zip = new File(outDir, name.replaceAll("[\\\\/:*?\"<>|]", "_") + ".zip");
        try (ZipOutputStream z = new ZipOutputStream(new FileOutputStream(zip))) { zipDir(z, dir, name + "/"); }
        Map<String, Object> m = new HashMap<>(); m.put("ok", true); m.put("path", zip.getAbsolutePath()); m.put("publicPath", saveToDownloads(zip, "application/zip"));
        return m;
    }
    private void zipDir(ZipOutputStream z, File dir, String prefix) throws Exception {
        File[] k = dir.listFiles(); if (k == null) return;
        for (File c : k) { if (c.isDirectory()) zipDir(z, c, prefix + c.getName() + "/"); else { z.putNextEntry(new ZipEntry(prefix + c.getName())); try (InputStream in = new FileInputStream(c)) { pipe(in, z); } z.closeEntry(); } }
    }

    private List<Uri> uris(int res, Intent data) {
        List<Uri> l = new ArrayList<>(); if (res != Activity.RESULT_OK || data == null) return l;
        if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) l.add(data.getClipData().getItemAt(i).getUri());
        else if (data.getData() != null) l.add(data.getData());
        return l;
    }
    private String displayName(Uri u) {
        String n = null;
        try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst()) n = c.getString(0); } catch (Exception ignored) {}
        if (n == null) n = u.getLastPathSegment();
        return n == null ? "file" : n.replaceAll("[\\\\/:*?\"<>|]", "_");
    }
    private static File unique(File f) {
        if (!f.exists()) return f;
        String n = f.getName(); int dot = n.lastIndexOf('.');
        String b = dot > 0 ? n.substring(0, dot) : n, ext = dot > 0 ? n.substring(dot) : "";
        for (int i = 1; ; i++) { File c = new File(f.getParentFile(), b + " " + i + ext); if (!c.exists()) return c; }
    }

    /* ---------------------------------------------------------------- misc */
    private void vibrate(int ms) {
        try { Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE); if (v == null) return; if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE)); else v.vibrate(ms); } catch (Exception ignored) {}
    }
    private static boolean deleteTree(File x) { File[] k = x.listFiles(); if (k != null) for (File c : k) deleteTree(c); return !x.exists() || x.delete(); }
    static byte[] readAll(InputStream in) throws Exception { try (InputStream i = in) { ByteArrayOutputStream o = new ByteArrayOutputStream(); pipe(i, o); return o.toByteArray(); } }
    static void pipe(InputStream in, OutputStream o) throws Exception { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); }
}
