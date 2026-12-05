package com.gml.cloud;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.graphics.Outline;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** Tiny UI kit: palette, sizes, fonts and view factories. The app uses no XML layouts. */
final class Ui {
    private Ui() {
    }

    static final int MATCH = ViewGroup.LayoutParams.MATCH_PARENT;
    static final int WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;

    static final int BG = 0xFF05080F;
    static final int SURFACE = 0xFF0C1220;
    static final int SURFACE_2 = 0xFF131B2D;
    static final int STROKE = 0x1FFFFFFF;
    static final int TEXT = 0xFFFFFFFF;
    static final int TEXT_2 = 0xFF9AA6BF;
    static final int TEXT_3 = 0xFF5E6A84;
    static final int BLUE = 0xFF1F8CFF;
    static final int BLUE_DARK = 0xFF0A57D0;
    static final int YELLOW = 0xFFFFC21A;
    static final int GREEN = 0xFF2BD67B;
    static final int RED = 0xFFFF4D5E;
    static final int AMBER = 0xFFFFB020;

    static float density = 2f;

    static void init(Context c) {
        density = c.getResources().getDisplayMetrics().density;
    }

    static int dp(float v) {
        return Math.round(v * density);
    }

    static float dpf(float v) {
        return v * density;
    }

    static int alpha(int color, float a) {
        int al = Math.round(255 * a);
        return (color & 0x00FFFFFF) | (al << 24);
    }

    private static final Map<String, Typeface> FONTS = new HashMap<>();

    private static Typeface font(String family, int style) {
        String key = family + "/" + style;
        Typeface t = FONTS.get(key);
        if (t == null) {
            t = Typeface.create(family, style);
            FONTS.put(key, t);
        }
        return t;
    }

    static Typeface black() {
        return font("sans-serif-black", Typeface.NORMAL);
    }

    static Typeface bold() {
        return font("sans-serif", Typeface.BOLD);
    }

    static Typeface medium() {
        return font("sans-serif-medium", Typeface.NORMAL);
    }

    static Typeface regular() {
        return font("sans-serif", Typeface.NORMAL);
    }

    static Typeface mono() {
        return font("monospace", Typeface.NORMAL);
    }

    /** Text sizes are in dp (not sp) so the fixed landscape layouts survive large font settings. */
    static TextView text(Context c, CharSequence s, float sizeDp, int color, Typeface tf) {
        TextView t = new TextView(c);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_DIP, sizeDp);
        t.setTextColor(color);
        t.setTypeface(tf);
        t.setIncludeFontPadding(false);
        return t;
    }

    static GradientDrawable rounded(int fill, float radiusDp) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(dpf(radiusDp));
        return g;
    }

    static GradientDrawable rounded(int fill, float radiusDp, int stroke) {
        GradientDrawable g = rounded(fill, radiusDp);
        g.setStroke(Math.max(1, dp(1)), stroke);
        return g;
    }

    static GradientDrawable gradient(GradientDrawable.Orientation o, int[] colors, float radiusDp) {
        GradientDrawable g = new GradientDrawable(o, colors);
        g.setCornerRadius(dpf(radiusDp));
        return g;
    }

    static GradientDrawable oval(int fill) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(fill);
        return g;
    }

    static void clipRound(View v, final float radiusDp) {
        v.setOutlineProvider(new ViewOutlineProvider() {
            @Override
            public void getOutline(View view, Outline outline) {
                outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), dpf(radiusDp));
            }
        });
        v.setClipToOutline(true);
    }

    /** Scale-down-on-press feedback plus a click action. */
    static void pressable(View v, final Runnable onClick) {
        v.setClickable(true);
        v.setOnTouchListener((view, e) -> {
            int a = e.getActionMasked();
            if (a == MotionEvent.ACTION_DOWN) {
                view.animate().scaleX(0.965f).scaleY(0.965f).setDuration(90).start();
            } else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) {
                view.animate().scaleX(1f).scaleY(1f).setDuration(150).start();
            }
            return false;
        });
        v.setOnClickListener(view -> onClick.run());
    }

    /** Selectable option chip with an optional status dot (0 green, 1 amber, 2 red, -1 none). */
    static LinearLayout choiceChip(Context c, String label, boolean selected, int level) {
        LinearLayout chip = new LinearLayout(c);
        chip.setGravity(Gravity.CENTER_VERTICAL);
        chip.setPadding(dp(11), dp(7), dp(12), dp(7));
        chip.setBackground(selected ? rounded(BLUE, 10) : rounded(0x10FFFFFF, 10, 0x22FFFFFF));
        if (level >= 0) {
            View dot = new View(c);
            dot.setBackground(oval(level == 0 ? GREEN : (level == 1 ? AMBER : RED)));
            chip.addView(dot, lp(dp(6), dp(6), 0, 0, dp(7), 0));
        }
        chip.addView(text(c, label, 12.5f, selected ? TEXT : 0xFFD3DAE8, selected ? bold() : medium()), lp(WRAP, WRAP));
        return chip;
    }

    static TextView solidButton(Context c, String label) {
        TextView b = text(c, label, 13.5f, TEXT, bold());
        b.setGravity(Gravity.CENTER);
        b.setBackground(gradient(GradientDrawable.Orientation.LEFT_RIGHT, new int[]{BLUE, BLUE_DARK}, 18));
        b.setPadding(dp(16), dp(8), dp(16), dp(8));
        return b;
    }

    static TextView outlineButton(Context c, String label) {
        TextView b = text(c, label, 12.5f, TEXT, medium());
        b.setGravity(Gravity.CENTER);
        b.setBackground(rounded(alpha(BLUE, 0.12f), 18, alpha(BLUE, 0.6f)));
        b.setPadding(dp(14), dp(8), dp(14), dp(8));
        return b;
    }

    /** Round translucent button with an icon (back, settings...). */
    static FrameLayout iconButton(Context c, int icon, String description) {
        FrameLayout f = new FrameLayout(c);
        f.setBackground(rounded(0x4D000000, 21, 0x40FFFFFF));
        f.addView(new IconView(c, icon, TEXT), new FrameLayout.LayoutParams(dp(19), dp(19), Gravity.CENTER));
        f.setContentDescription(description);
        return f;
    }

    static TextView sectionLabel(Context c, String s) {
        TextView t = text(c, s, 10.5f, TEXT_3, bold());
        t.setLetterSpacing(0.16f);
        return t;
    }

    /** Small rounded label, e.g. "60 FPS". */
    static TextView chip(Context c, String s) {
        TextView t = text(c, s, 11, 0xE6FFFFFF, medium());
        t.setBackground(rounded(0x24FFFFFF, 8));
        t.setPadding(dp(9), dp(5), dp(9), dp(5));
        return t;
    }

    static LinearLayout.LayoutParams lp(int w, int h) {
        return new LinearLayout.LayoutParams(w, h);
    }

    static LinearLayout.LayoutParams lp(int w, int h, int left, int top, int right, int bottom) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(w, h);
        p.setMargins(left, top, right, bottom);
        return p;
    }

    private static final Map<String, Bitmap> BITMAPS = new HashMap<>();

    static Bitmap asset(Context c, String name) {
        Bitmap b = BITMAPS.get(name);
        if (b != null) return b;
        try (InputStream in = c.getAssets().open(name)) {
            b = BitmapFactory.decodeStream(in);
            if (b != null) BITMAPS.put(name, b);
        } catch (Exception ignored) {
        }
        return b;
    }

    /** Center-crop that keeps a focal point (fx, fy in 0..1 of the bitmap) in view. */
    static void focusCrop(final ImageView iv, final Bitmap bmp, final float fx, final float fy) {
        iv.setScaleType(ImageView.ScaleType.MATRIX);
        iv.setImageBitmap(bmp);
        iv.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            float vw = r - l, vh = b - t;
            if (bmp == null || vw <= 0 || vh <= 0) return;
            float bw = bmp.getWidth(), bh = bmp.getHeight();
            float s = Math.max(vw / bw, vh / bh);
            float sw = bw * s, sh = bh * s;
            float dx = clamp(vw * 0.5f - fx * sw, vw - sw, 0f);
            float dy = clamp(vh * 0.42f - fy * sh, vh - sh, 0f);
            Matrix m = new Matrix();
            m.setScale(s, s);
            m.postTranslate(dx, dy);
            iv.setImageMatrix(m);
        });
    }

    static float clamp(float v, float lo, float hi) {
        return Math.max(lo, Math.min(hi, v));
    }
}
