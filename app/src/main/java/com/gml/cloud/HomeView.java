package com.gml.cloud;

import static com.gml.cloud.Ui.MATCH;
import static com.gml.cloud.Ui.WRAP;

import android.content.Context;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.animation.DecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Home: brand bar, detected device, and the featured game card (GTA 6). */
final class HomeView extends FrameLayout {
    private final FrameLayout card;

    HomeView(MainActivity a, DeviceInfo info, Settings s) {
        super(a);
        setBackgroundColor(Ui.BG);
        int side = a.sideInset();

        View topGlow = new View(a);
        topGlow.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0x221F8CFF, 0x001F8CFF}));
        addView(topGlow, new LayoutParams(MATCH, Ui.dp(180), Gravity.TOP));

        LinearLayout col = new LinearLayout(a);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(side, Ui.dp(12), side, Ui.dp(18));
        addView(col, new LayoutParams(MATCH, MATCH));

        // Top bar
        LinearLayout bar = new LinearLayout(a);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        ImageView logo = new ImageView(a);
        logo.setImageBitmap(Ui.asset(a, "logo.png"));
        logo.setAdjustViewBounds(true);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        bar.addView(logo, Ui.lp(WRAP, Ui.dp(38)));
        LinearLayout brand = new LinearLayout(a);
        brand.setOrientation(LinearLayout.VERTICAL);
        TextView t1 = Ui.text(a, "GML CLOUD", 16, Ui.TEXT, Ui.black());
        t1.setLetterSpacing(0.06f);
        brand.addView(t1, Ui.lp(WRAP, WRAP));
        brand.addView(Ui.text(a, "Cloud Gaming", 11, Ui.TEXT_3, Ui.medium()), Ui.lp(WRAP, WRAP, 0, Ui.dp(3), 0, 0));
        bar.addView(brand, Ui.lp(WRAP, WRAP, Ui.dp(10), 0, 0, 0));
        LinearLayout.LayoutParams sp = Ui.lp(0, 1);
        sp.weight = 1f;
        bar.addView(new View(a), sp);
        int netIcon = info.wifi ? IconView.WIFI : (info.online ? IconView.SIGNAL : IconView.OFFLINE);
        bar.addView(pill(a, netIcon, info.network, info.online ? Ui.TEXT : Ui.AMBER, false), Ui.lp(WRAP, WRAP));
        bar.addView(pill(a, IconView.PHONE, info.name, Ui.TEXT, true), Ui.lp(WRAP, WRAP, Ui.dp(8), 0, 0, 0));
        FrameLayout gear = Ui.iconButton(a, IconView.GEAR, "Settings");
        bar.addView(gear, Ui.lp(Ui.dp(38), Ui.dp(38), Ui.dp(8), 0, 0, 0));
        Ui.pressable(gear, a::openSettings);
        col.addView(bar, Ui.lp(MATCH, Ui.dp(48)));

        TextView label = Ui.text(a, "FEATURED", 11, Ui.TEXT_3, Ui.bold());
        label.setLetterSpacing(0.18f);
        col.addView(label, Ui.lp(WRAP, WRAP, Ui.dp(4), Ui.dp(12), 0, Ui.dp(10)));

        // Featured game card
        card = new FrameLayout(a);
        card.setBackground(Ui.rounded(Ui.SURFACE, 22));
        Ui.clipRound(card, 22);
        LinearLayout.LayoutParams cp = Ui.lp(MATCH, 0);
        cp.weight = 1f;
        col.addView(card, cp);

        ImageView art = new ImageView(a);
        Ui.focusCrop(art, Ui.asset(a, "cover.jpg"), 0.62f, 0.30f);
        card.addView(art, new LayoutParams(MATCH, MATCH));
        View shade = new View(a);
        shade.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0xF205080F, 0xC405080F, 0x2605080F, 0x0005080F}));
        card.addView(shade, new LayoutParams(MATCH, MATCH));
        View shadeB = new View(a);
        shadeB.setBackground(new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP,
                new int[]{0x9905080F, 0x0005080F}));
        card.addView(shadeB, new LayoutParams(MATCH, MATCH));

        LinearLayout txt = new LinearLayout(a);
        txt.setOrientation(LinearLayout.VERTICAL);
        txt.setGravity(Gravity.CENTER_VERTICAL);
        txt.setPadding(Ui.dp(26), Ui.dp(18), Ui.dp(26), Ui.dp(18));
        card.addView(txt, new LayoutParams(MATCH, MATCH));

        TextView tag = Ui.text(a, "CLOUD READY", 10.5f, Ui.YELLOW, Ui.bold());
        tag.setLetterSpacing(0.14f);
        tag.setBackground(Ui.rounded(Ui.alpha(Ui.YELLOW, 0.14f), 6));
        tag.setPadding(Ui.dp(8), Ui.dp(4), Ui.dp(8), Ui.dp(4));
        txt.addView(tag, Ui.lp(WRAP, WRAP));
        TextView title = Ui.text(a, "GTA 6", 46, Ui.TEXT, Ui.black());
        txt.addView(title, Ui.lp(WRAP, WRAP, 0, Ui.dp(12), 0, 0));
        txt.addView(Ui.text(a, "Action  \u00B7  Open World  \u00B7  18+", 13, Ui.TEXT_2, Ui.regular()),
                Ui.lp(WRAP, WRAP, 0, Ui.dp(8), 0, 0));
        LinearLayout chips = new LinearLayout(a);
        String[] cs = {Settings.RES_LABELS[s.resolvedRes(info)], s.targetFps(info) + " FPS", "PS controls"};
        for (int i = 0; i < cs.length; i++) {
            chips.addView(Ui.chip(a, cs[i]), Ui.lp(WRAP, WRAP, i == 0 ? 0 : Ui.dp(6), 0, 0, 0));
        }
        txt.addView(chips, Ui.lp(WRAP, WRAP, 0, Ui.dp(16), 0, 0));

        FrameLayout go = new FrameLayout(a);
        go.setBackground(Ui.oval(Ui.TEXT));
        go.addView(new IconView(a, IconView.ARROW, Ui.BG), new LayoutParams(Ui.dp(20), Ui.dp(20), Gravity.CENTER));
        LayoutParams gp = new LayoutParams(Ui.dp(46), Ui.dp(46), Gravity.BOTTOM | Gravity.RIGHT);
        gp.setMargins(0, 0, Ui.dp(20), Ui.dp(20));
        card.addView(go, gp);

        Ui.pressable(card, a::openGame);
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        card.setAlpha(0f);
        card.setTranslationY(Ui.dpf(18));
        card.animate().alpha(1f).translationY(0f).setStartDelay(120).setDuration(420)
                .setInterpolator(new DecelerateInterpolator()).start();
    }

    private static LinearLayout pill(Context c, int icon, String label, int color, boolean dot) {
        LinearLayout p = new LinearLayout(c);
        p.setGravity(Gravity.CENTER_VERTICAL);
        p.setBackground(Ui.rounded(Ui.SURFACE_2, 16, Ui.STROKE));
        p.setPadding(Ui.dp(11), Ui.dp(7), Ui.dp(12), Ui.dp(7));
        if (dot) {
            View d = new View(c);
            d.setBackground(Ui.oval(Ui.GREEN));
            p.addView(d, Ui.lp(Ui.dp(7), Ui.dp(7), 0, 0, Ui.dp(8), 0));
        }
        p.addView(new IconView(c, icon, color), Ui.lp(Ui.dp(14), Ui.dp(14)));
        TextView t = Ui.text(c, label, 12, color, Ui.medium());
        t.setSingleLine(true);
        t.setEllipsize(TextUtils.TruncateAt.END);
        t.setMaxWidth(Ui.dp(170));
        p.addView(t, Ui.lp(WRAP, WRAP, Ui.dp(7), 0, 0, 0));
        return p;
    }
}
