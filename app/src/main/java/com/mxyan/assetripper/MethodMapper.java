package com.mxyan.assetripper;

import android.content.Context;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Makes a method address map for an IL2CPP game with the bundled Il2CppDumper (MIT), the
 * same way the desktop tool does: dump.cs (every class / field / method with its RVA and file
 * offset), script.json + il2cpp.h (for IDA / Ghidra), stringliteral.json and DummyDll/
 * (the game's assemblies with all signatures, no code). Runs as a separate process, so a
 * crash or an out-of-memory kill never takes the app down. Only reads the game's files.
 *
 * <p>The last map is kept in app storage (one at a time) for the in-app method finder.
 */
final class MethodMapper {

    interface Listener {
        /** A line of tool output, or a status line. Any thread. */
        void onLine(String line);
    }

    /** A finished map. */
    static final class MapInfo {
        final File root;
        final File dir;
        final File lib;
        final File index;
        final String game;
        final String abi;
        final String unityVersion;
        final int metadataVersion;
        final int methods;
        final long created;
        final boolean complete;

        MapInfo(File root, Properties p) {
            this.root = root;
            this.dir = new File(root, "map");
            this.lib = new File(root, "in/libil2cpp.so");
            this.index = new File(root, "methods.tsv");
            this.game = p.getProperty("game", "Game");
            this.abi = p.getProperty("abi", "");
            this.unityVersion = p.getProperty("unity", "");
            this.metadataVersion = parseInt(p.getProperty("metadata"), -1);
            this.methods = parseInt(p.getProperty("methods"), 0);
            this.created = parseLong(p.getProperty("created"), 0);
            this.complete = "true".equals(p.getProperty("complete"));
        }

        boolean arm64() {
            return "arm64-v8a".equals(abi);
        }

        File dumpCs() {
            return new File(dir, "dump.cs");
        }
    }

    private MethodMapper() {
    }

    static File root(Context c) {
        return new File(c.getFilesDir(), "methodmap");
    }

    static File toolDir(Context c) {
        return new File(RuntimeInstaller.runtimeDir(c), "il2cppdumper");
    }

    static boolean installed(Context c) {
        File b = new File(toolDir(c), "Il2CppDumper");
        return b.isFile();
    }

    /** Identifies a game's code files, so a cached map is reused only for the same files. */
    static String keyFor(GameFormat.Result r) {
        GameFormat.Item lib = r.preferredLib();
        StringBuilder b = new StringBuilder();
        if (lib != null) {
            b.append(lib.origin()).append('|').append(lib.size).append('|').append(lib.file.lastModified());
        }
        if (r.metadata != null) {
            b.append('|').append(r.metadata.origin()).append('|').append(r.metadata.size);
        }
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            return ZipExporter.hex(md.digest(b.toString().getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            return Integer.toHexString(b.toString().hashCode());
        }
    }

    /** The kept map, if any (whichever game it belongs to). */
    static MapInfo last(Context c) {
        File root = root(c);
        Properties p = readInfo(root);
        if (p == null) {
            return null;
        }
        MapInfo m = new MapInfo(root, p);
        return m.dumpCs().isFile() && m.index.isFile() ? m : null;
    }

    /** The kept map if it was made from exactly these game files. */
    static MapInfo cached(Context c, GameFormat.Result r) {
        File root = root(c);
        Properties p = readInfo(root);
        if (p == null || !keyFor(r).equals(p.getProperty("key"))) {
            return null;
        }
        MapInfo m = new MapInfo(root, p);
        return m.complete && m.dumpCs().isFile() && m.index.isFile() && m.lib.isFile() ? m : null;
    }

    /**
     * Runs Il2CppDumper on the game's libil2cpp.so + global-metadata.dat. Blocking: call from a
     * worker thread. Throws with a plain-language message when no map can be made.
     */
    static MapInfo make(Context c, GameFormat.Result r, String game, Listener l, AtomicBoolean cancel)
            throws IOException {
        String problem = r.mapProblem();
        if (problem != null) {
            throw new IOException(problem);
        }
        if (!installed(c)) {
            throw new IOException("The method map tool is missing. Restart the engine once (More -> Restart engine) "
                    + "so the new runtime is unpacked, then try again.");
        }
        GameFormat.Item lib = r.preferredLib();
        File root = root(c);
        Util.deleteRecursive(root);
        File in = new File(root, "in");
        File out = new File(root, "map");
        if (!in.mkdirs() || !out.mkdirs()) {
            throw new IOException("Cannot create " + root);
        }
        long need = Math.max(0, lib.size) * 4 + Math.max(0, r.metadata.size) * 6 + 64L * 1024 * 1024;
        long free = c.getFilesDir().getUsableSpace();
        if (free < need) {
            Util.deleteRecursive(root);
            throw new IOException("Not enough free space for the method map: needs about " + Util.formatSize(need)
                    + ", " + Util.formatSize(free) + " free.");
        }

        l.onLine("Copying " + lib.path + " and global-metadata.dat (read-only)…");
        File libCopy = new File(in, "libil2cpp.so");
        File metaCopy = new File(in, "global-metadata.dat");
        lib.copyTo(libCopy);
        r.metadata.copyTo(metaCopy);
        checkMagic(libCopy, metaCopy);

        File rt = RuntimeInstaller.runtimeDir(c);
        File tool = new File(toolDir(c), "Il2CppDumper");
        //noinspection ResultOfMethodCallIgnored
        tool.setExecutable(true, true);
        List<String> cmd = new ArrayList<>();
        cmd.add(tool.getAbsolutePath());
        cmd.add(libCopy.getAbsolutePath());
        cmd.add(metaCopy.getAbsolutePath());
        cmd.add(out.getAbsolutePath() + File.separator);
        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.directory(rt); // the ELF interpreter path is relative: lib/ld-linux-aarch64.so.1
        pb.redirectErrorStream(true);
        pb.redirectInput(new File("/dev/null")); // the tool never waits for keyboard input
        Map<String, String> env = pb.environment();
        env.clear();
        ServerController.putRuntimeEnv(c, env, ServerController.heapLimitBytes(c, 0.6));

        File logFile = new File(root, "il2cppdumper.log");
        StringBuilder tail = new StringBuilder();
        l.onLine("Starting Il2CppDumper…");
        Process p = pb.start();
        try (BufferedReader rd = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8));
                Writer log = new BufferedWriter(new OutputStreamWriter(new FileOutputStream(logFile), StandardCharsets.UTF_8))) {
            Thread killer = new Thread(() -> {
                while (p.isAlive()) {
                    if (cancel != null && cancel.get()) {
                        p.destroyForcibly();
                        return;
                    }
                    try {
                        Thread.sleep(300);
                    } catch (InterruptedException e) {
                        return;
                    }
                }
            }, "methodmap-cancel");
            killer.setDaemon(true);
            killer.start();
            String line;
            while ((line = rd.readLine()) != null) {
                log.write(line);
                log.write('\n');
                if (tail.length() > 6000) {
                    tail.delete(0, tail.length() - 4000);
                }
                tail.append(line).append('\n');
                String t = line.trim();
                if (!t.isEmpty()) {
                    l.onLine(t);
                }
            }
        }
        int code;
        try {
            if (!p.waitFor(60, TimeUnit.SECONDS)) {
                p.destroyForcibly();
            }
            code = p.exitValue();
        } catch (InterruptedException e) {
            p.destroyForcibly();
            throw new IOException("Interrupted");
        }
        if (cancel != null && cancel.get()) {
            Util.deleteRecursive(root);
            throw new IOException("Cancelled.");
        }
        File dump = new File(out, "dump.cs");
        if (!dump.isFile() || dump.length() < 64) {
            String why = code != 0 ? " (" + ServerController.describeExit(code) + ")" : "";
            throw new IOException("Il2CppDumper could not read this game's code" + why + ".\n\n"
                    + lastLines(tail.toString(), 8).trim());
        }

        l.onLine("Indexing methods for search…");
        int methods = buildIndex(dump, new File(root, "methods.tsv"));
        boolean complete = new File(out, "script.json").isFile() && new File(out, "il2cpp.h").isFile()
                && new File(out, "DummyDll").isDirectory();
        Properties info = new Properties();
        info.setProperty("key", keyFor(r));
        info.setProperty("game", game == null ? "Game" : game);
        info.setProperty("abi", lib.abi());
        info.setProperty("lib", lib.path);
        info.setProperty("unity", r.unityVersion);
        info.setProperty("metadata", String.valueOf(r.metadataVersion));
        info.setProperty("methods", String.valueOf(methods));
        info.setProperty("created", String.valueOf(System.currentTimeMillis()));
        info.setProperty("complete", String.valueOf(complete));
        writeInfo(root, info);
        l.onLine("Done. " + String.format(Locale.US, "%,d", methods) + " methods mapped.");
        return new MapInfo(root, info);
    }

    /** One match from the method finder. */
    static final class Hit {
        final String type;   // declaring class, e.g. PlayerController
        final String member; // the method/field signature line
        final String rva;    // "0x12AB34" or "-1"
        final String offset; // file offset in libil2cpp.so, "0x..." or "-1"

        Hit(String type, String member, String rva, String offset) {
            this.type = type;
            this.member = member;
            this.rva = rva;
            this.offset = offset;
        }

        boolean hasAddress() {
            return rva != null && rva.startsWith("0x");
        }
    }

    /**
     * Turns dump.cs into a tab-separated index (type, method, RVA, offset) so the finder can
     * search without re-reading the whole dump. Returns the number of addressable methods.
     */
    private static int buildIndex(File dumpCs, File index) throws IOException {
        int methods = 0;
        String currentType = "";
        try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(dumpCs), StandardCharsets.UTF_8));
                Writer w = new BufferedWriter(new OutputStreamWriter(new FileOutputStream(index), StandardCharsets.UTF_8))) {
            String line;
            String pendingRva = null;
            String pendingOffset = null;
            while ((line = r.readLine()) != null) {
                String t = line.trim();
                if (t.startsWith("public ") || t.startsWith("internal ") || t.startsWith("private ")
                        || t.startsWith("protected ") || t.startsWith("sealed ") || t.startsWith("abstract ")
                        || t.startsWith("static ")) {
                    int tdi = t.indexOf(" // TypeDefIndex:");
                    if (tdi > 0) {
                        currentType = typeNameFrom(t.substring(0, tdi));
                        continue;
                    }
                }
                if (t.startsWith("// RVA:")) {
                    pendingRva = field(t, "RVA:");
                    pendingOffset = field(t, "Offset:");
                    continue;
                }
                if (pendingRva != null) {
                    // The line after an "// RVA:" comment is the method signature.
                    if (!t.isEmpty() && !t.startsWith("//") && !t.startsWith("[")) {
                        String member = t.endsWith("{ }") ? t.substring(0, t.length() - 3).trim() : t;
                        if (member.endsWith("{") ) {
                            member = member.substring(0, member.length() - 1).trim();
                        }
                        w.write(currentType);
                        w.write('\t');
                        w.write(member);
                        w.write('\t');
                        w.write(pendingRva == null ? "-1" : pendingRva);
                        w.write('\t');
                        w.write(pendingOffset == null ? "-1" : pendingOffset);
                        w.write('\n');
                        if (pendingRva.startsWith("0x")) {
                            methods++;
                        }
                        pendingRva = null;
                        pendingOffset = null;
                    } else if (t.startsWith("[")) {
                        // attribute line between the RVA comment and the signature; keep waiting
                    } else {
                        pendingRva = null;
                        pendingOffset = null;
                    }
                }
            }
        }
        return methods;
    }

    /** Searches the index for methods/types whose text contains every space-separated term. */
    static List<Hit> search(File index, String query, int limit) {
        List<Hit> out = new ArrayList<>();
        if (index == null || !index.isFile() || query == null) {
            return out;
        }
        String[] terms = query.toLowerCase(Locale.US).trim().split("\\s+");
        if (terms.length == 0 || (terms.length == 1 && terms[0].isEmpty())) {
            return out;
        }
        try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(index), StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null && out.size() < limit) {
                String hay = line.toLowerCase(Locale.US);
                boolean all = true;
                for (String term : terms) {
                    if (!term.isEmpty() && !hay.contains(term)) {
                        all = false;
                        break;
                    }
                }
                if (!all) {
                    continue;
                }
                String[] parts = line.split("\t", -1);
                if (parts.length >= 4) {
                    out.add(new Hit(parts[0], parts[1], parts[2], parts[3]));
                }
            }
        } catch (IOException ignored) {
        }
        return out;
    }

    private static String typeNameFrom(String decl) {
        for (String kw : new String[]{" class ", " struct ", " interface ", " enum "}) {
            int i = decl.indexOf(kw);
            if (i >= 0) {
                String rest = decl.substring(i + kw.length()).trim();
                int sp = indexOfAny(rest, " :<");
                return sp < 0 ? rest : rest.substring(0, sp);
            }
        }
        return decl.trim();
    }

    private static int indexOfAny(String s, String chars) {
        int best = -1;
        for (int i = 0; i < chars.length(); i++) {
            int k = s.indexOf(chars.charAt(i));
            if (k >= 0 && (best < 0 || k < best)) {
                best = k;
            }
        }
        return best;
    }

    private static String field(String line, String name) {
        int i = line.indexOf(name);
        if (i < 0) {
            return null;
        }
        int start = i + name.length();
        while (start < line.length() && line.charAt(start) == ' ') {
            start++;
        }
        int end = start;
        while (end < line.length() && line.charAt(end) != ' ') {
            end++;
        }
        return start < end ? line.substring(start, end) : null;
    }

    private static void checkMagic(File lib, File meta) throws IOException {
        byte[] lh = head(lib, 4);
        boolean elf = lh.length == 4 && lh[0] == 0x7F && lh[1] == 'E' && lh[2] == 'L' && lh[3] == 'F';
        boolean pe = lh.length >= 2 && lh[0] == 'M' && lh[1] == 'Z';
        if (!elf && !pe) {
            throw new IOException("This game's libil2cpp.so is packed or encrypted by its developer, so its code "
                    + "cannot be read. Asset Digger does not break game protection.");
        }
        byte[] mh = head(meta, 4);
        if (!(mh.length == 4 && GameFormat.le32(mh, 0) == GameFormat.METADATA_MAGIC)) {
            throw new IOException("This game's global-metadata.dat is encrypted or obfuscated by its developer, so "
                    + "its code cannot be read. Asset Digger does not break game protection.");
        }
    }

    private static byte[] head(File f, int n) {
        byte[] buf = new byte[n];
        int got = 0;
        try (InputStream in = new FileInputStream(f)) {
            int r;
            while (got < n && (r = in.read(buf, got, n - got)) > 0) {
                got += r;
            }
        } catch (IOException ignored) {
        }
        if (got == n) {
            return buf;
        }
        byte[] out = new byte[got];
        System.arraycopy(buf, 0, out, 0, got);
        return out;
    }

    static String describeCreated(long millis) {
        return new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(new Date(millis));
    }

    private static Properties readInfo(File root) {
        File f = new File(root, "info.properties");
        if (!f.isFile()) {
            return null;
        }
        Properties p = new Properties();
        try (InputStream in = new FileInputStream(f)) {
            p.load(in);
            return p;
        } catch (IOException e) {
            return null;
        }
    }

    private static void writeInfo(File root, Properties p) throws IOException {
        try (FileOutputStream out = new FileOutputStream(new File(root, "info.properties"))) {
            p.store(out, "Asset Digger method map");
        }
    }

    private static String lastLines(String text, int n) {
        String[] lines = text.split("\n");
        StringBuilder b = new StringBuilder();
        for (int i = Math.max(0, lines.length - n); i < lines.length; i++) {
            b.append(lines[i]).append('\n');
        }
        return b.toString();
    }

    private static int parseInt(String s, int def) {
        try {
            return s == null ? def : Integer.parseInt(s.trim());
        } catch (NumberFormatException e) {
            return def;
        }
    }

    private static long parseLong(String s, long def) {
        try {
            return s == null ? def : Long.parseLong(s.trim());
        } catch (NumberFormatException e) {
            return def;
        }
    }
}