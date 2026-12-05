package com.gml.cloud;

import static com.gml.cloud.Ui.MATCH;
import static com.gml.cloud.Ui.WRAP;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.SurfaceTexture;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.Locale;
import java.util.Random;

/**
 * Cloud session: connection screen, then the stream with PS5-style controls, live stream stats,
 * a pause menu with quality switching, buffering when the phone is overloaded, and at the end
 * either "Device Not Compatible" or "Storage Full". OK closes the app.
 */
final class PlayView extends FrameLayout implements TextureView.SurfaceTextureListener, StreamPlayer.Listener {
    private static final String TAG = "GML";
    private final MainActivity act;
    private final DeviceInfo info;
    private final Settings settings;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final Random rnd = new Random();
    private final TextureView tv;
    private final StatsOverlay stats;
    private final GamepadView pad;
    private final LinearLayout buffering;
    private final TextView bufferingText;
    private final TextView toast;
    private final FrameLayout launch;
    private final TextView launchStatus;
    private final ProgressLineView launchProgress;
    private final StreamPlayer player;
    private Surface surface;
    private boolean audioReady;
    private boolean launchDone;
    private boolean started;
    private boolean ended;
    private boolean released;
    private boolean userPaused;
    private boolean freezing;
    private boolean suggested;
    private FrameLayout menu;
    private View banner;
    private String resLabel;
    private int ping = 24;

    private final Runnable statsTick = new Runnable() {
        @Override
        public void run() {
            if (released || ended) return;
            refreshStats();
            h.postDelayed(this, 500);
        }
    };

    private final Runnable freezeTick = new Runnable() {
        @Override
        public void run() {
            maybeFreeze();
        }
    };

    private final Runnable endFreeze = new Runnable() {
        @Override
        public void run() {
            stopFreeze();
        }
    };

    private final Runnable hideToast = new Runnable() {
        @Override
        public void run() {
            toast.animate().alpha(0f).setDuration(220).start();
        }
    };

    private final Runnable hideBannerTask = new Runnable() {
        @Override
        public void run() {
            hideBanner();
        }
    };

    PlayView(MainActivity a, DeviceInfo info, Settings settings) {
        super(a);
        act = a;
        this.info = info;
        this.settings = settings;
        setBackgroundColor(Color.BLACK);

        tv = new TextureView(a);
        tv.setSurfaceTextureListener(this);
        addView(tv, new LayoutParams(MATCH, MATCH));

        stats = new StatsOverlay(a);
        stats.setAlpha(0f);
        addView(stats, new LayoutParams(MATCH, MATCH));

        pad = new GamepadView(a);
        pad.setSafeInset(a.sideInset());
        pad.setOnMenu(this::onBack);
        pad.setAlpha(0f);
        addView(pad, new LayoutParams(MATCH, MATCH));

        buffering = new LinearLayout(a);
        buffering.setOrientation(LinearLayout.VERTICAL);
        buffering.setGravity(Gravity.CENTER_HORIZONTAL);
        buffering.setBackground(Ui.rounded(0xB3000000, 18));
        buffering.setPadding(Ui.dp(22), Ui.dp(16), Ui.dp(22), Ui.dp(14));
        buffering.addView(new RingLoaderView(a), Ui.lp(Ui.dp(44), Ui.dp(44)));
        bufferingText = Ui.text(a, "Buffering\u2026", 12.5f, Ui.TEXT, Ui.medium());
        bufferingText.setGravity(Gravity.CENTER);
        buffering.addView(bufferingText, Ui.lp(WRAP, WRAP, 0, Ui.dp(10), 0, 0));
        buffering.setVisibility(GONE);
        addView(buffering, new LayoutParams(WRAP, WRAP, Gravity.CENTER));

        toast = Ui.text(a, "", 12.5f, Ui.TEXT, Ui.medium());
        toast.setBackground(Ui.rounded(0xE60C1220, 14, Ui.STROKE));
        toast.setPadding(Ui.dp(14), Ui.dp(8), Ui.dp(14), Ui.dp(8));
        toast.setAlpha(0f);
        LayoutParams tp = new LayoutParams(WRAP, WRAP, Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        tp.topMargin = Ui.dp(48);
        addView(toast, tp);

        // Connection screen shown while the cloud session starts
        launch = new FrameLayout(a);
        launch.setBackgroundColor(Color.BLACK);
        launch.setClickable(true);
        LinearLayout lc = new LinearLayout(a);
        lc.setOrientation(LinearLayout.VERTICAL);
        lc.setGravity(Gravity.CENTER_HORIZONTAL);
        FrameLayout ring = new FrameLayout(a);
        ring.addView(new RingLoaderView(a), new LayoutParams(MATCH, MATCH));
        ImageView small = new ImageView(a);
        small.setImageBitmap(Ui.asset(a, "logo.png"));
        small.setAdjustViewBounds(true);
        small.setScaleType(ImageView.ScaleType.FIT_CENTER);
        ring.addView(small, new LayoutParams(Ui.dp(50), WRAP, Gravity.CENTER));
        lc.addView(ring, Ui.lp(Ui.dp(88), Ui.dp(88)));
        launchStatus = Ui.text(a, "", 15, Ui.TEXT, Ui.medium());
        launchStatus.setGravity(Gravity.CENTER);
        lc.addView(launchStatus, Ui.lp(Ui.dp(400), WRAP, 0, Ui.dp(22), 0, 0));
        TextView sub = Ui.text(a, "GTA 6  \u00B7  GML Cloud session", 12, Ui.TEXT_3, Ui.regular());
        sub.setGravity(Gravity.CENTER);
        lc.addView(sub, Ui.lp(Ui.dp(400), WRAP, 0, Ui.dp(8), 0, 0));
        launchProgress = new ProgressLineView(a);
        lc.addView(launchProgress, Ui.lp(Ui.dp(200), Ui.dp(3), 0, Ui.dp(16), 0, 0));
        TextView stream = Ui.text(a, "Stream: " + settings.summary(info) + "  \u00B7  "
                + Settings.MODE_LABELS[settings.mode], 11.5f, Ui.TEXT_2, Ui.medium());
        stream.setGravity(Gravity.CENTER);
        stream.setBackground(Ui.rounded(0x14FFFFFF, 12));
        stream.setPadding(Ui.dp(12), Ui.dp(6), Ui.dp(12), Ui.dp(6));
        lc.addView(stream, Ui.lp(WRAP, WRAP, 0, Ui.dp(16), 0, 0));
        launch.addView(lc, new LayoutParams(WRAP, WRAP, Gravity.CENTER));
        addView(launch, new LayoutParams(MATCH, MATCH));

        player = new StreamPlayer(a, this);
        applySettings(false);
    }

    void begin() {
        act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        final String[] steps = {
                "Connecting to GML Cloud server\u2026",
                "Allocating cloud GPU\u2026",
                "Optimizing stream for " + info.name + "\u2026",
                "Starting GTA 6\u2026"};
        for (int i = 0; i < steps.length; i++) {
            final int k = i;
            h.postDelayed(() -> {
                launchStatus.setText(steps[k]);
                launchProgress.animateTo((k + 1) / (float) steps.length, 800);
            }, 250 + i * 900L);
        }
        h.postDelayed(() -> {
            launchDone = true;
            maybeStart();
        }, 250 + steps.length * 900L + 250);
    }

    // ------------------------------------------------------------------ StreamPlayer.Listener

    @Override
    public void onReady() {
        audioReady = true;
        maybeStart();
    }

    @Override
    public void onEnded() {
        endSession();
    }

    @Override
    public void onFailed() {
        endSession();
    }

    // ------------------------------------------------------------------ session

    private void maybeStart() {
        if (released || started || ended || !launchDone) return;
        if (!audioReady || surface == null || !act.isResumedNow()) return;
        started = true;
        player.play();
        Log.i(TAG, "stream started: " + settings.summary(info) + " file=" + settings.videoAsset(info));
        launch.animate().alpha(0f).setDuration(450).withEndAction(() -> launch.setVisibility(GONE)).start();
        pad.animate().alpha(settings.opacity / 100f).setStartDelay(250).setDuration(400).start();
        stats.animate().alpha(1f).setStartDelay(250).setDuration(400).start();
        h.post(statsTick);
        scheduleFreeze();
    }

    /** Apply the current settings to the running stream (quality, FPS, lag, controls, HUD). */
    private void applySettings(boolean announce) {
        player.fpsCap = settings.targetFps(info);
        player.load = settings.stress(info);
        player.setVolume(settings.volume / 100f);
        String label = Settings.RES_LABELS[settings.resolvedRes(info)];
        boolean changed = resLabel != null && !label.equals(resLabel);
        resLabel = label;
        player.setAsset(settings.videoAsset(info));
        if (announce && changed) showToast("Switching to " + label + "\u2026");
        pad.setStyle(Settings.SIZE_SCALE[settings.size], settings.haptics);
        pad.setControlsVisible(settings.controls);
        if (started && !ended) pad.setAlpha(settings.opacity / 100f);
        stats.setMode(settings.stats);
        fitVideo();
        if (started && !ended) {
            scheduleFreeze();
            refreshStats();
        }
        Log.i(TAG, "settings: " + settings.summary(info) + " load=" + player.load + " file=" + settings.videoAsset(info));
    }

    private void resumeIfAllowed() {
        if (released || ended || !started || userPaused || freezing || menu != null || surface == null
                || !act.isResumedNow()) {
            return;
        }
        player.play();
    }

    void onHostPause() {
        if (started && !ended) player.pause();
    }

    void onHostResume() {
        if (released) return;
        if (!started) maybeStart();
        else resumeIfAllowed();
    }

    /** Back button, Options or the home button: open the pause menu (or close it). */
    void onBack() {
        if (released || ended) return;
        if (menu != null) {
            closeMenu();
            return;
        }
        if (!started) {
            act.quitToHome();
            return;
        }
        openMenu();
    }

    // ------------------------------------------------------------------ lag: buffering + advice

    private void scheduleFreeze() {
        h.removeCallbacks(freezeTick);
        float l = player.load;
        if (l < 1.6f || ended || released || !started) return;
        long delay = (long) ((6000 + rnd.nextInt(6000)) / (l - 0.8f));
        h.postDelayed(freezeTick, Math.max(1800, delay));
    }

    private void maybeFreeze() {
        if (ended || released || !started) return;
        if (userPaused || menu != null || freezing || !player.isPlaying()) {
            scheduleFreeze();
            return;
        }
        float l = player.load;
        if (l < 1.6f) return;
        freezing = true;
        player.pause();
        bufferingText.setText(!info.online ? "Reconnecting\u2026"
                : (!info.wifi ? "Buffering  \u00B7  weak network" : "Buffering  \u00B7  device overloaded"));
        buffering.setVisibility(VISIBLE);
        buffering.setAlpha(0f);
        buffering.animate().alpha(1f).setDuration(150).start();
        long dur = (long) ((500 + rnd.nextInt(400)) * (l - 0.6f));
        Log.i(TAG, "freeze " + dur + " ms at load " + l);
        h.postDelayed(endFreeze, dur);
        refreshStats();
    }

    private void stopFreeze() {
        if (!freezing) return;
        freezing = false;
        buffering.animate().alpha(0f).setDuration(150).withEndAction(() -> buffering.setVisibility(GONE)).start();
        if (ended || released) return;
        resumeIfAllowed();
        if (!suggested && settings.warnings) h.postDelayed(this::showSuggestion, 500);
        scheduleFreeze();
    }

    private void showSuggestion() {
        if (suggested || ended || released || banner != null || menu != null || !settings.warnings) return;
        int cur = settings.resolvedRes(info);
        if (settings.levelFor(info, cur) < 2) return;
        suggested = true;
        final Context c = getContext();
        LinearLayout b = new LinearLayout(c);
        b.setGravity(Gravity.CENTER_VERTICAL);
        b.setBackground(Ui.rounded(0xF20C1220, 14, Ui.alpha(Ui.AMBER, 0.45f)));
        b.setPadding(Ui.dp(12), Ui.dp(8), Ui.dp(8), Ui.dp(8));
        b.setClickable(true);
        FrameLayout ic = new FrameLayout(c);
        ic.setBackground(Ui.oval(Ui.AMBER));
        ic.addView(new IconView(c, IconView.ALERT, Ui.BG), new LayoutParams(Ui.dp(12), Ui.dp(12), Gravity.CENTER));
        b.addView(ic, Ui.lp(Ui.dp(18), Ui.dp(18)));
        TextView t = Ui.text(c, "Your " + info.name + " is struggling at " + Settings.RES_LABELS[cur]
                + ". Switch to the recommended " + Settings.RES_LABELS[info.recommendedRes] + " for smooth gameplay.",
                12.5f, Ui.TEXT, Ui.regular());
        t.setMaxWidth(Ui.dp(320));
        t.setLineSpacing(Ui.dpf(2), 1f);
        b.addView(t, Ui.lp(WRAP, WRAP, Ui.dp(10), 0, 0, 0));
        TextView sw = Ui.solidButton(c, "Switch");
        b.addView(sw, Ui.lp(WRAP, WRAP, Ui.dp(10), 0, 0, 0));
        Ui.pressable(sw, () -> {
            settings.applyRecommended(info);
            settings.save(c);
            applySettings(true);
            hideBanner();
        });
        TextView later = Ui.text(c, "Later", 12.5f, Ui.TEXT_2, Ui.medium());
        later.setPadding(Ui.dp(10), Ui.dp(8), Ui.dp(6), Ui.dp(8));
        b.addView(later, Ui.lp(WRAP, WRAP));
        Ui.pressable(later, this::hideBanner);
        LayoutParams lp = new LayoutParams(WRAP, WRAP, Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        lp.topMargin = Ui.dp(48);
        addView(b, lp);
        banner = b;
        b.setAlpha(0f);
        b.setTranslationY(-Ui.dpf(10));
        b.animate().alpha(1f).translationY(0f).setDuration(220).start();
        h.postDelayed(hideBannerTask, 9000);
        Log.i(TAG, "lag suggestion shown");
    }

    private void hideBanner() {
        if (banner == null) return;
        final View b = banner;
        banner = null;
        h.removeCallbacks(hideBannerTask);
        b.animate().alpha(0f).setDuration(180).withEndAction(() -> removeView(b)).start();
    }

    private void showToast(String msg) {
        toast.setText(msg);
        toast.animate().cancel();
        toast.setAlpha(0f);
        toast.animate().alpha(1f).setDuration(160).start();
        h.removeCallbacks(hideToast);
        h.postDelayed(hideToast, 1800);
    }

    // ------------------------------------------------------------------ stream stats

    private void refreshStats() {
        if (ended || released) return;
        float l = player.load;
        int base = info.wifi ? 22 : (info.online ? 52 : 140);
        if (settings.lowLatency) base = Math.round(base * 0.72f);
        int target = base + rnd.nextInt(8) - 3 + Math.round(l * l * 14);
        if (freezing) target += 120 + rnd.nextInt(180);
        ping = Math.max(4, (ping * 2 + target) / 3);
        float nominal = settings.bitrateMbps(info);
        float bitrate = freezing ? 0.4f + rnd.nextFloat()
                : nominal * (0.9f + rnd.nextFloat() * 0.16f) * (l > 1.5f ? 0.75f : 1f);
        float loss = Math.max(0f, l * 0.7f + (freezing ? 3f : 0f) + rnd.nextFloat() * 0.3f - 0.15f);
        int fps = (freezing || !player.isPlaying()) ? 0 : player.measuredFps;
        int r = settings.resolvedRes(info);
        int status = (freezing || l >= 1.6f) ? Ui.RED : (l >= 0.6f ? Ui.AMBER : Ui.GREEN);
        String line = Settings.RES_LABELS[r] + " \u00B7 " + fps + " FPS \u00B7 " + ping + " ms";
        int codec = settings.resolvedCodec();
        String[] keys = {"Resolution", "Frame rate", "Latency", "Bitrate", "Packet loss", "Codec", "Decoding",
                "Dropped", "Audio", "Session"};
        String[] vals = {
                Settings.RES_SIZES[r] + "  (" + Settings.RES_LABELS[r] + ")",
                fps + " / " + settings.targetFps(info) + " FPS",
                ping + " ms",
                String.format(Locale.US, "%.1f Mbps", bitrate),
                String.format(Locale.US, "%.1f%%", loss),
                Settings.CODEC_LABELS[codec] + (settings.hdr && info.hdr ? "  \u00B7  HDR" : ""),
                Settings.hardwareCodec(info, codec) ? "Hardware" : "Software (slow)",
                player.dropped + " frames",
                Settings.AUDIO_LABELS[settings.audio],
                time(player.clock())};
        stats.update(line, status, keys, vals);
    }

    private static String time(long ms) {
        long s = Math.max(0, ms / 1000);
        return String.format(Locale.US, "%02d:%02d", s / 60, s % 60);
    }

    // ------------------------------------------------------------------ pause menu

    private void openMenu() {
        userPaused = true;
        player.pause();
        if (freezing) {
            h.removeCallbacks(endFreeze);
            freezing = false;
            buffering.setVisibility(GONE);
        }
        hideBanner();
        menu = buildMenu();
        addView(menu, new LayoutParams(MATCH, MATCH));
        menu.setAlpha(0f);
        menu.animate().alpha(1f).setDuration(180).start();
        Log.i(TAG, "menu opened");
    }

    private void closeMenu() {
        if (menu == null) return;
        final View m = menu;
        menu = null;
        m.animate().alpha(0f).setDuration(150).withEndAction(() -> removeView(m)).start();
        userPaused = false;
        resumeIfAllowed();
        scheduleFreeze();
        Log.i(TAG, "menu closed");
    }

    private void refreshMenu() {
        if (menu == null) return;
        removeView(menu);
        menu = buildMenu();
        addView(menu, new LayoutParams(MATCH, MATCH));
    }

    private FrameLayout buildMenu() {
        final Context c = getContext();
        FrameLayout scrim = new FrameLayout(c);
        scrim.setBackgroundColor(0xC2000000);
        scrim.setClickable(true);

        LinearLayout card = new LinearLayout(c);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(Ui.rounded(Ui.SURFACE, 22, Ui.STROKE));
        card.setPadding(Ui.dp(20), Ui.dp(16), Ui.dp(20), Ui.dp(16));
        card.setClickable(true);
        int width = getWidth() > 0 ? Math.min(Ui.dp(560), getWidth() - 2 * act.sideInset()) : Ui.dp(560);
        scrim.addView(card, new LayoutParams(width, WRAP, Gravity.CENTER));

        LinearLayout head = new LinearLayout(c);
        head.setGravity(Gravity.CENTER_VERTICAL);
        FrameLayout badge = new FrameLayout(c);
        badge.setBackground(Ui.oval(Ui.alpha(Ui.BLUE, 0.16f)));
        badge.addView(new IconView(c, IconView.PAUSE, Ui.BLUE), new LayoutParams(Ui.dp(16), Ui.dp(16), Gravity.CENTER));
        head.addView(badge, Ui.lp(Ui.dp(34), Ui.dp(34)));
        LinearLayout titles = new LinearLayout(c);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.addView(Ui.text(c, "Game paused", 18, Ui.TEXT, Ui.black()), Ui.lp(WRAP, WRAP));
        titles.addView(Ui.text(c, "GTA 6  \u00B7  " + time(player.clock()) + "  \u00B7  " + settings.summary(info),
                11.5f, Ui.TEXT_2, Ui.regular()), Ui.lp(WRAP, WRAP, 0, Ui.dp(3), 0, 0));
        LinearLayout.LayoutParams tlp = Ui.lp(0, WRAP, Ui.dp(12), 0, 0, 0);
        tlp.weight = 1f;
        head.addView(titles, tlp);
        card.addView(head, Ui.lp(MATCH, WRAP));

        card.addView(Ui.sectionLabel(c, "STREAM QUALITY"), Ui.lp(WRAP, WRAP, 0, Ui.dp(14), 0, 0));
        FlowLayout q = new FlowLayout(c, Ui.dp(6), Ui.dp(6));
        for (int i = 0; i < Settings.RES_LABELS.length; i++) {
            final int idx = i;
            int lvl = settings.levelFor(info, i == 0 ? info.recommendedRes : i);
            LinearLayout chip = Ui.choiceChip(c, Settings.RES_LABELS[i], settings.res == i, lvl);
            Ui.pressable(chip, () -> {
                settings.res = idx;
                settings.save(c);
                applySettings(true);
                refreshMenu();
            });
            q.addView(chip);
        }
        card.addView(q, Ui.lp(MATCH, WRAP, 0, Ui.dp(8), 0, 0));

        LinearLayout row = new LinearLayout(c);
        LinearLayout fpsCol = new LinearLayout(c);
        fpsCol.setOrientation(LinearLayout.VERTICAL);
        fpsCol.addView(Ui.sectionLabel(c, "FRAME RATE (FPS)"), Ui.lp(WRAP, WRAP));
        FlowLayout f = new FlowLayout(c, Ui.dp(6), Ui.dp(6));
        for (int i = 0; i < Settings.FPS_VALUES.length; i++) {
            final int idx = i;
            LinearLayout chip = Ui.choiceChip(c, String.valueOf(Settings.FPS_VALUES[i]), settings.fps == i,
                    Settings.FPS_VALUES[i] > info.refreshHz ? 1 : -1);
            Ui.pressable(chip, () -> {
                settings.fps = idx;
                settings.save(c);
                applySettings(false);
                refreshMenu();
            });
            f.addView(chip);
        }
        fpsCol.addView(f, Ui.lp(MATCH, WRAP, 0, Ui.dp(8), 0, 0));
        LinearLayout.LayoutParams fp = Ui.lp(0, WRAP);
        fp.weight = 1f;
        row.addView(fpsCol, fp);

        LinearLayout statsCol = new LinearLayout(c);
        statsCol.setOrientation(LinearLayout.VERTICAL);
        statsCol.addView(Ui.sectionLabel(c, "STATS OVERLAY"), Ui.lp(WRAP, WRAP));
        FlowLayout sflow = new FlowLayout(c, Ui.dp(6), Ui.dp(6));
        for (int i = 0; i < Settings.STATS_LABELS.length; i++) {
            final int idx = i;
            LinearLayout chip = Ui.choiceChip(c, Settings.STATS_LABELS[i], settings.stats == i, -1);
            Ui.pressable(chip, () -> {
                settings.stats = idx;
                settings.save(c);
                applySettings(false);
                refreshMenu();
            });
            sflow.addView(chip);
        }
        statsCol.addView(sflow, Ui.lp(MATCH, WRAP, 0, Ui.dp(8), 0, 0));
        LinearLayout.LayoutParams sp = Ui.lp(0, WRAP, Ui.dp(16), 0, 0, 0);
        sp.weight = 1f;
        row.addView(statsCol, sp);
        card.addView(row, Ui.lp(MATCH, WRAP, 0, Ui.dp(14), 0, 0));

        LinearLayout btns = new LinearLayout(c);
        TextView quit = Ui.text(c, "Quit game", 14, Ui.TEXT, Ui.bold());
        quit.setGravity(Gravity.CENTER);
        quit.setBackground(Ui.rounded(0x14FFFFFF, 22, 0x33FFFFFF));
        LinearLayout.LayoutParams qp = Ui.lp(0, Ui.dp(44));
        qp.weight = 1f;
        btns.addView(quit, qp);
        Ui.pressable(quit, act::quitToHome);
        TextView resume = Ui.solidButton(c, "Resume");
        LinearLayout.LayoutParams rp = Ui.lp(0, Ui.dp(44), Ui.dp(10), 0, 0, 0);
        rp.weight = 1f;
        btns.addView(resume, rp);
        Ui.pressable(resume, this::closeMenu);
        card.addView(btns, Ui.lp(MATCH, WRAP, 0, Ui.dp(16), 0, 0));
        return scrim;
    }

    // ------------------------------------------------------------------ end of session

    private void endSession() {
        if (ended || released) return;
        ended = true;
        h.removeCallbacksAndMessages(null);
        player.pause();
        act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (menu != null) {
            removeView(menu);
            menu = null;
        }
        if (banner != null) {
            removeView(banner);
            banner = null;
        }
        freezing = false;
        buffering.setVisibility(GONE);
        toast.setAlpha(0f);
        if (launch.getVisibility() == VISIBLE) launch.animate().alpha(0f).setDuration(300).start();
        pad.freeze();
        pad.animate().alpha(0f).setDuration(300).start();
        stats.animate().alpha(0f).setDuration(300).start();
        showEndError();
    }

    /** Most of the time "Device Not Compatible"; sometimes "Storage Full". */
    private void showEndError() {
        boolean storage = rnd.nextFloat() < 0.4f;
        OverlayDialog err;
        if (storage) {
            double free = info.freeBytes / 1e9;
            if (free <= 0.1) free = 0.6 + rnd.nextFloat() * 2;
            double need = free + 3.5 + rnd.nextFloat() * 6;
            err = new OverlayDialog(getContext(), IconView.STORAGE, Ui.AMBER, "Storage Full",
                    "Your " + info.name + " doesn't have enough free space for the GTA 6 cloud cache. "
                            + "Clean your device storage to continue.",
                    String.format(Locale.US, "Required: %.1f GB  \u00B7  Available: %.1f GB", need, free),
                    "OK", act::crashExit, null, null);
        } else {
            String code = String.format(Locale.US, "Error code: GML-0x%06X", (info.model.hashCode() & 0x7FFFFFFF) % 0xFFFFFF);
            err = new OverlayDialog(getContext(), IconView.ALERT, Ui.RED, "Device Not Compatible",
                    "Your " + info.name + " does not meet the minimum requirements to continue streaming GTA 6.",
                    code, "OK", act::crashExit, null, null);
        }
        addView(err, new LayoutParams(MATCH, MATCH));
        err.show();
        Log.i(TAG, "error dialog: " + (storage ? "storage" : "compat"));
    }

    void release() {
        if (released) return;
        released = true;
        h.removeCallbacksAndMessages(null);
        player.release();
        if (surface != null) {
            surface.release();
            surface = null;
        }
        act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    protected void onDetachedFromWindow() {
        release();
        super.onDetachedFromWindow();
    }

    // ------------------------------------------------------------------ video surface

    /** 16:9 stream: Fit keeps black bars on wide phones, Fill crops to cover the screen. */
    private void fitVideo() {
        int vw = tv.getWidth(), vh = tv.getHeight();
        if (vw == 0 || vh == 0) return;
        float s = settings.fit == 1 ? Math.max(vw / 16f, vh / 9f) : Math.min(vw / 16f, vh / 9f);
        float sx = 16f * s / vw, sy = 9f * s / vh;
        Matrix m = new Matrix();
        m.setScale(sx, sy, vw / 2f, vh / 2f);
        tv.setTransform(m);
    }

    @Override
    public void onSurfaceTextureAvailable(SurfaceTexture st, int w, int hh) {
        if (released) return;
        surface = new Surface(st);
        player.setSurface(surface);
        fitVideo();
        if (!started) maybeStart();
        else resumeIfAllowed();
    }

    @Override
    public void onSurfaceTextureSizeChanged(SurfaceTexture st, int w, int hh) {
        fitVideo();
    }

    @Override
    public boolean onSurfaceTextureDestroyed(SurfaceTexture st) {
        player.pause();
        player.setSurface(null);
        if (surface != null) {
            surface.release();
            surface = null;
        }
        return true;
    }

    @Override
    public void onSurfaceTextureUpdated(SurfaceTexture st) {
    }
}
