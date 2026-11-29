package com.mxyan.assetripper;

import android.content.Context;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Unpacks the bundled AssetRipper runtime (assets/runtime.zip) into the app's private
 * files folder the first time the app runs, and again after every app update.
 *
 * Files that are not part of the runtime (AssetRipper's settings, for example) are kept.
 */
final class RuntimeInstaller {
    static final String BINARY = "AssetRipper.GUI.Free";
    private static final String MARKER = ".installed";

    interface Progress {
        void onProgress(long done, long total);
    }

    private RuntimeInstaller() {
    }

    static File runtimeDir(Context c) {
        return new File(c.getFilesDir(), "runtime");
    }

    static String bundledInfo(Context c) {
        try (InputStream in = c.getAssets().open("runtime.version")) {
            return Util.readAll(in);
        } catch (IOException e) {
            return "";
        }
    }

    static String infoValue(String info, String key) {
        for (String line : info.split("\n")) {
            int eq = line.indexOf('=');
            if (eq > 0 && line.substring(0, eq).trim().equals(key)) {
                return line.substring(eq + 1).trim();
            }
        }
        return "";
    }

    static boolean isInstalled(Context c) {
        String info = bundledInfo(c);
        String stamp = infoValue(info, "stamp");
        File dir = runtimeDir(c);
        File bin = new File(dir, BINARY);
        File marker = new File(dir, MARKER);
        return !stamp.isEmpty() && marker.isFile() && stamp.equals(Util.readText(marker).trim())
                && bin.isFile() && bin.length() > 0 && bin.canExecute();
    }

    static File ensureInstalled(Context c, Progress progress) throws IOException {
        File dir = runtimeDir(c);
        if (isInstalled(c)) {
            return dir;
        }
        String info = bundledInfo(c);
        if (info.isEmpty()) {
            throw new IOException("This APK does not contain the AssetRipper runtime (runtime.version missing).");
        }
        String stamp = infoValue(info, "stamp");
        long total = 0;
        try {
            total = Long.parseLong(infoValue(info, "bytes"));
        } catch (NumberFormatException ignored) {
        }

        long free = c.getFilesDir().getUsableSpace();
        long needed = total + 64L * 1024 * 1024;
        if (total > 0 && free < needed) {
            throw new IOException("Not enough free storage to set up AssetRipper: needs "
                    + Util.formatSize(needed) + ", only " + Util.formatSize(free) + " free.");
        }

        if (!dir.isDirectory() && !dir.mkdirs()) {
            throw new IOException("Cannot create " + dir);
        }
        File marker = new File(dir, MARKER);
        //noinspection ResultOfMethodCallIgnored
        marker.delete();

        String dirPath = dir.getCanonicalPath() + File.separator;
        byte[] buf = new byte[256 * 1024];
        long done = 0;
        long lastReport = 0;
        try (ZipInputStream zin = new ZipInputStream(
                new BufferedInputStream(c.getAssets().open("runtime.zip"), 256 * 1024))) {
            ZipEntry e;
            while ((e = zin.getNextEntry()) != null) {
                String name = e.getName();
                File out = new File(dir, name);
                if (!out.getCanonicalPath().startsWith(dirPath)) {
                    continue; // never write outside the runtime folder
                }
                if (e.isDirectory()) {
                    //noinspection ResultOfMethodCallIgnored
                    out.mkdirs();
                    continue;
                }
                File parent = out.getParentFile();
                if (parent != null && !parent.isDirectory() && !parent.mkdirs()) {
                    throw new IOException("Cannot create " + parent);
                }
                File tmp = new File(out.getPath() + ".part");
                try (OutputStream os = new FileOutputStream(tmp)) {
                    int n;
                    while ((n = zin.read(buf)) > 0) {
                        os.write(buf, 0, n);
                        done += n;
                        if (progress != null && done - lastReport >= 2 * 1024 * 1024) {
                            lastReport = done;
                            progress.onProgress(done, total);
                        }
                    }
                }
                if (out.exists() && !out.delete()) {
                    throw new IOException("Cannot replace " + out);
                }
                if (!tmp.renameTo(out)) {
                    throw new IOException("Cannot write " + out);
                }
                //noinspection ResultOfMethodCallIgnored
                out.setReadable(true, false);
                if (name.equals(BINARY) || name.endsWith(".so") || name.contains(".so.")) {
                    //noinspection ResultOfMethodCallIgnored
                    out.setExecutable(true, false);
                }
            }
        }
        File bin = new File(dir, BINARY);
        if (!bin.isFile()) {
            throw new IOException("The runtime archive did not contain " + BINARY);
        }
        if (!bin.canExecute() && !bin.setExecutable(true, false)) {
            throw new IOException("Could not mark AssetRipper as executable");
        }
        Util.writeText(marker, stamp);
        if (progress != null) {
            progress.onProgress(total, total);
        }
        return dir;
    }
}
