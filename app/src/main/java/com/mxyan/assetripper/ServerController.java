package com.mxyan.assetripper;

import android.app.ActivityManager;
import android.content.Context;
import android.os.SystemClock;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.Proxy;
import java.net.ServerSocket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Owns the AssetRipper server process: installs the runtime, starts the program with the
 * environment it needs on Android, watches it, keeps its console output, and stops it.
 */
final class ServerController {
    enum State { IDLE, INSTALLING, STARTING, RUNNING, STOPPING, FAILED }

    interface Listener {
        /** Always called on the main thread. */
        void onServerState(State state, String detail);
    }

    private static final int MAX_LOG_LINES = 4000;
    private static ServerController instance;

    private final Context app;
    private final List<Listener> listeners = new CopyOnWriteArrayList<>();
    private final ArrayDeque<String> logLines = new ArrayDeque<>();
    private volatile State state = State.IDLE;
    private volatile String detail = "";
    private volatile int port;
    private volatile Process process;
    private volatile boolean stopRequested;
    private volatile String lastLine = "";
    private volatile int installPermille = -1;
    private OutputStream logFile;
    private Thread worker;
    private volatile EngineProxy proxy;
    private volatile String token;
    private volatile boolean proxyMode;

    static synchronized ServerController get(Context c) {
        if (instance == null) {
            instance = new ServerController(c.getApplicationContext());
        }
        return instance;
    }

    private ServerController(Context app) {
        this.app = app;
    }

    State getState() {
        return state;
    }

    String getDetail() {
        return detail;
    }

    int getPort() {
        return port;
    }

    String baseUrl() {
        return "http://127.0.0.1:" + port + "/";
    }

    boolean isRunning() {
        return state == State.RUNNING;
    }

    String lastLogLine() {
        return lastLine;
    }

    /** First-launch unpack progress in 0..1000, or -1 when unknown. */
    int installProgress() {
        return installPermille;
    }

    File logsDir() {
        File d = new File(app.getFilesDir(), "logs");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    File consoleLogFile() {
        return new File(logsDir(), "console.log");
    }

    File assetRipperLogFile() {
        return new File(logsDir(), "AssetRipper.log");
    }

    void addListener(Listener l) {
        listeners.add(l);
    }

    void removeListener(Listener l) {
        listeners.remove(l);
    }

    synchronized String logSnapshot() {
        StringBuilder b = new StringBuilder();
        for (String s : logLines) {
            b.append(s).append('\n');
        }
        return b.toString();
    }

    synchronized void log(String line) {
        if (line == null) {
            return;
        }
        logLines.addLast(line);
        while (logLines.size() > MAX_LOG_LINES) {
            logLines.removeFirst();
        }
        String trimmed = line.trim();
        if (!trimmed.isEmpty()) {
            lastLine = trimmed;
        }
        if (logFile != null) {
            try {
                logFile.write((line + "\n").getBytes(StandardCharsets.UTF_8));
            } catch (IOException ignored) {
            }
        }
    }

    private void setState(State s, String d) {
        state = s;
        detail = d == null ? "" : d;
        final State fs = s;
        final String fd = detail;
        Util.runOnMain(() -> {
            for (Listener l : listeners) {
                l.onServerState(fs, fd);
            }
        });
    }

    /** Starts the server in the background unless it is already starting or running. */
    synchronized void start() {
        if (state == State.INSTALLING || state == State.STARTING || state == State.RUNNING
                || state == State.STOPPING) {
            setState(state, detail); // re-broadcast for new listeners
            return;
        }
        stopRequested = false;
        worker = new Thread(this::runServer, "assetripper-server");
        worker.start();
    }

    /** Stops the server (asynchronously). */
    void stop() {
        stopRequested = true;
        final Process p = process;
        if (p == null) {
            if (state != State.INSTALLING && state != State.STARTING) {
                setState(State.IDLE, "Stopped");
            }
            return;
        }
        setState(State.STOPPING, "Stopping the engine…");
        new Thread(() -> {
            try {
                p.destroy(); // SIGTERM: lets AssetRipper shut down cleanly
                long deadline = SystemClock.elapsedRealtime() + 4000;
                while (p.isAlive() && SystemClock.elapsedRealtime() < deadline) {
                    SystemClock.sleep(100);
                }
                if (p.isAlive()) {
                    p.destroyForcibly();
                }
            } catch (Throwable ignored) {
            }
            stopProxy();
            killStrayProcesses();
        }, "assetripper-stop").start();
    }

    /** Stops the server, waits for it to exit, then starts it again. */
    void restart() {
        new Thread(() -> {
            stop();
            long deadline = SystemClock.elapsedRealtime() + 8000;
            while (process != null && SystemClock.elapsedRealtime() < deadline) {
                SystemClock.sleep(100);
            }
            Thread w = worker;
            if (w != null) {
                try {
                    w.join(120_000); // also covers a first-launch unpack that is still running
                } catch (InterruptedException ignored) {
                }
            }
            synchronized (ServerController.this) {
                if (state == State.STOPPING) {
                    state = State.IDLE;
                }
            }
            start();
        }, "assetripper-restart").start();
    }

    private void openLogFile() {
        closeLogFile();
        File f = consoleLogFile();
        File old = new File(logsDir(), "console.previous.log");
        if (f.exists()) {
            //noinspection ResultOfMethodCallIgnored
            old.delete();
            //noinspection ResultOfMethodCallIgnored
            f.renameTo(old);
        }
        try {
            logFile = new FileOutputStream(f, false);
        } catch (IOException e) {
            logFile = null;
        }
    }

    private synchronized void closeLogFile() {
        if (logFile != null) {
            try {
                logFile.close();
            } catch (IOException ignored) {
            }
            logFile = null;
        }
    }

    private void runServer() {
        try {
            synchronized (this) {
                logLines.clear();
                openLogFile();
            }
            log("Asset Digger " + BuildInfo.versionName(app) + " on Android "
                    + android.os.Build.VERSION.RELEASE + " (API " + android.os.Build.VERSION.SDK_INT + "), "
                    + android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL);
            killStrayProcesses();

            if (!RuntimeInstaller.isInstalled(app)) {
                setState(State.INSTALLING, "Unpacking the engine (first launch only)…");
                RuntimeInstaller.ensureInstalled(app, (done, total) -> {
                    installPermille = total > 0 ? (int) Math.min(1000, done * 1000 / total) : -1;
                    String pct = total > 0 ? String.format(Locale.US, "%d%%", Math.min(100, done * 100 / total)) : Util.formatSize(done);
                    setState(State.INSTALLING, "Unpacking the engine (first launch only)… " + pct);
                });
                installPermille = -1;
                log("Runtime unpacked.");
            }
            if (stopRequested) {
                setState(State.IDLE, "Stopped");
                return;
            }
            setState(State.STARTING, "Starting the engine…");

            File rt = RuntimeInstaller.runtimeDir(app);
            File lib = new File(rt, "lib");
            File home = new File(app.getFilesDir(), "home");
            File tmp = new File(app.getCacheDir(), "tmp");
            Util.deleteRecursive(new File(rt, "temp")); // AssetRipper's own scratch folder
            Util.deleteRecursive(tmp);
            //noinspection ResultOfMethodCallIgnored
            home.mkdirs();
            //noinspection ResultOfMethodCallIgnored
            tmp.mkdirs();
            File arLog = assetRipperLogFile();
            //noinspection ResultOfMethodCallIgnored
            arLog.delete();

            File socket = new File(app.getFilesDir(), "engine.sock");
            //noinspection ResultOfMethodCallIgnored
            socket.delete();
            token = newToken();
            long heap = heapLimitBytes(app, 0.75);

            // Preferred: the engine listens on a Unix socket inside our private storage (no other
            // app can reach it), and a token-gated loopback proxy bridges the WebView to it. If the
            // socket does not come up, fall back to a plain loopback TCP port (still works, just not
            // isolated from other apps on the phone).
            Process proc = null;
            Thread reader = null;
            boolean ready = false;
            for (int attempt = 0; attempt < 2 && !stopRequested && !ready; attempt++) {
                boolean useSocket = attempt == 0;
                stopProxy();
                int enginePort = pickPort();
                List<String> cmd = new ArrayList<>();
                cmd.add(new File(rt, RuntimeInstaller.BINARY).getAbsolutePath());
                cmd.add("--port");
                cmd.add(String.valueOf(enginePort));
                cmd.add("--log-path");
                cmd.add(arLog.getAbsolutePath());
                // Note: no --headless. In headless mode AssetRipper would empty a non-empty
                // export folder without asking. Without it, it refuses (there is no desktop
                // dialog to ask), and the app steers users to a fresh subfolder instead.

                ProcessBuilder pb = new ProcessBuilder(cmd);
                pb.directory(rt); // the ELF interpreter path is relative: lib/ld-linux-aarch64.so.1
                pb.redirectErrorStream(true);
                Map<String, String> env = pb.environment();
                env.clear();
                putRuntimeEnv(app, env, heap);
                if (useSocket) {
                    // ASP.NET Core Kestrel binds only this endpoint (no TCP port) when it is set.
                    env.put("Kestrel__Endpoints__Private__Url", "http://unix:" + socket.getAbsolutePath());
                }

                log(useSocket ? "Starting the engine on a private socket…" : "Starting the engine on a local port…");
                log("GC heap limit: " + Util.formatSize(heap));
                proc = pb.start();
                process = proc;
                reader = new Thread(pumpTask(proc.getInputStream()), "assetripper-console");
                reader.start();

                if (useSocket) {
                    EngineProxy p = EngineProxy.forUnixSocket(token, socket.getAbsolutePath());
                    try {
                        int proxyPort = p.start();
                        proxy = p;
                        proxyMode = true;
                        port = proxyPort;
                    } catch (IOException e) {
                        log("Could not start the local proxy: " + e);
                        proxyMode = false;
                        port = enginePort;
                    }
                } else {
                    proxyMode = false;
                    port = enginePort;
                }

                long deadline = SystemClock.elapsedRealtime() + 180_000;
                while (!stopRequested && SystemClock.elapsedRealtime() < deadline) {
                    if (!proc.isAlive()) {
                        break;
                    }
                    if (probe()) {
                        ready = true;
                        break;
                    }
                    SystemClock.sleep(400);
                }
                if (ready) {
                    break;
                }
                if (useSocket && proc.isAlive() && !stopRequested) {
                    // The socket did not answer; retry once on a plain TCP port.
                    log("The private socket did not answer; retrying on a local port.");
                    stopProxy();
                    proc.destroyForcibly();
                    proc.waitFor();
                    process = null;
                }
            }

            if (ready) {
                log("AssetRipper is ready" + (proxyMode ? " (private socket)" : "") + " at " + baseUrl());
                setState(State.RUNNING, baseUrl());
            } else if (proc != null && proc.isAlive() && !stopRequested) {
                log("AssetRipper did not answer within 3 minutes; stopping it.");
                proc.destroyForcibly();
            }
            if (proc == null) {
                setState(State.FAILED, "The engine could not be started.");
                return;
            }

            int code = proc.waitFor();
            try {
                if (reader != null) {
                    reader.join(2000);
                }
            } catch (InterruptedException ignored) {
            }
            process = null;
            stopProxy();
            log("AssetRipper exited: " + describeExit(code));
            if (stopRequested) {
                setState(State.IDLE, "Stopped");
            } else {
                setState(State.FAILED, "The engine stopped unexpectedly: " + describeExit(code));
            }
        } catch (Throwable t) {
            process = null;
            log("Error: " + t);
            setState(State.FAILED, String.valueOf(t.getMessage() != null ? t.getMessage() : t));
        } finally {
            closeLogFile();
        }
    }

    private void pump(InputStream in) {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null) {
                log(line);
            }
        } catch (IOException ignored) {
        }
    }

    /**
     * The environment that every bundled program (the engine and Il2CppDumper) needs on Android:
     * a writable HOME/TMPDIR, the bundled glibc on LD_LIBRARY_PATH, the SIGSYS guard preloaded,
     * and the .NET tuning that keeps NativeAOT happy without a desktop. Shared so the engine and
     * the method-map tool run in exactly the same way.
     */
    static void putRuntimeEnv(Context app, Map<String, String> env, long heapBytes) {
        File rt = RuntimeInstaller.runtimeDir(app);
        File lib = new File(rt, "lib");
        File home = new File(app.getFilesDir(), "home");
        File tmp = new File(app.getCacheDir(), "tmp");
        //noinspection ResultOfMethodCallIgnored
        home.mkdirs();
        //noinspection ResultOfMethodCallIgnored
        tmp.mkdirs();
        env.put("PATH", "/system/bin:/system/xbin");
        env.put("HOME", home.getAbsolutePath());
        env.put("TMPDIR", tmp.getAbsolutePath());
        env.put("XDG_CONFIG_HOME", new File(home, ".config").getAbsolutePath());
        env.put("XDG_DATA_HOME", new File(home, ".local/share").getAbsolutePath());
        env.put("XDG_CACHE_HOME", tmp.getAbsolutePath());
        env.put("LANG", "C.UTF-8");
        env.put("LC_ALL", "C.UTF-8");
        env.put("LD_LIBRARY_PATH", lib.getAbsolutePath());
        File guard = new File(lib, "libsigsys_guard.so");
        if (guard.isFile()) {
            env.put("LD_PRELOAD", guard.getAbsolutePath());
        }
        env.put("GLIBC_TUNABLES", "glibc.pthread.rseq=0");
        env.put("DOTNET_SYSTEM_GLOBALIZATION_INVARIANT", "1");
        env.put("DOTNET_SYSTEM_GLOBALIZATION_PREDEFINED_CULTURES_ONLY", "0");
        env.put("DOTNET_gcServer", "0");
        env.put("DOTNET_GCHeapHardLimit", Long.toHexString(heapBytes));
        env.put("DOTNET_EnableDiagnostics", "0");
    }

    static long heapLimitBytes(Context app, double fraction) {
        long total = 0;
        try {
            ActivityManager am = (ActivityManager) app.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            total = mi.totalMem;
        } catch (Throwable ignored) {
        }
        if (total <= 0) {
            total = 3L * 1024 * 1024 * 1024;
        }
        long limit = (long) (total * fraction);
        return Math.max(limit, 768L * 1024 * 1024);
    }

    static String describeExit(int code) {
        if (code > 128 && code < 160) {
            int sig = code - 128;
            switch (sig) {
                case 4:
                    return "illegal instruction (SIGILL)";
                case 6:
                    return "aborted (SIGABRT)";
                case 7:
                    return "bus error (SIGBUS)";
                case 9:
                    return "killed (SIGKILL) - usually Android ran out of memory or closed a background process";
                case 11:
                    return "crashed (SIGSEGV)";
                case 15:
                    return "terminated (SIGTERM)";
                case 31:
                    return "blocked system call (SIGSYS)";
                default:
                    return "signal " + sig;
            }
        }
        return "exit code " + code;
    }

    private static int pickPort() {
        try (ServerSocket s = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            s.setReuseAddress(true);
            return s.getLocalPort();
        } catch (IOException e) {
            return 47800 + (int) (Math.random() * 100);
        }
    }

    private boolean probe() {
        HttpURLConnection c = null;
        try {
            c = openConnection(baseUrl());
            c.setConnectTimeout(1000);
            c.setReadTimeout(5000);
            c.setInstanceFollowRedirects(false);
            int code = c.getResponseCode();
            return code >= 200 && code < 500;
        } catch (IOException e) {
            return false;
        } finally {
            if (c != null) {
                c.disconnect();
            }
        }
    }

    /** True when the engine is reached through the private, token-gated proxy. */
    boolean isProxied() {
        return proxyMode;
    }

    /**
     * Opens an HttpURLConnection to the engine, carrying this session's token when the engine is
     * behind the private proxy (so the proxy lets the request through). Use for every app-side
     * call to the engine.
     */
    HttpURLConnection openConnection(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection(Proxy.NO_PROXY);
        String t = token;
        if (proxyMode && t != null) {
            c.setRequestProperty(EngineProxy.headerName(), t);
        }
        return c;
    }

    /** The per-session secret, or null before the engine starts. */
    String token() {
        return token;
    }

    private Runnable pumpTask(InputStream in) {
        return () -> pump(in);
    }

    private static String newToken() {
        byte[] b = new byte[24];
        new java.security.SecureRandom().nextBytes(b);
        StringBuilder s = new StringBuilder(b.length * 2);
        for (byte x : b) {
            s.append(Character.forDigit((x >> 4) & 0xF, 16)).append(Character.forDigit(x & 0xF, 16));
        }
        return s.toString();
    }

    private void stopProxy() {
        EngineProxy p = proxy;
        proxy = null;
        proxyMode = false;
        if (p != null) {
            p.stop();
        }
    }

    /** Kills AssetRipper processes left over from an earlier session of this app. */
    void killStrayProcesses() {
        int me = android.os.Process.myPid();
        File[] procs = new File("/proc").listFiles();
        if (procs == null) {
            return;
        }
        for (File d : procs) {
            String name = d.getName();
            if (name.isEmpty() || !Character.isDigit(name.charAt(0))) {
                continue;
            }
            int pid;
            try {
                pid = Integer.parseInt(name);
            } catch (NumberFormatException e) {
                continue;
            }
            if (pid == me) {
                continue;
            }
            Process current = process;
            String cmdline = Util.readText(new File(d, "cmdline"));
            if (cmdline.contains(RuntimeInstaller.BINARY)) {
                if (current != null && current.isAlive() && !stopRequested) {
                    continue; // never kill the live server
                }
                log("Stopping leftover AssetRipper process " + pid);
                android.os.Process.killProcess(pid);
            }
        }
    }
}
