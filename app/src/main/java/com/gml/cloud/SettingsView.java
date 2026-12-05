package com.gml.cloud;

import static com.gml.cloud.Ui.MATCH;
import static com.gml.cloud.Ui.WRAP;

import android.content.res.ColorStateList;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;

import java.util.Locale;

/**
 * Settings: stream quality (Auto to 8K, FPS, bitrate, codec, HDR), performance, controller,
 * display and HUD, audio, and a device page with real capabilities and one-tap optimisation.
 * Every choice shows whether it runs smoothly on this phone (green / amber / red).
 */
final class SettingsView extends FrameLayout {
    interface Pick {
        void on(int value);
    }

    interface Flip {
        void on(boolean value);
    }

    private static final String DOT = "  \u00B7  ";
    private static final String[] CATS = {"Video quality", "Performance", "Controls", "Display & HUD", "Audio", "Device"};

    private final DeviceInfo info;
    private final Settings s;
    private final LinearLayout nav;
    private final ScrollView scroll;
    private final LinearLayout page;
    private final TextView footer;
    private final View footerDot;
    private final TextView optimize;
    private int cat;

    SettingsView(MainActivity a, DeviceInfo info, Settings settings) {
        super(a);
        this.info = info;
        s = settings;
        setBackgroundColor(Ui.BG);
        int side = a.sideInset();

        LinearLayout root = new LinearLayout(a);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(side, Ui.dp(10), side, Ui.dp(10));
        addView(root, new LayoutParams(MATCH, MATCH));

        // Top bar
        LinearLayout bar = new LinearLayout(a);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        FrameLayout back = Ui.iconButton(a, IconView.BACK, "Back");
        bar.addView(back, Ui.lp(Ui.dp(40), Ui.dp(40)));
        Ui.pressable(back, a::closeSettings);
        LinearLayout titles = new LinearLayout(a);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.addView(Ui.text(a, "Settings", 21, Ui.TEXT, Ui.black()), Ui.lp(WRAP, WRAP));
        titles.addView(Ui.text(a, "Cloud streaming" + DOT + info.name, 11.5f, Ui.TEXT_3, Ui.medium()),
                Ui.lp(WRAP, WRAP, 0, Ui.dp(3), 0, 0));
        LinearLayout.LayoutParams tp = Ui.lp(0, WRAP, Ui.dp(12), 0, 0, 0);
        tp.weight = 1f;
        bar.addView(titles, tp);
        optimize = Ui.outlineButton(a, "Optimize for " + info.name);
        optimize.setSingleLine(true);
        optimize.setEllipsize(TextUtils.TruncateAt.END);
        optimize.setMaxWidth(Ui.dp(260));
        bar.addView(optimize, Ui.lp(WRAP, WRAP));
        Ui.pressable(optimize, this::optimizeNow);
        root.addView(bar, Ui.lp(MATCH, Ui.dp(48)));

        // Body: categories on the left, options on the right
        LinearLayout body = new LinearLayout(a);
        LinearLayout.LayoutParams bp = Ui.lp(MATCH, 0, 0, Ui.dp(10), 0, 0);
        bp.weight = 1f;
        root.addView(body, bp);

        ScrollView navScroll = new ScrollView(a);
        navScroll.setVerticalScrollBarEnabled(false);
        nav = new LinearLayout(a);
        nav.setOrientation(LinearLayout.VERTICAL);
        navScroll.addView(nav, new LayoutParams(MATCH, WRAP));
        body.addView(navScroll, Ui.lp(Ui.dp(172), MATCH));

        LinearLayout right = new LinearLayout(a);
        right.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams rp = Ui.lp(0, MATCH, Ui.dp(14), 0, 0, 0);
        rp.weight = 1f;
        body.addView(right, rp);

        scroll = new ScrollView(a);
        scroll.setVerticalScrollBarEnabled(false);
        page = new LinearLayout(a);
        page.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(page, new LayoutParams(MATCH, WRAP));
        LinearLayout.LayoutParams sp = Ui.lp(MATCH, 0);
        sp.weight = 1f;
        right.addView(scroll, sp);

        LinearLayout foot = new LinearLayout(a);
        foot.setGravity(Gravity.CENTER_VERTICAL);
        foot.setBackground(Ui.rounded(Ui.SURFACE_2, 12, Ui.STROKE));
        foot.setPadding(Ui.dp(12), Ui.dp(8), Ui.dp(12), Ui.dp(8));
        footerDot = new View(a);
        foot.addView(footerDot, Ui.lp(Ui.dp(8), Ui.dp(8)));
        footer = Ui.text(a, "", 12, Ui.TEXT, Ui.medium());
        footer.setSingleLine(true);
        footer.setEllipsize(TextUtils.TruncateAt.END);
        foot.addView(footer, Ui.lp(MATCH, WRAP, Ui.dp(9), 0, 0, 0));
        right.addView(foot, Ui.lp(MATCH, WRAP, 0, Ui.dp(8), 0, 0));

        show(0);
    }

    // ------------------------------------------------------------------ navigation

    private void show(int idx) {
        final int y = idx == cat ? scroll.getScrollY() : 0;
        cat = idx;
        buildNav();
        page.removeAllViews();
        switch (idx) {
            case 0:
                videoPage();
                break;
            case 1:
                performancePage();
                break;
            case 2:
                controlsPage();
                break;
            case 3:
                displayPage();
                break;
            case 4:
                audioPage();
                break;
            default:
                devicePage();
                break;
        }
        updateFooter();
        scroll.post(() -> scroll.scrollTo(0, y));
    }

    private void changed() {
        s.save(getContext());
        show(cat);
    }

    private void buildNav() {
        nav.removeAllViews();
        for (int i = 0; i < CATS.length; i++) {
            final int idx = i;
            boolean sel = i == cat;
            TextView t = Ui.text(getContext(), CATS[i], 13.5f, sel ? Ui.TEXT : Ui.TEXT_2, sel ? Ui.bold() : Ui.medium());
            t.setGravity(Gravity.CENTER_VERTICAL);
            t.setPadding(Ui.dp(14), 0, Ui.dp(10), 0);
            if (sel) t.setBackground(Ui.rounded(Ui.alpha(Ui.BLUE, 0.18f), 12));
            Ui.pressable(t, () -> show(idx));
            nav.addView(t, Ui.lp(MATCH, Ui.dp(40), 0, 0, 0, Ui.dp(4)));
        }
    }

    // ------------------------------------------------------------------ pages

    private void videoPage() {
        int r = s.resolvedRes(info);
        int lvl = s.levelFor(info, r);
        int[] levels = new int[Settings.RES_LABELS.length];
        for (int i = 0; i < levels.length; i++) levels[i] = s.levelFor(info, i == 0 ? info.recommendedRes : i);
        int chosen = s.res == 0 ? info.recommendedRes : s.res;
        String desc;
        int col;
        if (s.dataSaver && !info.wifi && chosen > 2) {
            desc = "Data saver limits mobile-data streams to 480p.";
            col = Ui.AMBER;
        } else if (lvl == 2) {
            desc = "Your " + info.chipName + " can't handle " + Settings.RES_LABELS[r]
                    + " smoothly. Expect heavy lag and buffering.";
            col = Ui.RED;
        } else if (lvl == 1) {
            desc = Settings.RES_LABELS[r] + " may stutter on your " + info.name + ".";
            col = Ui.AMBER;
        } else if (s.res == 0) {
            desc = "Picks the best quality for your " + info.name + " and network. Now: " + Settings.RES_LABELS[r] + ".";
            col = Ui.TEXT_2;
        } else if (r > info.displayRes) {
            desc = "Runs smoothly, but your " + info.displayLabel + " screen shows up to "
                    + Settings.RES_LABELS[info.displayRes] + ".";
            col = Ui.TEXT_2;
        } else {
            desc = "Runs smoothly on your " + info.name + ".";
            col = Ui.GREEN;
        }
        choice("Stream resolution", desc, col, Settings.RES_LABELS, s.res, levels, v -> s.res = v);

        int[] fl = new int[Settings.FPS_VALUES.length];
        for (int i = 0; i < fl.length; i++) fl[i] = Settings.FPS_VALUES[i] > info.refreshHz ? 1 : 0;
        boolean overFps = Settings.FPS_VALUES[s.fps] > info.refreshHz;
        String fd = "Your display refreshes at up to " + info.refreshHz + " Hz.";
        if (s.mode == 0) fd += " Battery saver caps the stream at 30 FPS.";
        else if (overFps) fd += " Frames above " + info.refreshHz + " FPS can't be shown.";
        choice("Frame rate", fd, overFps ? Ui.AMBER : Ui.TEXT_2, Settings.FPS_LABELS, s.fps, fl, v -> s.fps = v);

        int[] bl = new int[Settings.BITRATE_LABELS.length];
        for (int i = 0; i < bl.length; i++) {
            bl[i] = i == 0 ? -1 : ((!info.wifi && Settings.BITRATE_VALUES[i] >= 35) ? 1 : 0);
        }
        String bd = String.format(Locale.US,
                "Higher bitrate gives a sharper picture and uses more data. Now %d Mbps (about %.1f GB per hour).",
                s.bitrateMbps(info), s.gbPerHour(info));
        choice("Bitrate", bd, Ui.TEXT_2, Settings.BITRATE_LABELS, s.bitrate, bl, v -> s.bitrate = v);

        int[] cl = {-1, 0, info.hevcHw ? 0 : 1, info.av1Hw ? 0 : 2};
        String cd = "Decoding on your phone:  H.264 hardware" + DOT + "H.265 " + (info.hevcHw ? "hardware" : "software")
                + DOT + "AV1 " + (info.av1Hw ? "hardware" : "software");
        choice("Video codec", cd, Ui.TEXT_2, Settings.CODEC_LABELS, s.codec, cl, v -> s.codec = v);

        toggle("HDR", info.hdr ? "Richer colour and contrast on your HDR display." : "Your display doesn't support HDR.",
                info.hdr ? Ui.TEXT_2 : Ui.TEXT_3, s.hdr && info.hdr, info.hdr, v -> s.hdr = v);
    }

    private void performancePage() {
        String[] md = {
                "Caps the stream at 30 FPS and lowers clocks to save battery.",
                "Best balance of picture quality, smoothness and battery.",
                "Keeps the stream at full clocks for the smoothest play. Uses more battery and may warm your phone."};
        choice("Performance mode", md[s.mode], Ui.TEXT_2, Settings.MODE_LABELS, s.mode, null, v -> s.mode = v);
        toggle("Low latency mode", "Prioritises fast input response over picture stability.", Ui.TEXT_2,
                s.lowLatency, true, v -> s.lowLatency = v);
        toggle("V-Sync", "Prevents screen tearing. May add a few milliseconds of delay.", Ui.TEXT_2,
                s.vsync, true, v -> s.vsync = v);
        toggle("Data saver", "Limits streams on mobile data to 480p (about 2 GB per hour).", Ui.TEXT_2,
                s.dataSaver, true, v -> s.dataSaver = v);
        toggle("Lag warnings", "Suggests better settings when your phone struggles during a game.", Ui.TEXT_2,
                s.warnings, true, v -> s.warnings = v);
    }

    private void controlsPage() {
        toggle("Touch controls", "Show the PS5-style on-screen controller.", Ui.TEXT_2, s.controls, true,
                v -> s.controls = v);
        slider("Controller opacity", "How solid the on-screen buttons look over the game.", 20, 100, s.opacity, "%",
                v -> s.opacity = v);
        choice("Controller size", "Larger buttons are easier to hit on small screens.", Ui.TEXT_2,
                Settings.SIZE_LABELS, s.size, null, v -> s.size = v);
        toggle("Haptic feedback", "A short vibration when you press a button.", Ui.TEXT_2, s.haptics, true,
                v -> s.haptics = v);
        LinearLayout c = card();
        head(c, "Layout", "PlayStation (DualSense): L1, L2, R1, R2, D-pad, two analog sticks, triangle, circle, "
                + "cross, square, Create and Options.", Ui.TEXT_2);
    }

    private void displayPage() {
        String[] sd = {
                "Hidden during gameplay.",
                "Resolution, frame rate and latency in one line.",
                "Full details: bitrate, packet loss, codec, dropped frames and more."};
        choice("Stream stats overlay", sd[s.stats], Ui.TEXT_2, Settings.STATS_LABELS, s.stats, null, v -> s.stats = v);
        choice("Screen fit", "Fit shows the whole picture with black bars. Fill crops it to cover your "
                + info.aspectLabel + " screen.", Ui.TEXT_2, Settings.FIT_LABELS, s.fit, null, v -> s.fit = v);
    }

    private void audioPage() {
        slider("Game volume", "Volume of the game stream.", 0, 100, s.volume, "%", v -> s.volume = v);
        choice("Audio output", "Surround sound is mixed down for your phone speaker or headphones.", Ui.TEXT_2,
                Settings.AUDIO_LABELS, s.audio, null, v -> s.audio = v);
    }

    private void devicePage() {
        LinearLayout c1 = card();
        LinearLayout head = new LinearLayout(getContext());
        head.setGravity(Gravity.CENTER_VERTICAL);
        FrameLayout badge = new FrameLayout(getContext());
        badge.setBackground(Ui.oval(Ui.alpha(Ui.BLUE, 0.16f)));
        badge.addView(new IconView(getContext(), IconView.PHONE, Ui.BLUE),
                new LayoutParams(Ui.dp(20), Ui.dp(20), Gravity.CENTER));
        head.addView(badge, Ui.lp(Ui.dp(40), Ui.dp(40)));
        LinearLayout t = new LinearLayout(getContext());
        t.setOrientation(LinearLayout.VERTICAL);
        TextView nm = Ui.text(getContext(), info.name, 17, Ui.TEXT, Ui.black());
        nm.setSingleLine(true);
        nm.setEllipsize(TextUtils.TruncateAt.END);
        t.addView(nm, Ui.lp(WRAP, WRAP));
        t.addView(Ui.text(getContext(), info.maker + DOT + info.model, 12, Ui.TEXT_2, Ui.regular()),
                Ui.lp(WRAP, WRAP, 0, Ui.dp(4), 0, 0));
        LinearLayout.LayoutParams tl = Ui.lp(0, WRAP, Ui.dp(12), 0, 0, 0);
        tl.weight = 1f;
        head.addView(t, tl);
        TextView cls = Ui.text(getContext(), Settings.CLASS_LABELS[info.deviceClass].toUpperCase(Locale.US), 10,
                Ui.YELLOW, Ui.bold());
        cls.setLetterSpacing(0.12f);
        cls.setBackground(Ui.rounded(Ui.alpha(Ui.YELLOW, 0.14f), 6));
        cls.setPadding(Ui.dp(8), Ui.dp(4), Ui.dp(8), Ui.dp(4));
        head.addView(cls, Ui.lp(WRAP, WRAP));
        c1.addView(head, Ui.lp(MATCH, WRAP, 0, 0, 0, Ui.dp(8)));
        infoRow(c1, "Android", info.android, Ui.TEXT);
        infoRow(c1, "Processor", info.chip, Ui.TEXT);
        infoRow(c1, "GPU", info.gpu, Ui.TEXT);
        infoRow(c1, "Memory", info.ram, Ui.TEXT);
        infoRow(c1, "Display", info.display + DOT + info.displayLabel + DOT + info.aspectLabel, Ui.TEXT);
        infoRow(c1, "HDR", info.hdr ? "Supported" : "Not supported", info.hdr ? Ui.GREEN : Ui.TEXT_2);
        infoRow(c1, "Max decode", info.maxDecodeLabel, Ui.TEXT);
        infoRow(c1, "Hardware codecs", info.hwCodecs, Ui.TEXT);
        infoRow(c1, "Video decoder", info.avcDecoder.isEmpty() ? "System default" : info.avcDecoder, Ui.TEXT);
        infoRow(c1, "Network", info.network, info.online ? Ui.TEXT : Ui.AMBER);
        infoRow(c1, "Storage", info.storage, Ui.TEXT);

        LinearLayout c2 = card();
        LinearLayout row = head(c2, "Recommended for your " + info.name,
                Settings.recommendedSummary(info) + DOT + "H.264", Ui.GREEN);
        TextView apply = Ui.solidButton(getContext(), "Apply");
        row.addView(apply, Ui.lp(WRAP, WRAP, Ui.dp(12), 0, 0, 0));
        Ui.pressable(apply, this::optimizeNow);
    }

    // ------------------------------------------------------------------ row builders

    private LinearLayout card() {
        LinearLayout r = new LinearLayout(getContext());
        r.setOrientation(LinearLayout.VERTICAL);
        r.setBackground(Ui.rounded(Ui.SURFACE, 16, Ui.STROKE));
        r.setPadding(Ui.dp(16), Ui.dp(13), Ui.dp(16), Ui.dp(14));
        page.addView(r, Ui.lp(MATCH, WRAP, 0, 0, 0, Ui.dp(10)));
        return r;
    }

    /** Title and description on the left; returns the row so a control can be added on the right. */
    private LinearLayout head(LinearLayout card, String title, String desc, int descColor) {
        LinearLayout row = new LinearLayout(getContext());
        row.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout texts = new LinearLayout(getContext());
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.addView(Ui.text(getContext(), title, 14.5f, Ui.TEXT, Ui.medium()), Ui.lp(WRAP, WRAP));
        if (desc != null) {
            TextView d = Ui.text(getContext(), desc, 12f, descColor, Ui.regular());
            d.setLineSpacing(Ui.dpf(2), 1f);
            texts.addView(d, Ui.lp(MATCH, WRAP, 0, Ui.dp(4), 0, 0));
        }
        LinearLayout.LayoutParams tp = Ui.lp(0, WRAP);
        tp.weight = 1f;
        row.addView(texts, tp);
        card.addView(row, Ui.lp(MATCH, WRAP));
        return row;
    }

    private void choice(String title, String desc, int descColor, String[] labels, int selected, int[] levels,
                        final Pick pick) {
        LinearLayout card = card();
        head(card, title, desc, descColor);
        FlowLayout flow = new FlowLayout(getContext(), Ui.dp(6), Ui.dp(6));
        for (int i = 0; i < labels.length; i++) {
            final int idx = i;
            LinearLayout chip = Ui.choiceChip(getContext(), labels[i], i == selected, levels == null ? -1 : levels[i]);
            Ui.pressable(chip, () -> {
                pick.on(idx);
                changed();
            });
            flow.addView(chip);
        }
        card.addView(flow, Ui.lp(MATCH, WRAP, 0, Ui.dp(10), 0, 0));
    }

    private void toggle(String title, String desc, int descColor, boolean on, boolean enabled, final Flip flip) {
        LinearLayout card = card();
        LinearLayout row = head(card, title, desc, descColor);
        final ToggleView tg = new ToggleView(getContext(), on);
        row.addView(tg, Ui.lp(Ui.dp(44), Ui.dp(26), Ui.dp(12), 0, 0, 0));
        if (!enabled) {
            card.setAlpha(0.5f);
            return;
        }
        Ui.pressable(card, () -> {
            boolean v = !tg.isOn();
            tg.setOn(v);
            flip.on(v);
            s.save(getContext());
            postDelayed(() -> show(cat), 220);
        });
    }

    private void slider(String title, String desc, final int min, int max, int value, final String suffix,
                        final Pick pick) {
        LinearLayout card = card();
        LinearLayout row = head(card, title, desc, Ui.TEXT_2);
        final TextView val = Ui.text(getContext(), value + suffix, 13.5f, Ui.TEXT, Ui.bold());
        row.addView(val, Ui.lp(WRAP, WRAP, Ui.dp(12), 0, 0, 0));
        SeekBar sb = new SeekBar(getContext());
        sb.setMax(max - min);
        sb.setProgress(value - min);
        sb.setProgressTintList(ColorStateList.valueOf(Ui.BLUE));
        sb.setThumbTintList(ColorStateList.valueOf(0xFFFFFFFF));
        sb.setProgressBackgroundTintList(ColorStateList.valueOf(0x40FFFFFF));
        sb.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar b, int p, boolean fromUser) {
                val.setText((p + min) + suffix);
            }

            @Override
            public void onStartTrackingTouch(SeekBar b) {
            }

            @Override
            public void onStopTrackingTouch(SeekBar b) {
                pick.on(b.getProgress() + min);
                s.save(getContext());
                updateFooter();
            }
        });
        card.addView(sb, Ui.lp(MATCH, WRAP, 0, Ui.dp(8), 0, 0));
    }

    private void infoRow(LinearLayout card, String label, String value, int color) {
        LinearLayout row = new LinearLayout(getContext());
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.addView(Ui.text(getContext(), label, 12.5f, Ui.TEXT_2, Ui.regular()), Ui.lp(Ui.dp(124), WRAP));
        TextView v = Ui.text(getContext(), value, 12.5f, color, Ui.medium());
        v.setSingleLine(true);
        v.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams vp = Ui.lp(0, WRAP);
        vp.weight = 1f;
        row.addView(v, vp);
        card.addView(row, Ui.lp(MATCH, Ui.dp(28)));
    }

    private void optimizeNow() {
        s.applyRecommended(info);
        s.save(getContext());
        show(cat);
        optimize.setText("Optimized");
        postDelayed(() -> optimize.setText("Optimize for " + info.name), 1600);
    }

    private void updateFooter() {
        int r = s.resolvedRes(info);
        int lvl = s.levelFor(info, r);
        footerDot.setBackground(Ui.oval(lvl == 0 ? Ui.GREEN : (lvl == 1 ? Ui.AMBER : Ui.RED)));
        String status = lvl == 0 ? "Smooth on your " + info.name
                : (lvl == 1 ? "May stutter on your " + info.name : "Heavy lag expected on your " + info.name);
        footer.setText(String.format(Locale.US, "%s  \u00B7  ~%.1f GB/hour  \u00B7  %s",
                s.summary(info), s.gbPerHour(info), status));
    }
}
