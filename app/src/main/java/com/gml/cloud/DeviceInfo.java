package com.gml.cloud;

import android.app.ActivityManager;
import android.content.Context;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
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
import android.provider.Settings.Global;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Detects the phone the game is streamed to and what it can handle. Every value is read from the device. */
final class DeviceInfo {
    private static final String DOT = "  \u00B7  ";

    String name;        // e.g. "Galaxy A21s"
    String maker;       // e.g. "Samsung"
    String model;       // e.g. "SM-A217F"
    String android;     // e.g. "12 - One UI 4.1"
    String chip;        // e.g. "Exynos 850 - 8-core"
    String chipName;    // e.g. "Exynos 850"
    String gpu;         // e.g. "Mali-G52"
    String ram;         // e.g. "4 GB"
    String storage;     // e.g. "64 GB - 21 GB free"
    String display;     // e.g. "1600 x 720 - 60 Hz"
    String network = "Offline";
    boolean online;
    boolean wifi;
    double ramGb;
    long freeBytes;

    // Streaming capabilities
    int refreshHz = 60;
    boolean hdr;
    int shortSide = 720;
    int longSide = 1600;
    int displayRes = 3;
    String displayLabel = "HD+";
    String aspectLabel = "20:9";
    int maxDecodeRes = 4;
    String maxDecodeLabel = "1080p" + DOT + "60 FPS";
    int playableHeight = 1080;
    boolean avcHw = true;
    boolean hevcHw;
    boolean vp9Hw;
    boolean av1Hw;
    String avcDecoder = "";
    String hwCodecs = "H.264";
    int deviceClass = 1;
    int recommendedRes = 3;

    static DeviceInfo detect(Context c, int dispW, int dispH, float refresh, int maxHz, boolean hdr) {
        DeviceInfo d = fallback();
        d.name = marketName(c, d.model);
        d.android = androidVersion();
        String[] ch = chip();
        d.chipName = ch[0];
        d.chip = ch[1];
        String g = null;
        try {
            g = gpuRenderer();
        } catch (Throwable ignored) {
        }
        d.gpu = (g == null || g.trim().isEmpty()) ? "Unknown" : cleanGpu(g);
        ram(c, d);
        storage(d);
        d.longSide = Math.max(dispW, dispH);
        d.shortSide = Math.min(dispW, dispH);
        d.refreshHz = Math.max(Math.round(refresh), maxHz);
        if (d.refreshHz <= 0) d.refreshHz = 60;
        d.display = d.longSide + " \u00D7 " + d.shortSide + DOT + d.refreshHz + " Hz";
        d.hdr = hdr;
        screen(d);
        network(c, d);
        codecs(d);
        d.deviceClass = deviceClass(d);
        d.recommendedRes = recommend(d);
        return d;
    }

    static DeviceInfo fallback() {
        DeviceInfo d = new DeviceInfo();
        d.maker = cap(Build.MANUFACTURER);
        d.model = (Build.MODEL == null || Build.MODEL.isEmpty()) ? "Android" : Build.MODEL;
        d.name = d.model;
        d.android = Build.VERSION.RELEASE + DOT + "API " + Build.VERSION.SDK_INT;
        d.chipName = cap(Build.HARDWARE);
        d.chip = d.chipName;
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
            String dn = Global.getString(c.getContentResolver(), "device_name");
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

    /** {short chip name, chip name with core count}. */
    private static String[] chip() {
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
        return new String[]{name, name + DOT + cores + "-core"};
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

    private static void ram(Context c, DeviceInfo d) {
        try {
            ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            double gb = mi.totalMem / 1073741824.0;
            d.ramGb = gb;
            double[] sizes = {1, 1.5, 2, 3, 4, 6, 8, 10, 12, 16, 18, 20, 24, 32};
            double pick = Math.ceil(gb);
            for (double s : sizes) {
                if (s >= gb) {
                    pick = s;
                    break;
                }
            }
            d.ram = (pick == Math.floor(pick) ? String.valueOf((int) pick) : String.valueOf(pick)) + " GB";
        } catch (Throwable t) {
            d.ram = "Unknown";
        }
    }

    private static void storage(DeviceInfo d) {
        try {
            StatFs st = new StatFs(Environment.getDataDirectory().getPath());
            d.freeBytes = st.getAvailableBytes();
            double total = st.getTotalBytes() / 1e9, free = d.freeBytes / 1e9;
            int[] sizes = {8, 16, 32, 64, 128, 256, 512, 1024, 2048};
            int pick = (int) Math.ceil(total);
            for (int s : sizes) {
                if (s >= total) {
                    pick = s;
                    break;
                }
            }
            String t = pick >= 1024 ? (pick / 1024) + " TB" : pick + " GB";
            d.storage = t + DOT + Math.round(free) + " GB free";
        } catch (Throwable t) {
            d.storage = "Unknown";
        }
    }

    private static void screen(DeviceInfo d) {
        int s = d.shortSide;
        d.displayRes = s >= 2100 ? 6 : s >= 1400 ? 5 : s >= 1060 ? 4 : s >= 700 ? 3 : 2;
        d.displayLabel = s >= 2100 ? "4K" : s >= 1400 ? "QHD+" : s >= 1060 ? "FHD+" : s >= 700 ? "HD+" : "qHD";
        if (s > 0) d.aspectLabel = Math.round(d.longSide * 9f / s) + ":9";
    }

    static boolean isHardware(MediaCodecInfo ci) {
        if (Build.VERSION.SDK_INT >= 29) return ci.isHardwareAccelerated();
        String n = ci.getName().toLowerCase(Locale.US);
        return !(n.startsWith("omx.google.") || n.startsWith("c2.android.") || n.contains(".sw.")
                || n.endsWith(".sw") || n.contains("ffmpeg"));
    }

    private static int maxRes(MediaCodecInfo.VideoCapabilities vc) {
        try {
            if (vc.areSizeAndRateSupported(7680, 4320, 30)) return 7;
            if (vc.areSizeAndRateSupported(3840, 2160, 30)) return 6;
            if (vc.areSizeAndRateSupported(2560, 1440, 60)) return 5;
            if (vc.areSizeAndRateSupported(1920, 1080, 60)) return 4;
            if (vc.areSizeAndRateSupported(1280, 720, 60)) return 3;
            if (vc.areSizeAndRateSupported(640, 480, 30)) return 2;
        } catch (Throwable ignored) {
        }
        return 1;
    }

    /** Real decoder capabilities from MediaCodecList: hardware codecs and the highest resolution. */
    private static void codecs(DeviceInfo d) {
        d.avcHw = false;
        int bestHw = 0, bestAny = 0, playable = 0;
        try {
            MediaCodecList list = new MediaCodecList(MediaCodecList.REGULAR_CODECS);
            for (MediaCodecInfo ci : list.getCodecInfos()) {
                if (ci.isEncoder()) continue;
                boolean hw = isHardware(ci);
                for (String type : ci.getSupportedTypes()) {
                    String t = type.toLowerCase(Locale.US);
                    boolean avc = t.equals("video/avc");
                    boolean hevc = t.equals("video/hevc");
                    boolean vp9 = t.equals("video/x-vnd.on2.vp9");
                    boolean av1 = t.equals("video/av01");
                    if (!avc && !hevc && !vp9 && !av1) continue;
                    MediaCodecInfo.VideoCapabilities vc = null;
                    try {
                        vc = ci.getCapabilitiesForType(type).getVideoCapabilities();
                    } catch (Throwable ignored) {
                    }
                    int r = vc == null ? 1 : maxRes(vc);
                    if (hw) {
                        bestHw = Math.max(bestHw, r);
                        if (avc) {
                            d.avcHw = true;
                            if (d.avcDecoder.isEmpty()) d.avcDecoder = ci.getName();
                        }
                        if (hevc) d.hevcHw = true;
                        if (vp9) d.vp9Hw = true;
                        if (av1) d.av1Hw = true;
                    }
                    bestAny = Math.max(bestAny, r);
                    if (avc && vc != null) {
                        int p = 480;
                        try {
                            if (vc.areSizeAndRateSupported(1920, 1080, 60)) p = 1080;
                            else if (vc.areSizeAndRateSupported(1280, 720, 60)) p = 720;
                        } catch (Throwable ignored) {
                        }
                        playable = Math.max(playable, p);
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        d.maxDecodeRes = bestHw > 0 ? bestHw : Math.max(3, bestAny);
        d.playableHeight = playable == 0 ? 720 : playable;
        d.maxDecodeLabel = Settings.RES_LABELS[d.maxDecodeRes] + DOT + (d.maxDecodeRes >= 6 ? "30" : "60") + " FPS";
        StringBuilder sb = new StringBuilder();
        if (d.avcHw) sb.append("H.264");
        if (d.hevcHw) sb.append(sb.length() > 0 ? DOT : "").append("H.265");
        if (d.vp9Hw) sb.append(sb.length() > 0 ? DOT : "").append("VP9");
        if (d.av1Hw) sb.append(sb.length() > 0 ? DOT : "").append("AV1");
        d.hwCodecs = sb.length() == 0 ? "Software only" : sb.toString();
    }

    private static int deviceClass(DeviceInfo d) {
        int s = 0;
        if (d.ramGb >= 11) s += 4;
        else if (d.ramGb >= 7.5) s += 3;
        else if (d.ramGb >= 5.5) s += 2;
        else if (d.ramGb >= 2.8) s += 1;
        if (Runtime.getRuntime().availableProcessors() >= 8) s += 1;
        s += gpuScore(d.gpu);
        return s <= 2 ? 0 : (s <= 4 ? 1 : (s <= 6 ? 2 : 3));
    }

    private static int gpuScore(String gpu) {
        String g = gpu == null ? "" : gpu.toLowerCase(Locale.US);
        if (g.contains("immortalis") || g.contains("xclipse")) return 3;
        int n = firstNumber(g);
        if (g.contains("adreno")) return n >= 700 ? 3 : (n >= 640 ? 2 : (n >= 600 ? 1 : 0));
        if (g.contains("mali-g") || g.contains("mali g")) {
            if (n >= 100) return n >= 700 ? 3 : 2;
            return n >= 76 ? 2 : (n >= 57 ? 1 : 0);
        }
        if (g.contains("powervr")) return 0;
        return 1;
    }

    private static int firstNumber(String s) {
        Matcher m = Pattern.compile("(\\d{2,3})").matcher(s);
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    /** Best stream resolution for this phone: limited by the screen, the chip and the network. */
    private static int recommend(DeviceInfo d) {
        int cls = d.deviceClass == 0 ? 3 : (d.deviceClass == 1 ? 4 : 5);
        int r = Math.min(d.displayRes, Math.min(cls, d.maxDecodeRes));
        r = Math.min(r, 5);
        if (!d.wifi) r = Math.min(r, 3);
        return Math.max(1, r);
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
                    d.wifi = true;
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
