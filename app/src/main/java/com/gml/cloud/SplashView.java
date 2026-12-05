package com.gml.cloud;

import static com.gml.cloud.Ui.MATCH;
import static com.gml.cloud.Ui.WRAP;

import android.animation.LayoutTransition;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.animation.DecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/** First screen: logo, cloud connection and live detection of the phone the game will run on. */
final class SplashView extends FrameLayout {
    private final Handler h = new Handler(Looper.getMainLooper());
    private final LinearLayout content;
    private final ImageView logo;
    private final TextView status;
    private final ProgressLineView progress;
    private final LinearLayout card;
    private final TextView cardTitle;
    private final TextView cardSub;
    private final LinearLayout rows;
    private final LinearLayout footer;
    private final TextView footerText;
    private final List<View> rowViews = new ArrayList<>();
    private DeviceInfo info;
    private boolean detectPhase;
    private boolean cardShown;
    private Runnable onDone;

    SplashView(MainActivity a) {
        super(a);
        setBackgroundColor(Ui.BG);

        View glow = new View(a);
        GradientDrawable g = new GradientDrawable();
        g.setGradientType(GradientDrawable.RADIAL_GRADIENT);
        g.setGradientRadius(Ui.dpf(300));
        g.setColors(new int[]{0x301F8CFF, 0x001F8CFF});
        glow.setBackground(g);
        addView(glow, new LayoutParams(Ui.dp(600), Ui.dp(600), Gravity.CENTER));

        content = new LinearLayout(a);
        content.setGravity(Gravity.CENTER);
        addView(content, new LayoutParams(WRAP, WRAP, Gravity.CENTER));

        LinearLayout brand = new LinearLayout(a);
        brand.setOrientation(LinearLayout.VERTICAL);
        brand.setGravity(Gravity.CENTER_HORIZONTAL);
        content.addView(brand, Ui.lp(WRAP, WRAP));

        logo = new ImageView(a);
        logo.setImageBitmap(Ui.asset(a, "logo.png"));
        logo.setAdjustViewBounds(true);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        brand.addView(logo, Ui.lp(Ui.dp(176), WRAP));

        status = Ui.text(a, "", 13, Ui.TEXT_2, Ui.medium());
        status.setGravity(Gravity.CENTER);
        status.setSingleLine(true);
        status.setEllipsize(TextUtils.TruncateAt.END);
        brand.addView(status, Ui.lp(Ui.dp(260), WRAP, 0, Ui.dp(26), 0, 0));

        progress = new ProgressLineView(a);
        brand.addView(progress, Ui.lp(Ui.dp(190), Ui.dp(3), 0, Ui.dp(12), 0, 0));

        // Device card (appears once detection is done)
        card = new LinearLayout(a);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(Ui.rounded(Ui.SURFACE, 18, Ui.STROKE));
        card.setPadding(Ui.dp(16), Ui.dp(14), Ui.dp(16), Ui.dp(12));
        card.setVisibility(GONE);

        LinearLayout head = new LinearLayout(a);
        head.setGravity(Gravity.CENTER_VERTICAL);
        FrameLayout badge = new FrameLayout(a);
        badge.setBackground(Ui.oval(Ui.alpha(Ui.BLUE, 0.16f)));
        badge.addView(new IconView(a, IconView.PHONE, Ui.BLUE), new LayoutParams(Ui.dp(20), Ui.dp(20), Gravity.CENTER));
        head.addView(badge, Ui.lp(Ui.dp(38), Ui.dp(38)));
        LinearLayout titles = new LinearLayout(a);
        titles.setOrientation(LinearLayout.VERTICAL);
        cardTitle = Ui.text(a, "", 17, Ui.TEXT, Ui.black());
        cardTitle.setSingleLine(true);
        cardTitle.setEllipsize(TextUtils.TruncateAt.END);
        titles.addView(cardTitle, Ui.lp(WRAP, WRAP));
        cardSub = Ui.text(a, "", 12, Ui.TEXT_2, Ui.regular());
        cardSub.setSingleLine(true);
        cardSub.setEllipsize(TextUtils.TruncateAt.END);
        titles.addView(cardSub, Ui.lp(WRAP, WRAP, 0, Ui.dp(4), 0, 0));
        LinearLayout.LayoutParams tp = Ui.lp(0, WRAP, Ui.dp(12), 0, 0, 0);
        tp.weight = 1f;
        head.addView(titles, tp);
        TextView tag = Ui.text(a, "DETECTED", 9.5f, Ui.GREEN, Ui.bold());
        tag.setLetterSpacing(0.12f);
        tag.setBackground(Ui.rounded(Ui.alpha(Ui.GREEN, 0.14f), 6));
        tag.setPadding(Ui.dp(7), Ui.dp(4), Ui.dp(7), Ui.dp(4));
        head.addView(tag, Ui.lp(WRAP, WRAP, Ui.dp(8), 0, 0, 0));
        card.addView(head, Ui.lp(MATCH, WRAP));

        View div = new View(a);
        div.setBackgroundColor(Ui.STROKE);
        card.addView(div, Ui.lp(MATCH, Math.max(1, Ui.dp(1)), 0, Ui.dp(12), 0, Ui.dp(6)));

        rows = new LinearLayout(a);
        rows.setOrientation(LinearLayout.VERTICAL);
        card.addView(rows, Ui.lp(MATCH, WRAP));

        footer = new LinearLayout(a);
        footer.setGravity(Gravity.CENTER_VERTICAL);
        View dot = new View(a);
        dot.setBackground(Ui.oval(Ui.GREEN));
        footer.addView(dot, Ui.lp(Ui.dp(7), Ui.dp(7)));
        footerText = Ui.text(a, "Device profile ready", 11.5f, Ui.GREEN, Ui.medium());
        footer.addView(footerText, Ui.lp(WRAP, WRAP, Ui.dp(8), 0, 0, 0));
        footer.setAlpha(0f);
        card.addView(footer, Ui.lp(WRAP, WRAP, 0, Ui.dp(10), 0, 0));

        content.addView(card, Ui.lp(Ui.dp(304), WRAP));

        LayoutTransition lt = new LayoutTransition();
        lt.setDuration(320);
        content.setLayoutTransition(lt);
    }

    /** Portrait: logo above the card. Landscape: logo left, card right. */
    void applyOrientation(boolean land) {
        content.setOrientation(land ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        LinearLayout.LayoutParams cp = (LinearLayout.LayoutParams) card.getLayoutParams();
        cp.setMargins(land ? Ui.dp(44) : 0, land ? 0 : Ui.dp(30), 0, 0);
        card.setLayoutParams(cp);
        LinearLayout.LayoutParams lpLogo = (LinearLayout.LayoutParams) logo.getLayoutParams();
        lpLogo.width = Ui.dp(land ? 150 : 176);
        logo.setLayoutParams(lpLogo);
    }

    void start(Runnable done) {
        onDone = done;
        logo.setAlpha(0f);
        logo.setScaleX(0.86f);
        logo.setScaleY(0.86f);
        logo.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(700)
                .setInterpolator(new DecelerateInterpolator(1.6f)).start();
        status.setAlpha(0f);
        h.postDelayed(() -> {
            setStatus("Connecting to GML Cloud\u2026");
            progress.animateTo(0.32f, 900);
        }, 500);
        h.postDelayed(() -> {
            setStatus("Detecting your device\u2026");
            progress.animateTo(0.5f, 700);
            detectPhase = true;
            maybeShowCard();
        }, 1500);
    }

    void setInfo(DeviceInfo d) {
        if (info == null) info = d;
        maybeShowCard();
    }

    private void setStatus(String s) {
        status.setText(s);
        status.animate().alpha(1f).setDuration(220).start();
    }

    private void maybeShowCard() {
        if (!detectPhase || info == null || cardShown) return;
        cardShown = true;
        cardTitle.setText(info.name);
        cardSub.setText(info.maker + "  \u00B7  " + info.model);
        footerText.setText("Device profile ready  \u00B7  recommended " + Settings.RES_LABELS[info.recommendedRes]
                + " \u00B7 " + Math.min(60, info.refreshHz) + " FPS");
        addRow("Android", info.android);
        addRow("Processor", info.chip);
        addRow("GPU", info.gpu);
        addRow("Memory", info.ram);
        addRow("Storage", info.storage);
        addRow("Display", info.display);
        addRow("Network", info.network);
        card.setVisibility(VISIBLE);

        long t = 420;
        for (int i = 0; i < rowViews.size(); i++) {
            final View r = rowViews.get(i);
            h.postDelayed(() -> r.animate().alpha(1f).translationX(0f).setDuration(260)
                    .setInterpolator(new DecelerateInterpolator()).start(), t);
            t += 190;
        }
        final String name = info.name;
        h.postDelayed(() -> {
            status.setText(name + " detected");
            progress.animateTo(1f, 500);
            footer.animate().alpha(1f).setDuration(300).start();
        }, t + 80);
        h.postDelayed(() -> {
            if (onDone != null) onDone.run();
        }, t + 1500);
    }

    private void addRow(String label, String value) {
        LinearLayout row = new LinearLayout(getContext());
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.addView(Ui.text(getContext(), label, 12.5f, Ui.TEXT_2, Ui.regular()), Ui.lp(Ui.dp(78), WRAP));
        TextView v = Ui.text(getContext(), value, 12.5f, Ui.TEXT, Ui.medium());
        v.setSingleLine(true);
        v.setEllipsize(TextUtils.TruncateAt.END);
        v.setGravity(Gravity.END);
        LinearLayout.LayoutParams vp = Ui.lp(0, WRAP);
        vp.weight = 1f;
        row.addView(v, vp);
        boolean bad = "Offline".equals(value) || "Unknown".equals(value);
        row.addView(new IconView(getContext(), bad ? IconView.OFFLINE : IconView.CHECK, bad ? Ui.AMBER : Ui.GREEN),
                Ui.lp(Ui.dp(14), Ui.dp(14), Ui.dp(8), 0, 0, 0));
        row.setAlpha(0f);
        row.setTranslationX(Ui.dpf(14));
        rows.addView(row, Ui.lp(MATCH, Ui.dp(27)));
        rowViews.add(row);
    }

    @Override
    protected void onDetachedFromWindow() {
        h.removeCallbacksAndMessages(null);
        super.onDetachedFromWindow();
    }
}
