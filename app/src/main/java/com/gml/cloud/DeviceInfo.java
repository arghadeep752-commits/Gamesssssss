package com.gml.cloud;

import android.app.ActivityManager;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.opengl.EGL14;
import android.opengl.EGLConfig;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLSurface;
import android.opengl.GLES20;
import android.os.Build;
import android.os.Environment;
import android.os.StatFs;
import android.provider.Settings;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.Locale;

/** Detects the phone the game is going to be streamed to. Every value is read from the device. */
final class DeviceInfo {
    private static final String DOT = "  \u00B7  ";

    String name;      // e.g. "Galaxy A21s"
    String maker;     // e.g. "Samsung"
    String model;     // e.g. "SM-A217F"
    String android;   // e.g. "12 - One UI 4.1"
    String chip;      // e.g. "Exynos 850 - 8-core"
    String gpu;       // e.g. "Mali-G52"
    String ram;       // e.g. "4 GB"
    String storage;   // e.g. "64 GB - 21 GB free"
    String display;   // e.g. "1600 x 720 - 60 Hz"
    String network = "Offline";
    boolean online;
    boolean wifi;

    static DeviceInfo detect(Context c, int dispW, int dispH, float refresh) {
        DeviceInfo d = fallback();
        d.name = marketName(c, d.model);
        d.android = androidVersion();
        d.chip = chip();
        String g = null;
        try {
            g = gpuRenderer();
        } catch (Throwable ignored) {
        }
        d.gpu = (g == null || g.trim().isEmpty()) ? "Unknown" : cleanGpu(g);
        d.ram = ram(c);
        d.storage = storage();
        int w = Math.max(dispW, dispH), h = Math.min(dispW, dispH);
        d.display = w + " \u00D7 " + h + DOT + Math.round(refresh) + " Hz";
        network(c, d);
        return d;
    }

    static DeviceInfo fallback() {
        DeviceInfo d = new DeviceInfo();
        d.maker = cap(Build.MANUFACTURER);
        d.model = (Build.MODEL == null || Build.MODEL.isEmpty()) ? "Android" : Build.MODEL;
        d.name = d.model;
        d.android = Build.VERSION.RELEASE + DOT + "API " + Build.VERSION.SDK_INT;
        d.chip = cap(Build.HARDWARE);
        d.gpu = "Unknown";
        d.ram = "Unknown";
        d.storage = "Unknown";
        d.display = "Unknown";
        return d;
    }

    private static String cap(String s) {
        if (s == null || s.isEmpty()) return "Android";
        return s.substring(0, 1).toUpperCase(Locale.US) + s.substring(1);
    }

    /** Marketing name ("Galaxy A21s") instead of the model code ("SM-A217F") when the phone exposes it. */
    private static String marketName(Context c, String model) {
        String[] keys = {"ro.product.marketname", "ro.product.vendor.marketname", "ro.product.odm.marketname",
                "ro.config.marketing_name", "ro.vivo.market.name", "ro.oppo.market.name", "ro.vendor.oplus.market.name"};
        for (String k : keys) {
            String v = prop(k);
            if (v != null && !v.trim().isEmpty()) return v.trim();
        }
        try {
            // Samsung (and most others) store the marketing name here by default.
            String dn = Settings.Global.getString(c.getContentResolver(), "device_name");
            if (dn != null && !dn.trim().isEmpty() && dn.trim().length() <= 32) return dn.trim();
        } catch (Throwable ignored) {
        }
        return model;
    }

    private static String prop(String key) {
        try {
            Class<?> sp = Class.forName("android.os.SystemProperties");
            Method get = sp.getMethod("get", String.class);
            Object v = get.invoke(null, key);
            return v == null ? null : v.toString();
        } catch (Throwable t) {
            return null;
        }
    }

    private static String androidVersion() {
        String oneUi = oneUi();
        if (oneUi != null) return Build.VERSION.RELEASE + DOT + "One UI " + oneUi;
        return Build.VERSION.RELEASE + DOT + "API " + Build.VERSION.SDK_INT;
    }

    /** Samsung only: One UI version from SEM_PLATFORM_INT (e.g. 130100 -> 4.1). */
    private static String oneUi() {
        try {
            Field f = Build.VERSION.class.getDeclaredField("SEM_PLATFORM_INT");
            int v = f.getInt(null) - 90000;
            if (v <= 0) return null;
            return (v / 10000) + "." + ((v % 10000) / 100);
        } catch (Throwable t) {
            return null;
        }
    }

    private static String chip() {
        String hw = Build.HARDWARE == null ? "" : Build.HARDWARE.toLowerCase(Locale.US);
        String board = Build.BOARD == null ? "" : Build.BOARD.toLowerCase(Locale.US);
        String src = hw;
        if (!(hw.startsWith("exynos") || hw.startsWith("mt") || hw.startsWith("kirin"))
                && (board.startsWith("exynos") || board.startsWith("mt"))) {
            src = board;
        }
        String name = null;
        if (src.startsWith("exynos")) name = "Exynos " + src.substring(6).trim();
        else if (src.startsWith("mt")) name = "MediaTek " + src.toUpperCase(Locale.US);
        else if (src.startsWith("kirin")) name = "Kirin " + src.substring(5).trim();
        else if (src.startsWith("ums") || src.startsWith("sp9") || src.startsWith("t6")) {
            name = "Unisoc " + src.toUpperCase(Locale.US);
        }
        if (name == null && Build.VERSION.SDK_INT >= 31) {
            String m = Build.SOC_MANUFACTURER, mo = Build.SOC_MODEL;
            if (mo != null && !mo.isEmpty() && !Build.UNKNOWN.equals(mo)) {
                String brand = "";
                if (m != null && !m.isEmpty() && !Build.UNKNOWN.equals(m)) {
                    brand = (m.equalsIgnoreCase("QTI") || m.equalsIgnoreCase("Qualcomm")) ? "Snapdragon " : cap(m) + " ";
                }
                name = brand + mo;
            }
        }
        if (name == null) name = "qcom".equals(hw) ? "Qualcomm Snapdragon" : cap(Build.HARDWARE);
        int cores = Runtime.getRuntime().availableProcessors();
        return name + DOT + cores + "-core";
    }

    /** Real GPU name from an off-screen OpenGL ES context (e.g. "Mali-G52", "Adreno 618"). */
    private static String gpuRenderer() {
        EGLDisplay dpy = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
        if (dpy == null || EGL14.EGL_NO_DISPLAY.equals(dpy)) return null;
        int[] ver = new int[2];
        if (!EGL14.eglInitialize(dpy, ver, 0, ver, 1)) return null;
        int[] attribs = {
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT,
                EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8,
                EGL14.EGL_NONE};
        EGLConfig[] configs = new EGLConfig[1];
        int[] num = new int[1];
        if (!EGL14.eglChooseConfig(dpy, attribs, 0, configs, 0, 1, num, 0) || num[0] < 1) return null;
        int[] ctxAttribs = {EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE};
        EGLContext ctx = EGL14.eglCreateContext(dpy, configs[0], EGL14.EGL_NO_CONTEXT, ctxAttribs, 0);
        if (ctx == null || EGL14.EGL_NO_CONTEXT.equals(ctx)) return null;
        int[] surfAttribs = {EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE};
        EGLSurface surf = EGL14.eglCreatePbufferSurface(dpy, configs[0], surfAttribs, 0);
        String renderer = null;
        if (surf != null && !EGL14.EGL_NO_SURFACE.equals(surf)) {
            if (EGL14.eglMakeCurrent(dpy, surf, surf, ctx)) {
                renderer = GLES20.glGetString(GLES20.GL_RENDERER);
                EGL14.eglMakeCurrent(dpy, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT);
            }
            EGL14.eglDestroySurface(dpy, surf);
        }
        EGL14.eglDestroyContext(dpy, ctx);
        // No eglTerminate: the display is shared with the app's own UI renderer.
        EGL14.eglReleaseThread();
        return renderer;
    }

    private static String cleanGpu(String g) {
        return g.replace("(TM)", "").replace("(tm)", "").replaceAll("\\s+", " ").trim();
    }

    private static String ram(Context c) {
        try {
            ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            double gb = mi.totalMem / 1073741824.0;
            double[] sizes = {1, 1.5, 2, 3, 4, 6, 8, 10, 12, 16, 18, 20, 24, 32};
            double pick = Math.ceil(gb);
            for (double s : sizes) {
                if (s >= gb) {
                    pick = s;
                    break;
                }
            }
            return (pick == Math.floor(pick) ? String.valueOf((int) pick) : String.valueOf(pick)) + " GB";
        } catch (Throwable t) {
            return "Unknown";
        }
    }

    private static String storage() {
        try {
            StatFs st = new StatFs(Environment.getDataDirectory().getPath());
            double total = st.getTotalBytes() / 1e9, free = st.getAvailableBytes() / 1e9;
            int[] sizes = {8, 16, 32, 64, 128, 256, 512, 1024, 2048};
            int pick = (int) Math.ceil(total);
            for (int s : sizes) {
                if (s >= total) {
                    pick = s;
                    break;
                }
            }
            String t = pick >= 1024 ? (pick / 1024) + " TB" : pick + " GB";
            return t + DOT + Math.round(free) + " GB free";
        } catch (Throwable t) {
            return "Unknown";
        }
    }

    @SuppressWarnings("deprecation")
    private static void network(Context c, DeviceInfo d) {
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return;
            if (Build.VERSION.SDK_INT >= 23) {
                Network n = cm.getActiveNetwork();
                NetworkCapabilities nc = n == null ? null : cm.getNetworkCapabilities(n);
                if (nc == null) return;
                d.online = true;
                if (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                    d.network = "Wi-Fi";
                    d.wifi = true;
                } else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) {
                    d.network = "Mobile data";
                } else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) {
                    d.network = "Ethernet";
                } else {
                    d.network = "Connected";
                }
            } else {
                NetworkInfo ni = cm.getActiveNetworkInfo();
                if (ni == null || !ni.isConnected()) return;
                d.online = true;
                if (ni.getType() == ConnectivityManager.TYPE_WIFI) {
                    d.network = "Wi-Fi";
                    d.wifi = true;
                } else if (ni.getType() == ConnectivityManager.TYPE_MOBILE) {
                    d.network = "Mobile data";
                } else {
                    d.network = "Connected";
                }
            }
        } catch (Throwable ignored) {
        }
    }
}
