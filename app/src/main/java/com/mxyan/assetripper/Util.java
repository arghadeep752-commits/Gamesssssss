package com.mxyan.assetripper;

import android.content.Context;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Small helpers shared by the app. */
final class Util {
    static final Handler MAIN = new Handler(Looper.getMainLooper());

    private Util() {
    }

    static void runOnMain(Runnable r) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            r.run();
        } else {
            MAIN.post(r);
        }
    }

    static int dp(Context c, float value) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value,
                c.getResources().getDisplayMetrics()));
    }

    static String formatSize(long bytes) {
        if (bytes < 1024) {
            return bytes + " B";
        }
        String[] units = {"KB", "MB", "GB", "TB"};
        double v = bytes;
        int i = -1;
        do {
            v /= 1024;
            i++;
        } while (v >= 1024 && i < units.length - 1);
        return String.format(Locale.US, v >= 100 ? "%.0f %s" : "%.1f %s", v, units[i]);
    }

    /** Encodes a Java string as a JavaScript/JSON string literal. */
    static String jsString(String s) {
        if (s == null) {
            return "null";
        }
        StringBuilder b = new StringBuilder(s.length() + 16).append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"':
                    b.append("\\\"");
                    break;
                case '\\':
                    b.append("\\\\");
                    break;
                case '\n':
                    b.append("\\n");
                    break;
                case '\r':
                    b.append("\\r");
                    break;
                case '\t':
                    b.append("\\t");
                    break;
                default:
                    if (c < 0x20 || c == '<' || c == '>' || c == ' ' || c == ' ') {
                        b.append(String.format(Locale.US, "\\u%04x", (int) c));
                    } else {
                        b.append(c);
                    }
            }
        }
        return b.append('"').toString();
    }

    static boolean isSymlink(File f) {
        try {
            return Files.isSymbolicLink(f.toPath());
        } catch (Throwable t) {
            return false;
        }
    }

    /** Deletes a file or a folder tree. Never follows symbolic links. */
    static void deleteRecursive(File f) {
        if (f == null) {
            return;
        }
        if (f.isDirectory() && !isSymlink(f)) {
            File[] kids = f.listFiles();
            if (kids != null) {
                for (File k : kids) {
                    deleteRecursive(k);
                }
            }
        }
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    static long dirSize(File f) {
        if (f == null || !f.exists()) {
            return 0;
        }
        if (!f.isDirectory() || isSymlink(f)) {
            return f.length();
        }
        long total = 0;
        File[] kids = f.listFiles();
        if (kids != null) {
            for (File k : kids) {
                total += dirSize(k);
            }
        }
        return total;
    }

    interface Progress {
        void onBytes(long bytesSoFar);
    }

    static long copy(InputStream in, OutputStream out, Progress progress) throws IOException {
        byte[] buf = new byte[256 * 1024];
        long total = 0;
        long lastReport = 0;
        int n;
        while ((n = in.read(buf)) > 0) {
            out.write(buf, 0, n);
            total += n;
            if (progress != null && total - lastReport >= 1024 * 1024) {
                lastReport = total;
                progress.onBytes(total);
            }
        }
        if (progress != null) {
            progress.onBytes(total);
        }
        return total;
    }

    static String readText(File f) {
        try (InputStream in = new FileInputStream(f)) {
            return readAll(in);
        } catch (IOException e) {
            return "";
        }
    }

    static String readAll(InputStream in) throws IOException {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] buf = new byte[16 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) {
            bo.write(buf, 0, n);
        }
        return new String(bo.toByteArray(), StandardCharsets.UTF_8);
    }

    static void writeText(File f, String text) throws IOException {
        try (OutputStream out = new FileOutputStream(f)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        }
    }

    /** Copies one file to {@code dst}; returns true on success. Never throws. */
    static boolean copyFile(File src, File dst) {
        if (src == null || !src.isFile()) {
            return false;
        }
        try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dst)) {
            copy(in, out, null);
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    /** Last {@code maxBytes} of a text file. */
    static String readTail(File f, int maxBytes) {
        if (f == null || !f.isFile()) {
            return "";
        }
        try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
            long len = raf.length();
            long start = Math.max(0, len - maxBytes);
            raf.seek(start);
            byte[] buf = new byte[(int) (len - start)];
            raf.readFully(buf);
            String s = new String(buf, StandardCharsets.UTF_8);
            if (start > 0) {
                int nl = s.indexOf('\n');
                if (nl >= 0 && nl < s.length() - 1) {
                    s = s.substring(nl + 1);
                }
                s = "...\n" + s;
            }
            return s;
        } catch (IOException e) {
            return "";
        }
    }

    static String sanitizeFileName(String name) {
        if (name == null) {
            name = "";
        }
        int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (slash >= 0) {
            name = name.substring(slash + 1);
        }
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < name.length(); i++) {
            char c = name.charAt(i);
            if (c < 0x20 || "/\\:*?\"<>|".indexOf(c) >= 0) {
                b.append('_');
            } else {
                b.append(c);
            }
        }
        String s = b.toString().trim();
        while (s.startsWith(".")) {
            s = s.substring(1);
        }
        if (s.isEmpty()) {
            s = "download";
        }
        if (s.length() > 150) {
            s = s.substring(s.length() - 150);
        }
        return s;
    }

    /** Returns a file in {@code dir} named {@code name}, adding " (n)" if it already exists. */
    static File uniqueFile(File dir, String name) {
        File f = new File(dir, name);
        if (!f.exists()) {
            return f;
        }
        String base = name;
        String ext = "";
        int dot = name.lastIndexOf('.');
        if (dot > 0) {
            base = name.substring(0, dot);
            ext = name.substring(dot);
        }
        for (int i = 1; i < 10000; i++) {
            f = new File(dir, base + " (" + i + ")" + ext);
            if (!f.exists()) {
                return f;
            }
        }
        return new File(dir, base + "-" + System.currentTimeMillis() + ext);
    }

    static File primaryStorage() {
        return Environment.getExternalStorageDirectory();
    }

    static File assetDiggerFolder() {
        return new File(primaryStorage(), "AssetDigger");
    }

    static File defaultExportFolder() {
        return new File(assetDiggerFolder(), "Exports");
    }

    static File downloadFolder() {
        return new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "AssetDigger");
    }

    /** Internal storage and removable SD cards (their top-level folders). */
    static List<File> storageRoots(Context c) {
        List<File> roots = new ArrayList<>();
        File primary = primaryStorage();
        roots.add(primary);
        File[] dirs = c.getExternalFilesDirs(null);
        if (dirs != null) {
            for (File d : dirs) {
                if (d == null) {
                    continue;
                }
                String p = d.getAbsolutePath();
                int i = p.indexOf("/Android/data/");
                if (i > 0) {
                    File r = new File(p.substring(0, i));
                    if (!r.equals(primary) && !roots.contains(r)) {
                        roots.add(r);
                    }
                }
            }
        }
        return roots;
    }

    static String displayPath(String path) {
        if (path == null) {
            return "";
        }
        String prim = primaryStorage().getAbsolutePath();
        if (path.equals(prim)) {
            return "Internal storage";
        }
        if (path.startsWith(prim + "/")) {
            return "Internal storage/" + path.substring(prim.length() + 1);
        }
        return path;
    }
}
