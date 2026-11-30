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
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.CRC32;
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

    /**
     * One file to add from anywhere: a file on disk, or an entry inside a game archive
     * (e.g. libil2cpp.so inside a split APK inside an XAPK). Read as a stream, never copied first.
     */
    interface Source {
        String zipPath();

        /** Size in bytes, or -1 if unknown. */
        long size();

        long time();

        InputStream open() throws IOException;
    }

    static Source fileSource(final File f, final String zipPath) {
        return new Source() {
            @Override
            public String zipPath() {
                return zipPath;
            }

            @Override
            public long size() {
                return f.length();
            }

            @Override
            public long time() {
                return f.lastModified();
            }

            @Override
            public InputStream open() throws IOException {
                return new FileInputStream(f);
            }
        };
    }

    static Source itemSource(final GameFormat.Item it, final String zipPath) {
        return new Source() {
            @Override
            public String zipPath() {
                return zipPath;
            }

            @Override
            public long size() {
                return it.size;
            }

            @Override
            public long time() {
                return it.file.lastModified();
            }

            @Override
            public InputStream open() throws IOException {
                return it.open();
            }
        };
    }

    // Big archives (APK, OBB, ...) are stored as-is: re-compressing them costs minutes on a phone.
    private static final Set<String> STORE = new HashSet<>(Arrays.asList(
            "apk", "xapk", "apks", "obb", "zip", "aab", "apkm"));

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
        return zip(parts, null, extras, null, null, out, progress);
    }

    static long sourcesSize(List<Source> sources) {
        long n = 0;
        if (sources != null) {
            for (Source s : sources) {
                n += Math.max(0, s.size());
            }
        }
        return n;
    }

    /**
     * Like {@link #zip(List, List, File, Progress)}, plus single-file {@code sources}. When
     * {@code checksumsPath} is set, a SHA-256 list of every source (paths relative to
     * {@code checksumsBase}) is written there, so copies can be checked against the originals.
     */
    static int zip(List<Part> parts, List<Source> sources, List<String[]> extras, String checksumsPath,
            String checksumsBase, File out, Progress progress) throws IOException {
        List<Item> items = collect(parts == null ? new ArrayList<>() : parts);
        List<Source> srcs = sources == null ? new ArrayList<>() : sources;
        long total = sourcesSize(srcs);
        for (Item it : items) {
            total += it.file.length();
        }
        final int fileCount = items.size() + srcs.size();
        Map<String, String> sums = new LinkedHashMap<>();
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
                            progress.onProgress(count, fileCount, done, total);
                        }
                    }
                }
                zos.closeEntry();
                count++;
                if (progress != null && (count % 50 == 0)) {
                    progress.onProgress(count, fileCount, done, total);
                }
            }
            for (Source s : srcs) {
                String ext = extension(s.zipPath());
                ZipEntry ze = new ZipEntry(s.zipPath());
                ze.setTime(s.time() > 0 ? s.time() : System.currentTimeMillis());
                if (STORE.contains(ext)) {
                    // STORED needs size + CRC before the data: one quick read to measure.
                    CRC32 crc = new CRC32();
                    long size = 0;
                    try (InputStream in = s.open()) {
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            crc.update(buf, 0, n);
                            size += n;
                        }
                    }
                    ze.setMethod(ZipEntry.STORED);
                    ze.setSize(size);
                    ze.setCompressedSize(size);
                    ze.setCrc(crc.getValue());
                } else {
                    zos.setLevel(COMPRESSED.contains(ext) ? Deflater.BEST_SPEED : 6);
                }
                zos.putNextEntry(ze);
                MessageDigest md = sha256();
                try (InputStream in = s.open()) {
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        zos.write(buf, 0, n);
                        if (md != null) {
                            md.update(buf, 0, n);
                        }
                        done += n;
                        if (progress != null && done - lastReport >= 2 * 1024 * 1024) {
                            lastReport = done;
                            progress.onProgress(count, fileCount, done, total);
                        }
                    }
                }
                zos.closeEntry();
                count++;
                if (md != null) {
                    sums.put(s.zipPath(), hex(md.digest()));
                }
            }
            if (checksumsPath != null && !sums.isEmpty()) {
                StringBuilder b = new StringBuilder();
                String prefix = checksumsBase == null || checksumsBase.isEmpty() ? "" : checksumsBase + "/";
                for (Map.Entry<String, String> e : sums.entrySet()) {
                    String rel = e.getKey().startsWith(prefix) ? e.getKey().substring(prefix.length()) : e.getKey();
                    b.append(e.getValue()).append("  ").append(rel).append('\n');
                }
                zos.setLevel(Deflater.DEFAULT_COMPRESSION);
                zos.putNextEntry(new ZipEntry(checksumsPath));
                zos.write(b.toString().getBytes(StandardCharsets.UTF_8));
                zos.closeEntry();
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
            progress.onProgress(fileCount, fileCount, total, total);
        }
        return fileCount;
    }

    private static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            return null;
        }
    }

    static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte x : b) {
            sb.append(String.format(Locale.US, "%02x", x & 0xFF));
        }
        return sb.toString();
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
