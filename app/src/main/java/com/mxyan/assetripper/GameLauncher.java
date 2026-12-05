package com.mxyan.assetripper;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * "Play the original game": opens the installed game, or installs it from the APK / XAPK / APKS
 * file the user opened (the normal Android installer asks for confirmation). Asset Digger does
 * not change the game: the files are installed exactly as they are.
 */
final class GameLauncher {

    static final String ACTION_STATUS = "com.mxyan.assetripper.INSTALL_STATUS";

    private GameLauncher() {
    }

    /** Package name of the loaded game, when it can be told (installed game, APK or XAPK file). */
    static String packageName(Context c, GameFormat.Result r, String gamePath) {
        if (r != null && r.packageName != null) {
            return r.packageName;
        }
        if (gamePath == null) {
            return null;
        }
        File f = new File(gamePath);
        if (!f.isFile()) {
            return null;
        }
        String lower = f.getName().toLowerCase(Locale.US);
        if (lower.endsWith(".apk")) {
            try {
                PackageInfo pi = c.getPackageManager().getPackageArchiveInfo(f.getAbsolutePath(), 0);
                if (pi != null) {
                    return pi.packageName;
                }
            } catch (RuntimeException ignored) {
            }
            return null;
        }
        // XAPK bundles describe themselves in manifest.json.
        try (ZipFile z = new ZipFile(f)) {
            ZipEntry e = z.getEntry("manifest.json");
            if (e != null && e.getSize() < 1024 * 1024) {
                try (InputStream in = z.getInputStream(e)) {
                    JSONObject o = new JSONObject(Util.readAll(in));
                    String p = o.optString("package_name", "");
                    if (!p.isEmpty()) {
                        return p;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    static boolean isInstalled(Context c, String pkg) {
        if (pkg == null) {
            return false;
        }
        try {
            c.getPackageManager().getPackageInfo(pkg, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    static String appLabel(Context c, String pkg) {
        try {
            ApplicationInfo ai = c.getPackageManager().getApplicationInfo(pkg, 0);
            CharSequence l = c.getPackageManager().getApplicationLabel(ai);
            return l == null ? pkg : l.toString();
        } catch (PackageManager.NameNotFoundException e) {
            return pkg;
        }
    }

    /** Opens the installed game. False if it has no launcher screen. */
    static boolean launch(Context c, String pkg) {
        Intent i = c.getPackageManager().getLaunchIntentForPackage(pkg);
        if (i == null) {
            return false;
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            c.startActivity(i);
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** The APK files to install from the game file: the file itself, or the APKs inside a bundle. */
    static List<GameFormat.Item> installableApks(String gamePath) {
        List<GameFormat.Item> out = new ArrayList<>();
        if (gamePath == null) {
            return out;
        }
        File f = new File(gamePath);
        if (!f.isFile()) {
            return out;
        }
        String lower = f.getName().toLowerCase(Locale.US);
        if (lower.endsWith(".apk")) {
            out.add(new GameFormat.Item(f.getName(), f, null, null, f.length()));
            return out;
        }
        if (!(lower.endsWith(".xapk") || lower.endsWith(".apks") || lower.endsWith(".apkm") || lower.endsWith(".zip"))) {
            return out;
        }
        List<GameFormat.Item> top = new ArrayList<>();
        List<GameFormat.Item> splits = new ArrayList<>();
        try (ZipFile z = new ZipFile(f)) {
            Enumeration<? extends ZipEntry> en = z.entries();
            while (en.hasMoreElements()) {
                ZipEntry e = en.nextElement();
                String n = e.getName();
                if (e.isDirectory() || !n.toLowerCase(Locale.US).endsWith(".apk") || n.contains("..")) {
                    continue;
                }
                GameFormat.Item it = new GameFormat.Item(n, f, n, null, e.getSize());
                if (n.startsWith("splits/")) {
                    splits.add(it); // bundletool .apks: install the split set, never "standalones/"
                } else if (!n.contains("/")) {
                    top.add(it);
                }
            }
        } catch (IOException e) {
            return out;
        }
        for (GameFormat.Item it : splits.isEmpty() ? top : splits) {
            if (abiCompatible(it.name())) {
                out.add(it);
            }
        }
        return out;
    }

    /** OBB files inside an XAPK (Android/obb/<pkg>/...), to be placed where the game expects them. */
    static List<GameFormat.Item> bundledObbs(String gamePath) {
        List<GameFormat.Item> out = new ArrayList<>();
        File f = gamePath == null ? null : new File(gamePath);
        if (f == null || !f.isFile() || !f.getName().toLowerCase(Locale.US).endsWith(".xapk")) {
            return out;
        }
        try (ZipFile z = new ZipFile(f)) {
            Enumeration<? extends ZipEntry> en = z.entries();
            while (en.hasMoreElements()) {
                ZipEntry e = en.nextElement();
                String n = e.getName();
                if (!e.isDirectory() && n.startsWith("Android/obb/") && n.toLowerCase(Locale.US).endsWith(".obb")
                        && !n.contains("..")) {
                    out.add(new GameFormat.Item(n, f, n, null, e.getSize()));
                }
            }
        } catch (IOException ignored) {
        }
        return out;
    }

    /** Skips ABI splits this phone cannot run (e.g. config.x86.apk on an ARM phone). */
    private static boolean abiCompatible(String apkName) {
        String n = apkName.toLowerCase(Locale.US).replace('-', '_');
        String[] known = {"arm64_v8a", "armeabi_v7a", "x86_64", "x86"};
        String found = null;
        for (String k : known) {
            if (n.contains(k)) {
                found = k;
                break;
            }
        }
        if (found == null) {
            return true;
        }
        for (String abi : Build.SUPPORTED_ABIS) {
            if (abi.replace('-', '_').equalsIgnoreCase(found)) {
                return true;
            }
        }
        return false;
    }

    /** True when Android lets Asset Digger start an install (the user may need to allow it once). */
    static boolean canInstall(Context c) {
        return c.getPackageManager().canRequestPackageInstalls();
    }

    /** Opens the system screen where the user allows Asset Digger to install apps. */
    static void openInstallPermission(Activity a) {
        try {
            a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + a.getPackageName())));
        } catch (RuntimeException ignored) {
        }
    }

    /**
     * Copies OBB files to Android/obb/&lt;pkg&gt;/ (best effort; some Android versions block it).
     * Returns how many were placed.
     */
    static int placeObbs(List<GameFormat.Item> obbs) {
        int placed = 0;
        for (GameFormat.Item it : obbs) {
            File dst = new File(Util.primaryStorage(), it.path);
            File dir = dst.getParentFile();
            try {
                if (dir != null && !dir.isDirectory() && !dir.mkdirs()) {
                    continue;
                }
                if (dst.isFile() && it.size > 0 && dst.length() == it.size) {
                    placed++;
                    continue;
                }
                it.copyTo(dst);
                placed++;
            } catch (IOException | RuntimeException ignored) {
            }
        }
        return placed;
    }

    /**
     * Installs the given APK(s) as one package with Android's PackageInstaller. Android shows its own
     * confirmation screen; {@link InstallResultReceiver} handles the result. Blocking (copies the
     * APKs into the install session); call from a worker thread.
     */
    static void install(Context c, List<GameFormat.Item> apks, Util.Progress progress) throws IOException {
        if (apks.isEmpty()) {
            throw new IOException("No APK to install was found in this file.");
        }
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params =
                new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        int id = pi.createSession(params);
        PackageInstaller.Session s = pi.openSession(id);
        boolean committed = false;
        try {
            int n = 0;
            for (GameFormat.Item it : apks) {
                String name = String.format(Locale.US, "%02d_%s", n++, Util.sanitizeFileName(it.name()));
                try (InputStream in = it.open(); OutputStream out = s.openWrite(name, 0, it.size > 0 ? it.size : -1)) {
                    Util.copy(in, out, progress);
                    s.fsync(out);
                }
            }
            Intent intent = new Intent(c, InstallResultReceiver.class).setAction(ACTION_STATUS);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 31) {
                flags |= PendingIntent.FLAG_MUTABLE; // the installer adds the result to it
            }
            PendingIntent p = PendingIntent.getBroadcast(c, id, intent, flags);
            s.commit(p.getIntentSender());
            committed = true;
        } finally {
            s.close();
            if (!committed) {
                try {
                    pi.abandonSession(id);
                } catch (RuntimeException ignored) {
                }
            }
        }
    }
}
