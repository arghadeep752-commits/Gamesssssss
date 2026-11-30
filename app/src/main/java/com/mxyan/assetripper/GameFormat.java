package com.mxyan.assetripper;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipInputStream;

/**
 * The "game check": works out, before anything is exported, what kind of Unity build a game
 * is and where its original code files are. It reads folders (an unpacked installed game),
 * APK / XAPK / APKS / ZIP / OBB files, and APKs nested inside XAPK / APKS bundles.
 *
 * <ul>
 *   <li><b>Mono</b> ships {@code Assembly-CSharp.dll}: the real C# can be decompiled.</li>
 *   <li><b>IL2CPP</b> ships {@code libil2cpp.so} + {@code global-metadata.dat}: the C# was compiled
 *       to machine code; names and addresses can be recovered (method map), method bodies cannot.</li>
 * </ul>
 * Files are only ever read, never changed.
 */
final class GameFormat {

    enum Kind { MONO, IL2CPP, UNKNOWN }

    /** IL2CPP metadata magic, little endian (bytes AF 1B B1 FA). */
    static final int METADATA_MAGIC = 0xFAB11BAF;

    /** A file on disk, or an entry inside an archive (optionally inside an APK inside that archive). */
    static final class Item {
        /** Path as shown to the user / used inside exports, e.g. lib/arm64-v8a/libil2cpp.so */
        final String path;
        /** The file itself, or the archive that contains it. */
        final File file;
        /** Entry inside {@link #file}; null for a plain file. */
        final String entry;
        /** Entry inside the nested APK {@link #entry}; null when not nested. */
        final String inner;
        /** Size in bytes, or -1 when not known up front. */
        final long size;

        Item(String path, File file, String entry, String inner, long size) {
            this.path = path;
            this.file = file;
            this.entry = entry;
            this.inner = inner;
            this.size = size;
        }

        String name() {
            int s = path.lastIndexOf('/');
            return s < 0 ? path : path.substring(s + 1);
        }

        /** "arm64-v8a" for lib/arm64-v8a/libil2cpp.so, else "". */
        String abi() {
            String[] parts = path.split("/");
            for (int i = 0; i + 1 < parts.length; i++) {
                if (parts[i].equals("lib")) {
                    return parts[i + 1];
                }
            }
            return parts.length >= 2 ? parts[parts.length - 2] : "";
        }

        /** Where the bytes come from, for the README / checksum list. */
        String origin() {
            StringBuilder b = new StringBuilder(file.getAbsolutePath());
            if (entry != null) {
                b.append(" -> ").append(entry);
            }
            if (inner != null) {
                b.append(" -> ").append(inner);
            }
            return b.toString();
        }

        /** Opens the bytes for reading. The caller closes the stream. */
        InputStream open() throws IOException {
            if (entry == null) {
                return new FileInputStream(file);
            }
            final ZipFile z = new ZipFile(file);
            try {
                ZipEntry e = z.getEntry(entry);
                if (e == null) {
                    throw new FileNotFoundException(entry);
                }
                InputStream in = z.getInputStream(e);
                if (inner == null) {
                    return new FilterInputStream(in) {
                        @Override
                        public void close() throws IOException {
                            try {
                                super.close();
                            } finally {
                                z.close();
                            }
                        }
                    };
                }
                final ZipInputStream zin = new ZipInputStream(new BufferedInputStream(in, 1 << 16));
                ZipEntry ie;
                while ((ie = zin.getNextEntry()) != null) {
                    if (ie.getName().equals(inner)) {
                        return new FilterInputStream(zin) {
                            @Override
                            public void close() throws IOException {
                                try {
                                    zin.close();
                                } finally {
                                    z.close();
                                }
                            }
                        };
                    }
                }
                zin.close();
                throw new FileNotFoundException(inner);
            } catch (IOException | RuntimeException e) {
                try {
                    z.close();
                } catch (IOException ignored) {
                }
                throw e instanceof IOException ? (IOException) e : new IOException(e.toString());
            }
        }

        /** Copies the bytes to {@code dst} (written to a temp file first). */
        void copyTo(File dst) throws IOException {
            File tmp = new File(dst.getPath() + ".part");
            try (InputStream in = open(); OutputStream out = new FileOutputStream(tmp)) {
                Util.copy(in, out, null);
            } catch (IOException e) {
                //noinspection ResultOfMethodCallIgnored
                tmp.delete();
                throw e;
            }
            if (dst.exists() && !dst.delete()) {
                throw new IOException("Cannot replace " + dst);
            }
            if (!tmp.renameTo(dst)) {
                throw new IOException("Cannot write " + dst);
            }
        }

        /** Reads up to {@code n} bytes from the start. */
        byte[] head(int n) {
            byte[] buf = new byte[n];
            int got = 0;
            try (InputStream in = open()) {
                int r;
                while (got < n && (r = in.read(buf, got, n - got)) > 0) {
                    got += r;
                }
            } catch (IOException | RuntimeException ignored) {
            }
            if (got == n) {
                return buf;
            }
            byte[] out = new byte[got];
            System.arraycopy(buf, 0, out, 0, got);
            return out;
        }
    }

    static final class Result {
        final Kind kind;
        /** e.g. 2021.3.15f1 or 6000.0.85f1; "" when unknown. */
        final String unityVersion;
        /** libil2cpp.so for each ABI (or GameAssembly.dll on Windows builds). */
        final List<Item> nativeLibs;
        final Item metadata;
        /** IL2CPP metadata version (24, 27, 29, 31, ...), or -1. */
        final int metadataVersion;
        /** global-metadata.dat exists but is not plain IL2CPP metadata (encrypted / obfuscated). */
        final boolean metadataProtected;
        /** The code library is not a normal ELF/PE file (packed / encrypted). */
        final boolean libProtected;
        /** Mono: the game's managed assemblies (Assembly-CSharp.dll and its neighbours). */
        final List<Item> managed;
        /** Original package files: APK(s), XAPK/APKS, OBB. */
        final List<File> packages;
        /** Installed app package name, when the game came from "Installed games". */
        final String packageName;

        Result(Kind kind, String unityVersion, List<Item> nativeLibs, Item metadata, int metadataVersion,
                boolean metadataProtected, boolean libProtected, List<Item> managed, List<File> packages,
                String packageName) {
            this.kind = kind;
            this.unityVersion = unityVersion == null ? "" : unityVersion;
            this.nativeLibs = nativeLibs;
            this.metadata = metadata;
            this.metadataVersion = metadataVersion;
            this.metadataProtected = metadataProtected;
            this.libProtected = libProtected;
            this.managed = managed;
            this.packages = packages;
            this.packageName = packageName;
        }

        /** arm64-v8a first, then armeabi-v7a, x86_64, x86, anything else. */
        Item preferredLib() {
            for (String abi : new String[]{"arm64-v8a", "armeabi-v7a", "x86_64", "x86"}) {
                for (Item it : nativeLibs) {
                    if (abi.equals(it.abi())) {
                        return it;
                    }
                }
            }
            return nativeLibs.isEmpty() ? null : nativeLibs.get(0);
        }

        /** True when a method address map can be made (IL2CPP, both files present and readable). */
        boolean canMapMethods() {
            return kind == Kind.IL2CPP && preferredLib() != null && metadata != null && !metadataProtected
                    && !libProtected;
        }

        /** Why no method map can be made, in plain words; null when it can. */
        String mapProblem() {
            if (kind != Kind.IL2CPP) {
                return kind == Kind.MONO ? "This is a Mono game: its real C# source is exported, no map is needed."
                        : "No IL2CPP code was found in this game.";
            }
            if (metadata == null) {
                return "global-metadata.dat was not found in this game.";
            }
            if (preferredLib() == null) {
                return "libil2cpp.so was not found in this game.";
            }
            if (metadataProtected) {
                return "This game's global-metadata.dat is encrypted or obfuscated by its developer. "
                        + "Asset Digger does not break game protection, so no method map can be made.";
            }
            if (libProtected) {
                return "This game's libil2cpp.so is packed or encrypted by its developer. "
                        + "Asset Digger does not break game protection, so no method map can be made.";
            }
            return null;
        }

        boolean hasOriginalCode() {
            return !nativeLibs.isEmpty() || metadata != null || !managed.isEmpty() || !packages.isEmpty();
        }

        long originalCodeBytes() {
            long n = 0;
            for (Item it : nativeLibs) {
                n += Math.max(0, it.size);
            }
            if (metadata != null) {
                n += Math.max(0, metadata.size);
            }
            for (Item it : managed) {
                n += Math.max(0, it.size);
            }
            for (File f : packages) {
                n += f.length();
            }
            return n;
        }

        String abis() {
            StringBuilder b = new StringBuilder();
            for (Item it : nativeLibs) {
                String a = it.abi();
                if (!a.isEmpty() && b.indexOf(a) < 0) {
                    b.append(b.length() == 0 ? "" : ", ").append(a);
                }
            }
            return b.toString();
        }

        /** One line for the UI, e.g. "IL2CPP · Unity 6000.0.85f1 · arm64-v8a · metadata v31". */
        String summary() {
            StringBuilder b = new StringBuilder(label(kind));
            if (!unityVersion.isEmpty()) {
                b.append(" · Unity ").append(unityVersion);
            }
            if (kind == Kind.IL2CPP) {
                String a = abis();
                if (!a.isEmpty()) {
                    b.append(" · ").append(a);
                }
                if (metadataVersion > 0) {
                    b.append(" · metadata v").append(metadataVersion);
                }
                if (metadataProtected || libProtected) {
                    b.append(" · protected");
                }
            } else if (kind == Kind.MONO) {
                b.append(" · ").append(managed.size()).append(managed.size() == 1 ? " assembly" : " assemblies");
            }
            return b.toString();
        }
    }

    static final Result UNKNOWN_RESULT = new Result(Kind.UNKNOWN, "", new ArrayList<>(), null, -1, false, false,
            new ArrayList<>(), new ArrayList<>(), null);

    private static final Pattern UNITY_VERSION = Pattern.compile("(?<![0-9.])([0-9]{1,4}\\.[0-9]{1,2}\\.[0-9]{1,3}[abfpx][0-9]{1,3})");

    private GameFormat() {
    }

    /** Collects what a scan finds. */
    private static final class Scan {
        final List<Item> libs = new ArrayList<>();
        Item metadata;
        Item versionSource;
        /** Directory key ("container|dir/") of Assembly-CSharp.dll, when found. */
        String monoKey;
        final Map<String, List<Item>> dllsByDir = new LinkedHashMap<>();
        int visited;
    }

    /** Inspects a game path (folder or package file). Never throws. */
    static Result inspect(Context c, String path) {
        if (path == null) {
            return UNKNOWN_RESULT;
        }
        File f = new File(path);
        Scan s = new Scan();
        List<File> packages = new ArrayList<>();
        String pkg = null;
        try {
            if (f.isDirectory()) {
                scanDir(f, s);
                File staging = new File(c.getFilesDir(), "staging");
                if (staging.getAbsolutePath().equals(f.getParent())) {
                    pkg = f.getName();
                    packages.addAll(installedPackageFiles(c, pkg));
                }
            } else if (f.isFile()) {
                if (looksLikeZip(f)) {
                    scanZip(f, s);
                    packages.add(f);
                } else {
                    classify(f.getName(), new Item(f.getName(), f, null, null, f.length()), s, f.getAbsolutePath());
                }
            }
        } catch (RuntimeException ignored) {
            // a damaged file must never take the app down; report what was found so far
        }
        return build(s, packages, pkg);
    }

    private static Result build(Scan s, List<File> packages, String pkg) {
        List<Item> managed = new ArrayList<>();
        Kind kind;
        if (s.monoKey != null) {
            kind = Kind.MONO;
            List<Item> dlls = s.dllsByDir.get(s.monoKey);
            if (dlls != null) {
                managed.addAll(dlls);
            }
        } else if (!s.libs.isEmpty() || s.metadata != null) {
            kind = Kind.IL2CPP;
        } else {
            kind = Kind.UNKNOWN;
        }
        int metaVersion = -1;
        boolean metaProtected = false;
        if (s.metadata != null) {
            byte[] h = s.metadata.head(8);
            if (h.length == 8 && le32(h, 0) == METADATA_MAGIC) {
                metaVersion = le32(h, 4);
            } else {
                metaProtected = true;
            }
        }
        boolean libProtected = false;
        Result probe = new Result(kind, "", s.libs, s.metadata, metaVersion, metaProtected, false, managed,
                packages, pkg);
        Item lib = probe.preferredLib();
        if (kind == Kind.IL2CPP && lib != null) {
            byte[] h = lib.head(4);
            boolean elf = h.length == 4 && h[0] == 0x7F && h[1] == 'E' && h[2] == 'L' && h[3] == 'F';
            boolean pe = h.length >= 2 && h[0] == 'M' && h[1] == 'Z';
            libProtected = !elf && !pe;
        }
        String version = "";
        if (s.versionSource != null) {
            String head = new String(s.versionSource.head(4096), StandardCharsets.ISO_8859_1);
            Matcher m = UNITY_VERSION.matcher(head);
            if (m.find()) {
                version = m.group(1);
            }
        }
        return new Result(kind, version, s.libs, s.metadata, metaVersion, metaProtected, libProtected, managed,
                packages, pkg);
    }

    private static void scanDir(File root, Scan s) {
        ArrayDeque<File> stack = new ArrayDeque<>();
        stack.push(root);
        String base = root.getAbsolutePath();
        final int maxFiles = 80000;
        while (!stack.isEmpty() && s.visited < maxFiles) {
            File[] kids = stack.pop().listFiles();
            if (kids == null) {
                continue;
            }
            for (File k : kids) {
                if (++s.visited >= maxFiles) {
                    break;
                }
                if (k.isDirectory()) {
                    if (!Util.isSymlink(k)) {
                        stack.push(k);
                    }
                    continue;
                }
                String rel = k.getAbsolutePath().substring(base.length()).replace('\\', '/');
                if (rel.startsWith("/")) {
                    rel = rel.substring(1);
                }
                classify(rel, new Item(rel, k, null, null, k.length()), s, base);
            }
        }
    }

    private static void scanZip(File zf, Scan s) {
        List<String> nested = new ArrayList<>();
        try (ZipFile z = new ZipFile(zf)) {
            Enumeration<? extends ZipEntry> en = z.entries();
            while (en.hasMoreElements()) {
                ZipEntry e = en.nextElement();
                if (e.isDirectory()) {
                    continue;
                }
                String name = e.getName();
                if (unsafeName(name)) {
                    continue;
                }
                s.visited++;
                classify(name, new Item(name, zf, name, null, e.getSize()), s, zf.getAbsolutePath());
                if (name.toLowerCase(Locale.US).endsWith(".apk")) {
                    nested.add(name);
                }
            }
        } catch (IOException ignored) {
            return;
        }
        // XAPK / APKS: the game code usually sits in a split APK inside the bundle.
        for (String entry : nested) {
            scanNested(zf, entry, s);
        }
    }

    private static void scanNested(File zf, String entry, Scan s) {
        try (ZipFile z = new ZipFile(zf)) {
            ZipEntry e = z.getEntry(entry);
            if (e == null) {
                return;
            }
            try (ZipInputStream zin = new ZipInputStream(new BufferedInputStream(z.getInputStream(e), 1 << 16))) {
                ZipEntry ie;
                while ((ie = zin.getNextEntry()) != null) {
                    if (ie.isDirectory() || unsafeName(ie.getName())) {
                        continue;
                    }
                    String name = ie.getName();
                    s.visited++;
                    classify(entry + "/" + name, new Item(name, zf, entry, name, ie.getSize()), s,
                            zf.getAbsolutePath() + "|" + entry);
                }
            }
        } catch (IOException | RuntimeException ignored) {
            // an unreadable split is skipped; the rest of the bundle still counts
        }
    }

    private static boolean unsafeName(String name) {
        return name.startsWith("/") || name.contains("../") || name.contains("..\\");
    }

    /** Sorts one file into the scan by its name. {@code container} keeps archives apart. */
    private static void classify(String relPath, Item item, Scan s, String container) {
        String lower = relPath.toLowerCase(Locale.US);
        int slash = lower.lastIndexOf('/');
        String base = slash < 0 ? lower : lower.substring(slash + 1);
        String dirKey = container + "|" + (slash < 0 ? "" : lower.substring(0, slash + 1));
        switch (base) {
            case "assembly-csharp.dll":
                if (s.monoKey == null) {
                    s.monoKey = dirKey;
                }
                break;
            case "global-metadata.dat":
                if (s.metadata == null) {
                    s.metadata = item;
                }
                break;
            case "libil2cpp.so":
            case "gameassembly.dll":
                s.libs.add(item);
                break;
            case "globalgamemanagers":
            case "data.unity3d":
            case "maindata":
            case "unity default resources":
                if (s.versionSource == null || base.equals("globalgamemanagers")) {
                    s.versionSource = item;
                }
                break;
            default:
                break;
        }
        if (base.endsWith(".dll")) {
            List<Item> list = s.dllsByDir.get(dirKey);
            if (list == null) {
                list = new ArrayList<>();
                s.dllsByDir.put(dirKey, list);
            }
            if (list.size() < 2000) {
                list.add(item);
            }
        }
    }

    /** The installed game's own APK files (base + splits) and readable OBB files. */
    static List<File> installedPackageFiles(Context c, String pkg) {
        List<File> out = new ArrayList<>();
        try {
            ApplicationInfo ai = c.getPackageManager().getApplicationInfo(pkg, 0);
            if (ai.sourceDir != null) {
                out.add(new File(ai.sourceDir));
            }
            if (ai.splitSourceDirs != null) {
                for (String sp : ai.splitSourceDirs) {
                    out.add(new File(sp));
                }
            }
        } catch (PackageManager.NameNotFoundException | RuntimeException ignored) {
        }
        File obbDir = new File(Util.primaryStorage(), "Android/obb/" + pkg);
        File[] obbs = obbDir.listFiles((d, n) -> n.toLowerCase(Locale.US).endsWith(".obb"));
        if (obbs != null) {
            for (File o : obbs) {
                if (o.canRead()) {
                    out.add(o);
                }
            }
        }
        List<File> readable = new ArrayList<>();
        for (File f : out) {
            if (f.isFile() && f.canRead()) {
                readable.add(f);
            }
        }
        return readable;
    }

    private static boolean looksLikeZip(File f) {
        byte[] h = new byte[4];
        try (InputStream in = new FileInputStream(f)) {
            if (in.read(h) != 4) {
                return false;
            }
        } catch (IOException e) {
            return false;
        }
        return h[0] == 'P' && h[1] == 'K' && (h[2] == 3 || h[2] == 5 || h[2] == 7);
    }

    static int le32(byte[] b, int off) {
        return (b[off] & 0xFF) | (b[off + 1] & 0xFF) << 8 | (b[off + 2] & 0xFF) << 16 | (b[off + 3] & 0xFF) << 24;
    }

    /** Short human label for the README and UI. */
    static String label(Kind kind) {
        switch (kind) {
            case MONO:
                return "Mono";
            case IL2CPP:
                return "IL2CPP";
            default:
                return "Unknown";
        }
    }
}
