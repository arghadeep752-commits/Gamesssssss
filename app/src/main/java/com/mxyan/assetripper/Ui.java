package com.mxyan.assetripper;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/** Asset Digger's design system: colours and small builders for a modern dark UI. */
final class Ui {
    static final int BG = 0xFF0E1014;
    static final int SURFACE = 0xFF161A21;
    static final int SURFACE2 = 0xFF1D222B;
    static final int SURFACE3 = 0xFF252B36;
    static final int BORDER = 0xFF2B3240;
    static final int TEXT = 0xFFE9ECF2;
    static final int TEXT2 = 0xFFA3ACBB;
    static final int TEXT3 = 0xFF6B7385;
    static final int ACCENT = 0xFFFFB547;
    static final int ACCENT_SOFT = 0x26FFB547;
    static final int ON_ACCENT = 0xFF1A1206;
    static final int TEAL = 0xFF3DD6C3;
    static final int TEAL_SOFT = 0x263DD6C3;
    static final int RED = 0xFFFF5C6C;
    static final int RIPPLE = 0x33FFFFFF;

    static final Typeface MEDIUM = Typeface.create("sans-serif-medium", Typeface.NORMAL);
    static final Typeface REGULAR = Typeface.create("sans-serif", Typeface.NORMAL);
    static final Typeface MONO = Typeface.MONOSPACE;

    private Ui() {
    }

    static int dp(Context c, float v) {
        return Util.dp(c, v);
    }

    static GradientDrawable rounded(Context c, int color, float radiusDp) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(c, radiusDp));
        return g;
    }

    static GradientDrawable outlined(Context c, int fill, int stroke, float radiusDp) {
        GradientDrawable g = rounded(c, fill, radiusDp);
        g.setStroke(Math.max(1, dp(c, 1)), stroke);
        return g;
    }

    /** Rounded top corners only (bottom sheets). */
    static GradientDrawable sheet(Context c, int color, float radiusDp) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        float r = dp(c, radiusDp);
        g.setCornerRadii(new float[]{r, r, r, r, 0, 0, 0, 0});
        return g;
    }

    static Drawable ripple(Drawable content, Context c, float radiusDp) {
        return new RippleDrawable(ColorStateList.valueOf(RIPPLE), content, rounded(c, Color.WHITE, radiusDp));
    }

    static Drawable rippleOnly(Context c, float radiusDp) {
        return new RippleDrawable(ColorStateList.valueOf(RIPPLE), null, rounded(c, Color.WHITE, radiusDp));
    }

    static TextView text(Context c, CharSequence s, float sp, int color, Typeface tf) {
        TextView t = new TextView(c);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setTypeface(tf);
        return t;
    }

    static TextView title(Context c, CharSequence s, float sp) {
        TextView t = text(c, s, sp, TEXT, MEDIUM);
        t.setLetterSpacing(-0.01f);
        return t;
    }

    static ImageView icon(Context c, int res, int tint, int sizeDp) {
        ImageView iv = new ImageView(c);
        iv.setImageResource(res);
        iv.setImageTintList(ColorStateList.valueOf(tint));
        iv.setLayoutParams(new LinearLayout.LayoutParams(dp(c, sizeDp), dp(c, sizeDp)));
        return iv;
    }

    /** A rounded square holding an icon (used in list rows and sheets). */
    static FrameLayout iconTile(Context c, int res, int tint, int bg, int sizeDp) {
        FrameLayout f = new FrameLayout(c);
        f.setBackground(rounded(c, bg, sizeDp * 0.32f));
        ImageView iv = new ImageView(c);
        iv.setImageResource(res);
        iv.setImageTintList(ColorStateList.valueOf(tint));
        int inner = Math.round(sizeDp * 0.52f);
        f.addView(iv, new FrameLayout.LayoutParams(dp(c, inner), dp(c, inner), Gravity.CENTER));
        f.setLayoutParams(new LinearLayout.LayoutParams(dp(c, sizeDp), dp(c, sizeDp)));
        return f;
    }

    /** Filled (primary) or tonal pill button. */
    static TextView pill(Context c, String label, int iconRes, boolean primary) {
        TextView b = new TextView(c);
        b.setText(label);
        b.setTextSize(15);
        b.setTypeface(MEDIUM);
        b.setGravity(Gravity.CENTER);
        b.setSingleLine(true);
        b.setTextColor(primary ? ON_ACCENT : TEXT);
        int padH = dp(c, 18);
        b.setPadding(padH, 0, padH, 0);
        b.setMinHeight(dp(c, 46));
        b.setBackground(ripple(primary ? rounded(c, ACCENT, 999) : outlined(c, SURFACE2, BORDER, 999), c, 999));
        if (iconRes != 0) {
            Drawable d = c.getDrawable(iconRes);
            if (d != null) {
                d = d.mutate();
                d.setTint(primary ? ON_ACCENT : ACCENT);
                int s = dp(c, 18);
                d.setBounds(0, 0, s, s);
                b.setCompoundDrawables(d, null, null, null);
                b.setCompoundDrawablePadding(dp(c, 8));
            }
        }
        b.setClickable(true);
        b.setFocusable(true);
        return b;
    }

    /** Small rounded chip with optional icon (toolbar-style actions inside dialogs). */
    static TextView chip(Context c, String label, int iconRes) {
        TextView b = new TextView(c);
        b.setText(label);
        b.setTextSize(13);
        b.setTypeface(MEDIUM);
        b.setTextColor(TEXT);
        b.setGravity(Gravity.CENTER_VERTICAL);
        b.setSingleLine(true);
        int padH = dp(c, 12);
        b.setPadding(padH, 0, padH, 0);
        b.setMinHeight(dp(c, 36));
        b.setBackground(ripple(outlined(c, SURFACE2, BORDER, 999), c, 999));
        if (iconRes != 0) {
            Drawable d = c.getDrawable(iconRes);
            if (d != null) {
                d = d.mutate();
                d.setTint(ACCENT);
                int s = dp(c, 16);
                d.setBounds(0, 0, s, s);
                b.setCompoundDrawables(d, null, null, null);
                b.setCompoundDrawablePadding(dp(c, 6));
            }
        }
        b.setClickable(true);
        b.setFocusable(true);
        return b;
    }

    /** Status pill: coloured dot + label. */
    static TextView statusChip(Context c) {
        TextView t = new TextView(c);
        t.setTextSize(11.5f);
        t.setTypeface(MEDIUM);
        t.setSingleLine(true);
        t.setPadding(dp(c, 8), dp(c, 2), dp(c, 10), dp(c, 2));
        return t;
    }

    static void setStatus(Context c, TextView chip, String label, int color) {
        GradientDrawable dot = new GradientDrawable();
        dot.setShape(GradientDrawable.OVAL);
        dot.setColor(color);
        int s = dp(c, 7);
        dot.setSize(s, s);
        dot.setBounds(0, 0, s, s);
        chip.setCompoundDrawables(dot, null, null, null);
        chip.setCompoundDrawablePadding(dp(c, 6));
        chip.setText(label);
        chip.setTextColor(color);
        chip.setBackground(rounded(c, (color & 0x00FFFFFF) | 0x1F000000, 999));
    }

    /** A list row: icon tile, title, subtitle; returns the row view. */
    static LinearLayout row(Context c, int iconRes, int tint, String title, String subtitle) {
        LinearLayout row = new LinearLayout(c);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        int pad = dp(c, 12);
        row.setPadding(pad, dp(c, 10), pad, dp(c, 10));
        row.setBackground(rippleOnly(c, 14));
        row.addView(iconTile(c, iconRes, tint, SURFACE2, 42));
        LinearLayout texts = new LinearLayout(c);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(dp(c, 14), 0, 0, 0);
        TextView t1 = text(c, title, 15.5f, TEXT, MEDIUM);
        t1.setSingleLine(true);
        t1.setEllipsize(TextUtils.TruncateAt.MIDDLE);
        texts.addView(t1);
        if (subtitle != null && !subtitle.isEmpty()) {
            TextView t2 = text(c, subtitle, 12.5f, TEXT2, REGULAR);
            t2.setMaxLines(2);
            t2.setEllipsize(TextUtils.TruncateAt.END);
            texts.addView(t2);
        }
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        row.setClickable(true);
        row.setFocusable(true);
        return row;
    }

    /** Round icon button for top bars. */
    static ImageView iconButton(Context c, int res, String description, View.OnClickListener onClick) {
        ImageView iv = new ImageView(c);
        iv.setImageResource(res);
        iv.setImageTintList(ColorStateList.valueOf(TEXT));
        int pad = dp(c, 10);
        iv.setPadding(pad, pad, pad, pad);
        iv.setBackground(new RippleDrawable(ColorStateList.valueOf(RIPPLE), null, oval(Color.WHITE)));
        iv.setContentDescription(description);
        iv.setClickable(true);
        iv.setFocusable(true);
        iv.setOnClickListener(onClick);
        iv.setLayoutParams(new LinearLayout.LayoutParams(dp(c, 44), dp(c, 44)));
        return iv;
    }

    static GradientDrawable oval(int color) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(color);
        return g;
    }

    /** Top app bar: optional leading view, title + subtitle, trailing actions. */
    static LinearLayout topBar(Context c, View leading, TextView titleView, View subtitleView, View... actions) {
        LinearLayout bar = new LinearLayout(c);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(BG);
        bar.setPadding(dp(c, leading != null ? 6 : 16), dp(c, 6), dp(c, 6), dp(c, 6));
        bar.setMinimumHeight(dp(c, 60));
        if (leading != null) {
            bar.addView(leading);
        }
        LinearLayout texts = new LinearLayout(c);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(dp(c, leading != null ? 10 : 0), 0, 0, 0);
        texts.addView(titleView);
        if (subtitleView != null) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.topMargin = dp(c, 2);
            texts.addView(subtitleView, lp);
        }
        bar.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        for (View a : actions) {
            bar.addView(a);
        }
        return bar;
    }

    static View space(Context c, int heightDp) {
        View v = new View(c);
        v.setLayoutParams(new LinearLayout.LayoutParams(1, dp(c, heightDp)));
        return v;
    }

    static View divider(Context c) {
        View v = new View(c);
        v.setBackgroundColor(BORDER);
        v.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, dp(c, 1))));
        return v;
    }

    static void tint(ProgressBar pb) {
        pb.setIndeterminateTintList(ColorStateList.valueOf(ACCENT));
        pb.setProgressTintList(ColorStateList.valueOf(ACCENT));
        pb.setProgressBackgroundTintList(ColorStateList.valueOf(SURFACE3));
    }

    /** App logo tile used on the start screen. */
    static FrameLayout logo(Context c, int sizeDp) {
        FrameLayout f = new FrameLayout(c);
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{0xFF232A36, 0xFF12151C});
        bg.setCornerRadius(dp(c, sizeDp * 0.28f));
        bg.setStroke(Math.max(1, dp(c, 1)), BORDER);
        f.setBackground(bg);
        ImageView iv = new ImageView(c);
        iv.setImageResource(R.drawable.ic_launcher_foreground);
        f.addView(iv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        f.setLayoutParams(new LinearLayout.LayoutParams(dp(c, sizeDp), dp(c, sizeDp)));
        return f;
    }
}
