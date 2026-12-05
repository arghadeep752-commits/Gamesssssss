package com.gml.cloud;

import static com.gml.cloud.Ui.MATCH;
import static com.gml.cloud.Ui.WRAP;

import android.content.Context;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.animation.OvershootInterpolator;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/** In-app modal dialog (keeps full-screen mode, unlike a system dialog). */
final class OverlayDialog extends FrameLayout {
    private final LinearLayout card;

    OverlayDialog(Context c, int icon, int accent, String title, String message, String code,
                  String primary, Runnable onPrimary, String secondary, Runnable onSecondary) {
        super(c);
        setBackgroundColor(0xB8000000);
        setClickable(true); // swallow touches so nothing underneath reacts
        setAlpha(0f);

        card = new LinearLayout(c);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setBackground(Ui.rounded(Ui.SURFACE, 22, Ui.STROKE));
        card.setPadding(Ui.dp(24), Ui.dp(22), Ui.dp(24), Ui.dp(20));
        card.setElevation(Ui.dpf(24));
        card.setClickable(true);
        addView(card, new LayoutParams(Ui.dp(360), WRAP, Gravity.CENTER));

        FrameLayout badge = new FrameLayout(c);
        badge.setBackground(Ui.oval(Ui.alpha(accent, 0.16f)));
        View ring = new View(c);
        GradientDrawable rg = Ui.oval(0);
        rg.setStroke(Ui.dp(2), Ui.alpha(accent, 0.55f));
        ring.setBackground(rg);
        badge.addView(ring, new LayoutParams(MATCH, MATCH));
        badge.addView(new IconView(c, icon, accent), new LayoutParams(Ui.dp(28), Ui.dp(28), Gravity.CENTER));
        card.addView(badge, Ui.lp(Ui.dp(58), Ui.dp(58)));

        TextView t = Ui.text(c, title, 20, Ui.TEXT, Ui.black());
        t.setGravity(Gravity.CENTER);
        card.addView(t, Ui.lp(WRAP, WRAP, 0, Ui.dp(14), 0, 0));

        TextView m = Ui.text(c, message, 13.5f, Ui.TEXT_2, Ui.regular());
        m.setGravity(Gravity.CENTER);
        m.setLineSpacing(Ui.dpf(3), 1f);
        card.addView(m, Ui.lp(MATCH, WRAP, 0, Ui.dp(10), 0, 0));

        if (code != null) {
            TextView cd = Ui.text(c, code, 11.5f, Ui.TEXT_3, Ui.mono());
            cd.setGravity(Gravity.CENTER);
            card.addView(cd, Ui.lp(WRAP, WRAP, 0, Ui.dp(10), 0, 0));
        }

        LinearLayout btns = new LinearLayout(c);
        if (secondary != null) {
            TextView b2 = button(c, secondary, false);
            LinearLayout.LayoutParams p2 = Ui.lp(0, Ui.dp(46));
            p2.weight = 1f;
            btns.addView(b2, p2);
            Ui.pressable(b2, onSecondary);
        }
        TextView b1 = button(c, primary, true);
        LinearLayout.LayoutParams p1 = Ui.lp(0, Ui.dp(46));
        p1.weight = 1f;
        if (secondary != null) p1.leftMargin = Ui.dp(10);
        btns.addView(b1, p1);
        Ui.pressable(b1, onPrimary);
        card.addView(btns, Ui.lp(MATCH, WRAP, 0, Ui.dp(18), 0, 0));
    }

    private static TextView button(Context c, String label, boolean primary) {
        TextView b = Ui.text(c, label, 15, Ui.TEXT, Ui.bold());
        b.setGravity(Gravity.CENTER);
        if (primary) {
            b.setBackground(Ui.gradient(GradientDrawable.Orientation.LEFT_RIGHT, new int[]{Ui.BLUE, Ui.BLUE_DARK}, 23));
        } else {
            b.setBackground(Ui.rounded(0x14FFFFFF, 23, 0x33FFFFFF));
        }
        return b;
    }

    void show() {
        animate().alpha(1f).setDuration(220).start();
        card.setScaleX(0.9f);
        card.setScaleY(0.9f);
        card.setAlpha(0f);
        card.animate().scaleX(1f).scaleY(1f).alpha(1f).setStartDelay(60).setDuration(320)
                .setInterpolator(new OvershootInterpolator(1.15f)).start();
    }

    void dismiss(Runnable after) {
        animate().alpha(0f).setDuration(180).withEndAction(after).start();
    }
}
