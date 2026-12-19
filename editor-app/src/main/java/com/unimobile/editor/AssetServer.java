package com.unimobile.editor;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** Serves the editor/engine from the APK assets and project files from private storage at https://uni.mobile.local/ */
public final class AssetServer {
    public static final String HOST = "uni.mobile.local";
    private final Context ctx;
    public AssetServer(Context ctx) { this.ctx = ctx; }

    public WebResourceResponse handle(WebResourceRequest req) {
        Uri u = req.getUrl();
        if (u == null || !HOST.equals(u.getHost())) return null;
        String path = u.getPath(); if (path == null) return null;
        path = Uri.decode(path).replaceFirst("^/+", "");
        if (path.contains("..")) return notFound();
        try {
            InputStream in;
            if (path.startsWith("files/")) { File f = new File(ctx.getFilesDir(), path.substring(6)); if (!f.isFile()) return notFound(); in = new FileInputStream(f); }
            else in = ctx.getAssets().open(path);
            WebResourceResponse r = new WebResourceResponse(mime(path), mime(path).startsWith("text") || path.endsWith(".js") ? "utf-8" : null, in);
            Map<String, String> h = new HashMap<>(); h.put("Access-Control-Allow-Origin", "*"); h.put("Cache-Control", "no-cache");
            r.setResponseHeaders(h);
            return r;
        } catch (Exception e) { return notFound(); }
    }
    private static WebResourceResponse notFound() { WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", new java.io.ByteArrayInputStream(new byte[0])); r.setStatusCodeAndReasonPhrase(404, "Not Found"); return r; }
    public static String mime(String p) {
        String e = p.substring(p.lastIndexOf('.') + 1).toLowerCase();
        switch (e) {
            case "html": return "text/html"; case "js": case "mjs": return "text/javascript"; case "css": return "text/css"; case "json": case "unity": case "prefab": case "mat": case "controller": return "application/json";
            case "png": return "image/png"; case "jpg": case "jpeg": return "image/jpeg"; case "webp": return "image/webp"; case "gif": return "image/gif"; case "bmp": return "image/bmp"; case "svg": return "image/svg+xml";
            case "mp3": return "audio/mpeg"; case "wav": return "audio/wav"; case "ogg": return "audio/ogg"; case "m4a": case "aac": return "audio/mp4";
            case "glb": return "model/gltf-binary"; case "gltf": return "model/gltf+json"; case "ttf": return "font/ttf"; case "otf": return "font/otf"; case "woff": return "font/woff"; case "woff2": return "font/woff2";
            case "txt": case "cs": case "csv": case "md": return "text/plain";
            default: return "application/octet-stream";
        }
    }
}
