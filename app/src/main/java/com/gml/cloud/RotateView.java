package com.gml.cloud;

import static com.gml.cloud.Ui.MATCH;
import static com.gml.cloud.Ui.WRAP;

import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Warning shown while the phone is held upright: games only run in landscape. */
final class RotateView extends FrameLayout {
    private final Handler h = new Handler(Looper.getMainLooper());

    RotateView(MainActivity a) {
        super(a);
        setBackgroundColor(Ui.BG);

        LinearLayout col = new LinearLayout(a);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        col.setPadding(Ui.dp(32), 0, Ui.dp(32), 0);
        addView(col, new LayoutParams(MATCH, WRAP, Gravity.CENTER));

        LinearLayout warn = new LinearLayout(a);
        warn.setGravity(Gravity.CENTER_VERTICAL);
        warn.setBackground(Ui.rounded(Ui.alpha(Ui.AMBER, 0.13f), 14));
        warn.setPadding(Ui.dp(10), Ui.dp(6), Ui.dp(12), Ui.dp(6));
        FrameLayout wi = new FrameLayout(a);
        wi.setBackground(Ui.oval(Ui.AMBER));
        wi.addView(new IconView(a, IconView.ALERT, Ui.BG), new LayoutParams(Ui.dp(12), Ui.dp(12), Gravity.CENTER));
        warn.addView(wi, Ui.lp(Ui.dp(16), Ui.dp(16)));
        TextView wt = Ui.text(a, "LANDSCAPE MODE REQUIRED", 11, Ui.AMBER, Ui.bold());
        wt.setLetterSpacing(0.1f);
        warn.addView(wt, Ui.lp(WRAP, WRAP, Ui.dp(8), 0, 0, 0));
        col.addView(warn, Ui.lp(WRAP, WRAP));

        col.addView(new PhoneRotateView(a), Ui.lp(Ui.dp(150), Ui.dp(150), 0, Ui.dp(20), 0, 0));

        TextView title = Ui.text(a, "Rotate your phone", 25, Ui.TEXT, Ui.black());
        title.setGravity(Gravity.CENTER);
        col.addView(title, Ui.lp(WRAP, WRAP, 0, Ui.dp(14), 0, 0));

        TextView sub = Ui.text(a, "GML Cloud streams games in landscape mode.\nTurn your phone sideways to continue.",
                14, Ui.TEXT_2, Ui.regular());
        sub.setGravity(Gravity.CENTER);
        sub.setLineSpacing(Ui.dpf(4), 1f);
        col.addView(sub, Ui.lp(WRAP, WRAP, 0, Ui.dp(10), 0, 0));

        // Fallback for a phone lying flat on a table (no tilt to detect).
        final TextView skip = Ui.text(a, "Continue anyway", 13, Ui.TEXT_3, Ui.medium());
        skip.setPadding(Ui.dp(18), Ui.dp(12), Ui.dp(18), Ui.dp(12));
        skip.setAlpha(0f);
        skip.setEnabled(false);
        LayoutParams sp = new LayoutParams(WRAP, WRAP, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        sp.bottomMargin = Ui.dp(26);
        addView(skip, sp);
        Ui.pressable(skip, a::forceLandscape);
        h.postDelayed(() -> {
            skip.setEnabled(true);
            skip.animate().alpha(1f).setDuration(400).start();
        }, 5000);
    }

    @Override
    protected void onDetachedFromWindow() {
        h.removeCallbacksAndMessages(null);
        super.onDetachedFromWindow();
    }
}
