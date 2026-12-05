package com.gml.cloud;

import android.content.Context;
import android.content.SharedPreferences;

/** Stream, performance, controller, HUD and audio settings, saved on the phone. */
final class Settings {
    static final String[] RES_LABELS = {"Auto", "360p", "480p", "720p", "1080p", "1440p", "4K", "8K"};
    static final String[] RES_SIZES = {"", "640\u00D7360", "854\u00D7480", "1280\u00D7720", "1920\u00D71080",
            "2560\u00D71440", "3840\u00D72160", "7680\u00D74320"};
    static final int[] RES_HEIGHT = {0, 360, 480, 720, 1080, 1440, 2160, 4320};
    static final int[] AUTO_BITRATE = {0, 3, 5, 10, 20, 35, 50, 80};
    static final String[] FPS_LABELS = {"30 FPS", "60 FPS", "90 FPS", "120 FPS"};
    static final int[] FPS_VALUES = {30, 60, 90, 120};
    static final String[] BITRATE_LABELS = {"Auto", "5 Mbps", "10 Mbps", "20 Mbps", "35 Mbps", "50 Mbps", "80 Mbps"};
    static final int[] BITRATE_VALUES = {0, 5, 10, 20, 35, 50, 80};
    static final String[] CODEC_LABELS = {"Auto", "H.264", "H.265", "AV1"};
    static final String[] MODE_LABELS = {"Battery saver", "Balanced", "Performance"};
    static final String[] SIZE_LABELS = {"Small", "Medium", "Large"};
    static final float[] SIZE_SCALE = {0.86f, 1f, 1.14f};
    static final String[] STATS_LABELS = {"Off", "Basic", "Advanced"};
    static final String[] FIT_LABELS = {"Fit screen", "Fill screen"};
    static final String[] AUDIO_LABELS = {"Stereo", "5.1 Surround", "7.1 Surround"};
    static final String[] CLASS_LABELS = {"Entry-level", "Mid-range", "High-end", "Flagship"};

    int res;
    int fps = 1;
    int bitrate;
    int codec;
    boolean hdr;
    int mode = 1;
    boolean lowLatency = true;
    boolean vsync = true;
    boolean dataSaver;
    boolean warnings = true;
    boolean controls = true;
    int opacity = 85;
    int size = 1;
    boolean haptics = true;
    int stats = 1;
    int fit;
    int volume = 100;
    int audio;

    private static final String PREFS = "gml_settings";

    static Settings load(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Settings s = new Settings();
        s.res = idx(p.getInt("res", s.res), RES_LABELS.length);
        s.fps = idx(p.getInt("fps", s.fps), FPS_LABELS.length);
        s.bitrate = idx(p.getInt("bitrate", s.bitrate), BITRATE_LABELS.length);
        s.codec = idx(p.getInt("codec", s.codec), CODEC_LABELS.length);
        s.hdr = p.getBoolean("hdr", s.hdr);
        s.mode = idx(p.getInt("mode", s.mode), MODE_LABELS.length);
        s.lowLatency = p.getBoolean("lowLatency", s.lowLatency);
        s.vsync = p.getBoolean("vsync", s.vsync);
        s.dataSaver = p.getBoolean("dataSaver", s.dataSaver);
        s.warnings = p.getBoolean("warnings", s.warnings);
        s.controls = p.getBoolean("controls", s.controls);
        s.opacity = Math.max(20, Math.min(100, p.getInt("opacity", s.opacity)));
        s.size = idx(p.getInt("size", s.size), SIZE_LABELS.length);
        s.haptics = p.getBoolean("haptics", s.haptics);
        s.stats = idx(p.getInt("stats", s.stats), STATS_LABELS.length);
        s.fit = idx(p.getInt("fit", s.fit), FIT_LABELS.length);
        s.volume = Math.max(0, Math.min(100, p.getInt("volume", s.volume)));
        s.audio = idx(p.getInt("audio", s.audio), AUDIO_LABELS.length);
        return s;
    }

    private static int idx(int v, int n) {
        return v < 0 || v >= n ? 0 : v;
    }

    void save(Context c) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putInt("res", res).putInt("fps", fps).putInt("bitrate", bitrate).putInt("codec", codec)
                .putBoolean("hdr", hdr).putInt("mode", mode).putBoolean("lowLatency", lowLatency)
                .putBoolean("vsync", vsync).putBoolean("dataSaver", dataSaver).putBoolean("warnings", warnings)
                .putBoolean("controls", controls).putInt("opacity", opacity).putInt("size", size)
                .putBoolean("haptics", haptics).putInt("stats", stats).putInt("fit", fit)
                .putInt("volume", volume).putInt("audio", audio)
                .apply();
    }

    /** What an expert would pick for this phone. */
    void applyRecommended(DeviceInfo d) {
        res = 0;
        fps = 1;
        bitrate = 0;
        codec = 0;
        hdr = false;
        mode = d.deviceClass >= 2 ? 2 : 1;
        lowLatency = true;
        vsync = true;
    }

    static String recommendedSummary(DeviceInfo d) {
        return RES_LABELS[d.recommendedRes] + " \u00B7 " + Math.min(60, d.refreshHz) + " FPS \u00B7 "
                + (d.deviceClass >= 2 ? "Performance" : "Balanced");
    }

    /** Resolution index actually streamed (Auto resolved for this phone and network). */
    int resolvedRes(DeviceInfo d) {
        int r = res == 0 ? d.recommendedRes : res;
        if (dataSaver && !d.wifi) r = Math.min(r, 2);
        return r;
    }

    int bitrateMbps(DeviceInfo d) {
        return bitrate == 0 ? AUTO_BITRATE[resolvedRes(d)] : BITRATE_VALUES[bitrate];
    }

    int targetFps(DeviceInfo d) {
        int f = FPS_VALUES[fps];
        if (mode == 0) f = Math.min(f, 30);
        return Math.min(f, Math.max(30, d.refreshHz));
    }

    /** The stream is H.264, which every phone decodes in hardware, so Auto means H.264. */
    int resolvedCodec() {
        return codec == 0 ? 1 : codec;
    }

    static boolean hardwareCodec(DeviceInfo d, int c) {
        return c == 1 || (c == 2 && d.hevcHw) || (c == 3 && d.av1Hw);
    }

    /** Bundled stream file to play: never above what this phone can decode. */
    String videoAsset(DeviceInfo d) {
        int h = Math.min(RES_HEIGHT[resolvedRes(d)], d.playableHeight);
        if (h <= 360) return "video_360.mp4";
        if (h <= 480) return "video_480.mp4";
        if (h <= 720) return "video_720.mp4";
        return "video_1080.mp4";
    }

    float stress(DeviceInfo d) {
        return loadFor(d, resolvedRes(d));
    }

    /** How hard these settings push this phone: 0 = smooth, about 1 = stutter, 2 and up = heavy lag. */
    float loadFor(DeviceInfo d, int r) {
        float l = 0f;
        int over = r - d.maxDecodeRes;
        if (over > 0) l += over;
        if (d.deviceClass == 0 && r >= 4) l += 0.35f;
        int c = resolvedCodec();
        if (!hardwareCodec(d, c)) l += c == 3 ? 1.2f : 0.8f;
        if (FPS_VALUES[fps] > 60 && d.deviceClass <= 1) l += 0.25f;
        int br = bitrate == 0 ? AUTO_BITRATE[r] : BITRATE_VALUES[bitrate];
        if (!d.wifi && br >= 35) l += 0.6f;
        if (!d.online) l += 1.5f;
        if (hdr && !d.hdr) l += 0.3f;
        if (mode == 2) l -= 0.3f;
        else if (mode == 0) l += 0.15f;
        return Math.max(0f, Math.min(3.5f, l));
    }

    /** 0 = smooth, 1 = may stutter, 2 = heavy lag. */
    int levelFor(DeviceInfo d, int r) {
        float l = loadFor(d, r);
        return l < 0.6f ? 0 : (l < 1.6f ? 1 : 2);
    }

    double gbPerHour(DeviceInfo d) {
        return bitrateMbps(d) * 0.45;
    }

    String summary(DeviceInfo d) {
        return RES_LABELS[resolvedRes(d)] + " \u00B7 " + targetFps(d) + " FPS \u00B7 " + CODEC_LABELS[resolvedCodec()];
    }
}
