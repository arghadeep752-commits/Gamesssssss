package com.gravity.gamemaker;

import com.android.apksig.ApkSigner;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * Builds a game APK: copies the prebuilt player template, patches its manifest (package, name, version),
 * swaps the launcher icon, adds the game files under assets/game/ and signs the result (v1 + v2). Pure Java.
 */
public final class ApkBuilder {
    public static final String PKG_PLACEHOLDER = "com.gravity.placeholder.gametemplate";
    public static final String LABEL_PLACEHOLDER = "GRAVITY_APP_LABEL_PLACEHOLDER";
    public static final String VERSION_PLACEHOLDER = "GRAVITY_VERSION_NAME_PLACEHOLDER";

    public interface Progress { void step(String msg, int pct); }
    public interface IconMaker { byte[] png(int width, int height); }

    public static class Options {
        public String packageName = "com.company.game", label = "Game", versionName = "1.0";
        public int versionCode = 1;
        /** Portrait, PortraitUpsideDown, LandscapeLeft, LandscapeRight, Landscape, AutoRotation */
        public String orientation = "Landscape";
        public File projectDir;            // files are read from here
        public List<String> files;         // project-relative paths (Assets/...)
        public byte[] projectJson;         // becomes assets/game/project.json
        public IconMaker icon;             // may be null
    }

    /** Loads the export key from a DER PKCS#8 private key and a DER X.509 certificate (works on every Android version). */
    /** android:screenOrientation constant for a Player Settings orientation. */
    public static int screenOrientation(String o) {
        if (o == null) return 6;
        switch (o) {
            case "Portrait": return 1;
            case "PortraitUpsideDown": return 9;
            case "LandscapeLeft": return 0;
            case "LandscapeRight": return 8;
            case "AutoRotation": return 13;
            default: return 6; // Landscape: both landscape directions
        }
    }

    public static Object[] loadKey(InputStream pk8, InputStream certDer) throws Exception {
        byte[] k = readAllBytes(pk8);
        PrivateKey key = java.security.KeyFactory.getInstance("RSA").generatePrivate(new java.security.spec.PKCS8EncodedKeySpec(k));
        X509Certificate cert = (X509Certificate) java.security.cert.CertificateFactory.getInstance("X.509").generateCertificate(certDer);
        return new Object[]{key, cert};
    }
    private static byte[] readAllBytes(InputStream in) throws Exception { java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[16384]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); return o.toByteArray(); }

    public static void build(InputStream template, Options o, PrivateKey key, X509Certificate cert, File unsignedOut, File signedOut, Progress p) throws Exception {
        if (!o.packageName.matches("[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z][a-zA-Z0-9_]*)+")) throw new IllegalArgumentException("Invalid package name '" + o.packageName + "'. Use something like com.yourcompany.yourgame");
        p.step("Preparing player template", 22);
        Map<String, String> rep = new LinkedHashMap<>();
        rep.put(PKG_PLACEHOLDER, o.packageName); rep.put(LABEL_PLACEHOLDER, o.label); rep.put(VERSION_PLACEHOLDER, o.versionName);
        try (ZipInputStream zin = new ZipInputStream(template); ZipOutputStream zout = new ZipOutputStream(new FileOutputStream(unsignedOut))) {
            ZipEntry e;
            while ((e = zin.getNextEntry()) != null) {
                String name = e.getName();
                if (name.startsWith("META-INF/") && (name.endsWith(".SF") || name.endsWith(".RSA") || name.endsWith(".EC") || name.endsWith(".DSA") || name.equals("META-INF/MANIFEST.MF"))) continue;
                if (name.startsWith("assets/game/")) continue;
                byte[] data = readAll(zin);
                boolean stored = e.getMethod() == ZipEntry.STORED || name.equals("resources.arsc");
                if (name.equals("AndroidManifest.xml")) data = AxmlPatcher.patch(data, rep, o.versionCode, screenOrientation(o.orientation));
                else if (o.icon != null && name.startsWith("res/") && name.endsWith(".png") && isPng(data)) {
                    int w = beInt(data, 16), h = beInt(data, 20);
                    byte[] icon = o.icon.png(w, h);
                    if (icon != null) data = icon;
                }
                put(zout, name, data, stored);
            }
            p.step("Adding game data", 40);
            put(zout, "assets/game/project.json", o.projectJson, false);
            int i = 0;
            for (String rel : o.files) {
                if (rel.contains("..")) continue;
                File f = new File(o.projectDir, rel);
                if (!f.isFile()) continue;
                byte[] data = readAll(new FileInputStream(f));
                String lower = rel.toLowerCase();
                boolean stored = lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".mp3") || lower.endsWith(".ogg") || lower.endsWith(".m4a") || lower.endsWith(".glb") || lower.endsWith(".webp");
                put(zout, "assets/game/" + rel, data, stored);
                i++;
                if (i % 5 == 0) p.step("Adding game data (" + i + "/" + o.files.size() + ")", 40 + 35 * i / Math.max(1, o.files.size()));
            }
        }
        p.step("Signing APK", 80);
        ApkSigner.SignerConfig sc = new ApkSigner.SignerConfig.Builder("UNIGAME", key, Collections.singletonList(cert)).build();
        new ApkSigner.Builder(Collections.singletonList(sc)).setInputApk(unsignedOut).setOutputApk(signedOut).setMinSdkVersion(24)
                .setV1SigningEnabled(true).setV2SigningEnabled(true).setV3SigningEnabled(false).build().sign();
        //noinspection ResultOfMethodCallIgnored
        unsignedOut.delete();
        p.step("Build completed", 95);
    }

    private static void put(ZipOutputStream z, String name, byte[] data, boolean stored) throws Exception {
        ZipEntry e = new ZipEntry(name);
        if (stored) { CRC32 crc = new CRC32(); crc.update(data); e.setMethod(ZipEntry.STORED); e.setSize(data.length); e.setCompressedSize(data.length); e.setCrc(crc.getValue()); }
        else e.setMethod(ZipEntry.DEFLATED);
        z.putNextEntry(e); z.write(data); z.closeEntry();
    }
    static byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int n;
        while ((n = in.read(b)) > 0) o.write(b, 0, n);
        return o.toByteArray();
    }
    private static boolean isPng(byte[] d) { return d.length > 24 && (d[0] & 0xff) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G'; }
    private static int beInt(byte[] d, int o) { return ((d[o] & 0xff) << 24) | ((d[o + 1] & 0xff) << 16) | ((d[o + 2] & 0xff) << 8) | (d[o + 3] & 0xff); }
}
