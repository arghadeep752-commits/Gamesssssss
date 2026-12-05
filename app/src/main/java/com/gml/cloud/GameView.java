package com.gml.cloud;

import static com.gml.cloud.Ui.MATCH;
import static com.gml.cloud.Ui.WRAP;

import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.animation.DecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Game page: full-bleed art, details and the big PLAY button. */
final class GameView extends FrameLayout {
    private final TextView desc;
    private final LinearLayout col;

    GameView(MainActivity a, DeviceInfo info, Settings s) {
        super(a);
        setBackgroundColor(Ui.BG);
        int side = a.sideInset();

        ImageView art = new ImageView(a);
        Ui.focusCrop(art, Ui.asset(a, "cover.jpg"), 0.66f, 0.30f);
        addView(art, new LayoutParams(MATCH, MATCH));
        View s1 = new View(a);
        s1.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0xFA05080F, 0xE605080F, 0x6605080F, 0x0005080F}));
        addView(s1, new LayoutParams(MATCH, MATCH));
        View s2 = new View(a);
        s2.setBackground(new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP,
                new int[]{0xCC05080F, 0x0005080F, 0x0005080F}));
        addView(s2, new LayoutParams(MATCH, MATCH));

        FrameLayout back = new FrameLayout(a);
        back.setBackground(Ui.rounded(0x4D000000, 21, 0x40FFFFFF));
        back.addView(new IconView(a, IconView.BACK, Ui.TEXT), new LayoutParams(Ui.dp(20), Ui.dp(20), Gravity.CENTER));
        LayoutParams bp = new LayoutParams(Ui.dp(42), Ui.dp(42), Gravity.TOP | Gravity.LEFT);
        bp.setMargins(side, Ui.dp(14), 0, 0);
        addView(back, bp);
        Ui.pressable(back, a::backToHome);

        col = new LinearLayout(a);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_VERTICAL);
        LayoutParams colp = new LayoutParams(Ui.dp(430), MATCH, Gravity.LEFT);
        colp.setMargins(side + Ui.dp(4), Ui.dp(60), 0, Ui.dp(10));
        addView(col, colp);

        TextView label = Ui.text(a, "NOW STREAMING", 11, Ui.YELLOW, Ui.bold());
        label.setLetterSpacing(0.16f);
        col.addView(label, Ui.lp(WRAP, WRAP));
        col.addView(Ui.text(a, "GTA 6", 52, Ui.TEXT, Ui.black()), Ui.lp(WRAP, WRAP, 0, Ui.dp(8), 0, 0));
        col.addView(Ui.text(a, "Action-Adventure  \u00B7  Open World  \u00B7  18+", 13, Ui.TEXT_2, Ui.regular()),
                Ui.lp(WRAP, WRAP, 0, Ui.dp(8), 0, 0));
        desc = Ui.text(a, "Explore a huge, living open world streamed live from GML Cloud servers to your phone. "
                + "No download, no install \u2014 just press play.", 13.5f, 0xFFC3CBDD, Ui.regular());
        desc.setLineSpacing(Ui.dpf(3), 1f);
        desc.setMaxLines(2);
        desc.setEllipsize(TextUtils.TruncateAt.END);
        col.addView(desc, Ui.lp(MATCH, WRAP, 0, Ui.dp(12), Ui.dp(10), 0));

        LinearLayout chips = new LinearLayout(a);
        String[] cs = {Settings.RES_LABELS[s.resolvedRes(info)], s.targetFps(info) + " FPS",
                Settings.CODEC_LABELS[s.resolvedCodec()], "PS layout"};
        for (int i = 0; i < cs.length; i++) {
            chips.addView(Ui.chip(a, cs[i]), Ui.lp(WRAP, WRAP, i == 0 ? 0 : Ui.dp(6), 0, 0, 0));
        }
        col.addView(chips, Ui.lp(WRAP, WRAP, 0, Ui.dp(14), 0, 0));

        LinearLayout play = new LinearLayout(a);
        play.setGravity(Gravity.CENTER);
        play.setBackground(Ui.gradient(GradientDrawable.Orientation.LEFT_RIGHT, new int[]{Ui.BLUE, Ui.BLUE_DARK}, 26));
        play.setElevation(Ui.dpf(10));
        play.setMinimumWidth(Ui.dp(200));
        play.setPadding(Ui.dp(28), 0, Ui.dp(32), 0);
        play.addView(new IconView(a, IconView.PLAY, Ui.TEXT), Ui.lp(Ui.dp(18), Ui.dp(18)));
        TextView pt = Ui.text(a, "PLAY", 16, Ui.TEXT, Ui.black());
        pt.setLetterSpacing(0.14f);
        play.addView(pt, Ui.lp(WRAP, WRAP, Ui.dp(10), 0, 0, 0));
        LinearLayout actions = new LinearLayout(a);
        actions.setGravity(Gravity.CENTER_VERTICAL);
        actions.addView(play, Ui.lp(WRAP, Ui.dp(52)));
        Ui.pressable(play, a::startGame);
        LinearLayout tune = new LinearLayout(a);
        tune.setGravity(Gravity.CENTER);
        tune.setBackground(Ui.rounded(0x1FFFFFFF, 26, 0x33FFFFFF));
        tune.setPadding(Ui.dp(18), 0, Ui.dp(20), 0);
        tune.setContentDescription("Stream settings");
        tune.addView(new IconView(a, IconView.GEAR, Ui.TEXT), Ui.lp(Ui.dp(18), Ui.dp(18)));
        tune.addView(Ui.text(a, "Stream settings", 13.5f, Ui.TEXT, Ui.medium()), Ui.lp(WRAP, WRAP, Ui.dp(8), 0, 0, 0));
        actions.addView(tune, Ui.lp(WRAP, Ui.dp(52), Ui.dp(10), 0, 0, 0));
        Ui.pressable(tune, a::openSettings);
        col.addView(actions, Ui.lp(WRAP, WRAP, 0, Ui.dp(20), 0, 0));

        int level = s.levelFor(info, s.resolvedRes(info));
        String res = Settings.RES_LABELS[s.resolvedRes(info)];
        LinearLayout dev = new LinearLayout(a);
        dev.setGravity(Gravity.CENTER_VERTICAL);
        View dot = new View(a);
        dot.setBackground(Ui.oval(level == 0 ? Ui.GREEN : (level == 1 ? Ui.AMBER : Ui.RED)));
        dev.addView(dot, Ui.lp(Ui.dp(7), Ui.dp(7)));
        String status = level == 0 ? "Optimized for " + info.name + "  \u00B7  " + info.network
                : (level == 1 ? res + " may stutter on your " + info.name
                : "Heavy lag expected at " + res + " on your " + info.name);
        TextView dt = Ui.text(a, status, 11.5f, level == 0 ? Ui.TEXT_2 : (level == 1 ? Ui.AMBER : Ui.RED), Ui.regular());
        dt.setSingleLine(true);
        dt.setEllipsize(TextUtils.TruncateAt.END);
        dev.addView(dt, Ui.lp(WRAP, WRAP, Ui.dp(8), 0, 0, 0));
        col.addView(dev, Ui.lp(WRAP, WRAP, 0, Ui.dp(12), 0, 0));
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        col.setAlpha(0f);
        col.setTranslationX(-Ui.dpf(16));
        col.animate().alpha(1f).translationX(0f).setStartDelay(100).setDuration(420)
                .setInterpolator(new DecelerateInterpolator()).start();
    }

    @Override
    protected void onSizeChanged(int w, int h, int ow, int oh) {
        super.onSizeChanged(w, h, ow, oh);
        final boolean compact = h < Ui.dp(340);
        post(() -> desc.setVisibility(compact ? GONE : VISIBLE));
    }
}
