package com.mxyan.assetripper;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** Packs exported folders into one ZIP (with progress), e.g. a ready-to-open Unity project. */
final class ZipExporter {
    interface Progress {
        void onProgress(int filesDone, int filesTotal, long bytesDone, long bytesTotal);
    }

    /** A source folder and the path it gets inside the ZIP. */
    static final class Part {
        final File dir;
        final String prefix;

        Part(File dir, String prefix) {
            this.dir = dir;
            this.prefix = prefix;
        }
    }

    // Already-compressed data: store it fast instead of trying to compress it again.
    private static final Set<String> COMPRESSED = new HashSet<>(Arrays.asList(
            "png", "jpg", "jpeg", "webp", "ogg", "mp3", "m4a", "aac", "mp4", "webm", "mov", "zip", "gz",
            "7z", "rar", "bundle", "unity3d", "glb", "ktx", "ktx2", "astc", "dds", "fsb", "bank", "ttf", "otf"));

    private ZipExporter() {
    }

    private static final class Item {
        final File file;
        final String name;

        Item(File file, String name) {
            this.file = file;
            this.name = name;
        }
    }

    static long totalSize(List<Part> parts) {
        long total = 0;
        for (Item it : collect(parts)) {
            total += it.file.length();
        }
        return total;
    }

    private static List<Item> collect(List<Part> parts) {
        List<Item> items = new ArrayList<>();
        for (Part p : parts) {
            if (!p.dir.isDirectory()) {
                continue;
            }
            String base = p.dir.getAbsolutePath();
            ArrayDeque<File> stack = new ArrayDeque<>();
            stack.push(p.dir);
            while (!stack.isEmpty()) {
                File d = stack.pop();
                File[] kids = d.listFiles();
                if (kids == null) {
                    continue;
                }
                for (File k : kids) {
                    if (Util.isSymlink(k)) {
                        continue;
                    }
                    if (k.isDirectory()) {
                        stack.push(k);
                    } else {
                        String rel = k.getAbsolutePath().substring(base.length() + 1).replace('\\', '/');
                        String name = p.prefix.isEmpty() ? rel : p.prefix + "/" + rel;
                        items.add(new Item(k, name));
                    }
                }
            }
        }
        return items;
    }

    /**
     * Writes all files of {@code parts} into {@code out} (written to a temp file first).
     * Extra text files (README) are added from {@code extras} as name -> content pairs.
     */
    static int zip(List<Part> parts, List<String[]> extras, File out, Progress progress) throws IOException {
        List<Item> items = collect(parts);
        long total = 0;
        for (Item it : items) {
            total += it.file.length();
        }
        File parent = out.getParentFile();
        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) {
            throw new IOException("Cannot create " + parent);
        }
        File tmp = new File(out.getPath() + ".part");
        byte[] buf = new byte[256 * 1024];
        long done = 0;
        long lastReport = 0;
        int count = 0;
        try (ZipOutputStream zos = new ZipOutputStream(new BufferedOutputStream(new FileOutputStream(tmp), 256 * 1024))) {
            if (extras != null) {
                for (String[] e : extras) {
                    zos.setLevel(Deflater.DEFAULT_COMPRESSION);
                    zos.putNextEntry(new ZipEntry(e[0]));
                    zos.write(e[1].getBytes(StandardCharsets.UTF_8));
                    zos.closeEntry();
                }
            }
            for (Item it : items) {
                String ext = extension(it.file.getName());
                zos.setLevel(COMPRESSED.contains(ext) ? Deflater.BEST_SPEED : 6);
                ZipEntry ze = new ZipEntry(it.name);
                ze.setTime(it.file.lastModified());
                zos.putNextEntry(ze);
                try (InputStream in = new FileInputStream(it.file)) {
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        zos.write(buf, 0, n);
                        done += n;
                        if (progress != null && done - lastReport >= 2 * 1024 * 1024) {
                            lastReport = done;
                            progress.onProgress(count, items.size(), done, total);
                        }
                    }
                }
                zos.closeEntry();
                count++;
                if (progress != null && (count % 50 == 0)) {
                    progress.onProgress(count, items.size(), done, total);
                }
            }
        } catch (IOException e) {
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
            throw e;
        }
        if (out.exists() && !out.delete()) {
            throw new IOException("Cannot replace " + out);
        }
        if (!tmp.renameTo(out)) {
            throw new IOException("Cannot write " + out);
        }
        if (progress != null) {
            progress.onProgress(items.size(), items.size(), total, total);
        }
        return items.size();
    }

    static String extension(String name) {
        int dot = name.lastIndexOf('.');
        return dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.US);
    }

    static int countByExtension(File dir, String ext) {
        int n = 0;
        ArrayDeque<File> stack = new ArrayDeque<>();
        if (dir.isDirectory()) {
            stack.push(dir);
        }
        while (!stack.isEmpty()) {
            File[] kids = stack.pop().listFiles();
            if (kids == null) {
                continue;
            }
            for (File k : kids) {
                if (k.isDirectory()) {
                    stack.push(k);
                } else if (ext.equals(extension(k.getName()))) {
                    n++;
                }
            }
        }
        return n;
    }

    /** Reads "m_EditorVersion: 2019.4.40f1" from an exported Unity project. */
    static String unityVersion(File projectDir) {
        File f = new File(projectDir, "ProjectSettings/ProjectVersion.txt");
        for (String line : Util.readText(f).split("\n")) {
            line = line.trim();
            if (line.startsWith("m_EditorVersion:")) {
                return line.substring("m_EditorVersion:".length()).trim();
            }
        }
        return "";
    }

    static void writeAll(OutputStream os, String text) throws IOException {
        os.write(text.getBytes(StandardCharsets.UTF_8));
    }
}
