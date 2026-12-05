package com.gml.cloud;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.CornerPathEffect;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.SparseArray;
import android.view.MotionEvent;
import android.view.View;
import android.view.animation.DecelerateInterpolator;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * PS5-style touch controller: L1/L2/R1/R2, D-pad, two analog sticks, triangle/circle/cross/square,
 * Create/Options and a home button. Drawn on one Canvas with full multi-touch and haptics.
 */
final class GamepadView extends View {
    private static final int BUTTON = 0, STICK = 1, DPAD = 2;
    private static final int G_LABEL = 0, G_TRIANGLE = 1, G_CIRCLE = 2, G_CROSS = 3, G_SQUARE = 4,
            G_CREATE = 5, G_OPTIONS = 6, G_HOME = 7;

    private static final class Ctl {
        int type;
        int glyph;
        int tint;
        String label;
        boolean round;
        boolean pressed;
        float cx, cy, r, corner;
        final RectF rect = new RectF();
        float kx, ky;
        int dir = -1;
        ValueAnimator spring;
        Runnable action;
    }

    private final List<Ctl> ctls = new ArrayList<>();
    private final SparseArray<Ctl> owner = new SparseArray<>();
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint glyph = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint glyphFill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path arm = new Path();
    private final Path tmp = new Path();
    private final RectF hud = new RectF();
    private final Random rnd = new Random();
    private final Vibrator vib;
    private CornerPathEffect armCorners;
    private int safe;
    private float u = 2f;
    private int ping = 21;
    private boolean active = true;
    private Runnable onMenu;

    private final Runnable hudTick = new Runnable() {
        @Override
        public void run() {
            ping = 17 + rnd.nextInt(10);
            invalidate();
            if (active) postDelayed(this, 1400);
        }
    };

    GamepadView(Context c) {
        super(c);
        fill.setStyle(Paint.Style.FILL);
        line.setStyle(Paint.Style.STROKE);
        glyph.setStyle(Paint.Style.STROKE);
        glyph.setStrokeCap(Paint.Cap.ROUND);
        glyph.setStrokeJoin(Paint.Join.ROUND);
        glyphFill.setStyle(Paint.Style.FILL);
        text.setTextAlign(Paint.Align.CENTER);
        text.setTypeface(Ui.bold());
        vib = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
    }

    void setSafeInset(int px) {
        safe = px;
        if (getWidth() > 0 && getHeight() > 0) {
            layoutControls(getWidth(), getHeight());
            invalidate();
        }
    }

    void setOnMenu(Runnable r) {
        onMenu = r;
    }

    /** Stops all input, e.g. when the session ends. */
    void freeze() {
        active = false;
        owner.clear();
        for (Ctl c : ctls) {
            if (c.spring != null) c.spring.cancel();
            c.pressed = false;
            c.dir = -1;
            c.kx = 0;
            c.ky = 0;
        }
        removeCallbacks(hudTick);
        invalidate();
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        if (active) post(hudTick);
    }

    @Override
    protected void onDetachedFromWindow() {
        removeCallbacks(hudTick);
        super.onDetachedFromWindow();
    }

    @Override
    protected void onSizeChanged(int w, int h, int ow, int oh) {
        super.onSizeChanged(w, h, ow, oh);
        layoutControls(w, h);
    }

    // ------------------------------------------------------------------ layout

    private void layoutControls(int w, int h) {
        ctls.clear();
        owner.clear();
        if (w <= 0 || h <= 0) return;
        u = Ui.density * Math.max(0.78f, Math.min(1.3f, (h / Ui.density) / 360f));
        float sl = Math.max(safe, Ui.dpf(18));
        float sr = sl;

        addRect("L2", sl, 12 * u, 80 * u, 34 * u);
        addRect("L1", sl, 54 * u, 80 * u, 30 * u);
        addRect("R2", w - sr - 80 * u, 12 * u, 80 * u, 34 * u);
        addRect("R1", w - sr - 80 * u, 54 * u, 80 * u, 30 * u);

        Ctl d = new Ctl();
        d.type = DPAD;
        d.cx = sl + 66 * u;
        d.cy = h - 158 * u;
        d.r = 64 * u;
        ctls.add(d);
        float aw = 20 * u;
        arm.reset();
        arm.moveTo(-aw, -d.r);
        arm.lineTo(aw, -d.r);
        arm.lineTo(aw, -30 * u);
        arm.lineTo(0, -12 * u);
        arm.lineTo(-aw, -30 * u);
        arm.close();
        armCorners = new CornerPathEffect(7 * u);

        addStick(sl + 170 * u, h - 70 * u, 54 * u);

        float fx = w - sr - 66 * u, fy = h - 158 * u, off = 43 * u, br = 23 * u;
        addRound(G_TRIANGLE, fx, fy - off, br, 0xFF3DDBB5);
        addRound(G_CIRCLE, fx + off, fy, br, 0xFFFF5A6E);
        addRound(G_CROSS, fx, fy + off, br, 0xFF5DA8FF);
        addRound(G_SQUARE, fx - off, fy, br, 0xFFF27AD3);

        addStick(w - sr - 170 * u, h - 70 * u, 54 * u);

        // Top centre: Create | stream info | Options. Bottom centre: home button.
        text.setTextSize(11 * u);
        float hudW = text.measureText("720p \u00B7 60 FPS \u00B7 88 ms") + 34 * u;
        hud.set(w / 2f - hudW / 2f, 12 * u, w / 2f + hudW / 2f, 38 * u);
        Runnable menu = () -> {
            if (onMenu != null) onMenu.run();
        };
        Ctl create = addRect(null, hud.left - 12 * u - 46 * u, 12 * u, 46 * u, 26 * u);
        create.glyph = G_CREATE;
        create.corner = 13 * u;
        Ctl options = addRect(null, hud.right + 12 * u, 12 * u, 46 * u, 26 * u);
        options.glyph = G_OPTIONS;
        options.corner = 13 * u;
        options.action = menu;
        Ctl home = addRound(G_HOME, w / 2f, h - 30 * u, 18 * u, 0);
        home.action = menu;
    }

    private Ctl addRect(String label, float left, float top, float width, float height) {
        Ctl c = new Ctl();
        c.type = BUTTON;
        c.glyph = G_LABEL;
        c.label = label;
        c.rect.set(left, top, left + width, top + height);
        c.corner = 12 * u;
        ctls.add(c);
        return c;
    }

    private Ctl addRound(int glyphType, float cx, float cy, float r, int tint) {
        Ctl c = new Ctl();
        c.type = BUTTON;
        c.round = true;
        c.glyph = glyphType;
        c.cx = cx;
        c.cy = cy;
        c.r = r;
        c.tint = tint;
        ctls.add(c);
        return c;
    }

    private void addStick(float cx, float cy, float r) {
        Ctl c = new Ctl();
        c.type = STICK;
        c.cx = cx;
        c.cy = cy;
        c.r = r;
        ctls.add(c);
    }

    // ------------------------------------------------------------------ touch

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        if (!active) return true;
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
            case MotionEvent.ACTION_POINTER_DOWN: {
                int i = e.getActionIndex();
                float x = e.getX(i), y = e.getY(i);
                Ctl c = hit(x, y);
                if (c != null && !c.pressed) {
                    owner.put(e.getPointerId(i), c);
                    press(c, x, y);
                }
                break;
            }
            case MotionEvent.ACTION_MOVE:
                for (int i = 0; i < e.getPointerCount(); i++) {
                    Ctl c = owner.get(e.getPointerId(i));
                    if (c != null) drag(c, e.getX(i), e.getY(i));
                }
                break;
            case MotionEvent.ACTION_POINTER_UP: {
                int id = e.getPointerId(e.getActionIndex());
                Ctl c = owner.get(id);
                if (c != null) {
                    owner.remove(id);
                    lift(c, true);
                }
                break;
            }
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL: {
                boolean fire = e.getActionMasked() == MotionEvent.ACTION_UP;
                for (int i = 0; i < owner.size(); i++) lift(owner.valueAt(i), fire);
                owner.clear();
                break;
            }
            default:
                break;
        }
        invalidate();
        return true;
    }

    private Ctl hit(float x, float y) {
        Ctl best = null;
        float bestScore = Float.MAX_VALUE;
        for (Ctl c : ctls) {
            float score;
            if (c.type == BUTTON && !c.round) {
                float pad = 8 * u;
                if (x < c.rect.left - pad || x > c.rect.right + pad || y < c.rect.top - pad || y > c.rect.bottom + pad) {
                    continue;
                }
                score = 0f;
            } else {
                float reach = c.type == STICK ? c.r * 1.35f : (c.type == DPAD ? c.r * 1.15f : c.r * 1.3f);
                float d = (float) Math.hypot(x - c.cx, y - c.cy);
                if (d > reach) continue;
                score = d / reach;
            }
            if (score < bestScore) {
                bestScore = score;
                best = c;
            }
        }
        return best;
    }

    private void press(Ctl c, float x, float y) {
        c.pressed = true;
        if (c.spring != null) c.spring.cancel();
        if (c.type == STICK) drag(c, x, y);
        else if (c.type == DPAD) c.dir = dirOf(c, x, y);
        tick();
    }

    private void drag(Ctl c, float x, float y) {
        if (c.type == STICK) {
            float dx = x - c.cx, dy = y - c.cy;
            float max = c.r * 0.62f;
            float len = (float) Math.hypot(dx, dy);
            if (len > max) {
                dx = dx / len * max;
                dy = dy / len * max;
            }
            c.kx = dx;
            c.ky = dy;
        } else if (c.type == DPAD) {
            int nd = dirOf(c, x, y);
            if (nd != c.dir) {
                c.dir = nd;
                tick();
            }
        }
    }

    private static int dirOf(Ctl c, float x, float y) {
        float dx = x - c.cx, dy = y - c.cy;
        if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 1 : 3;
        return dy > 0 ? 2 : 0;
    }

    private void lift(final Ctl c, boolean fire) {
        c.pressed = false;
        c.dir = -1;
        if (c.type == STICK && (c.kx != 0f || c.ky != 0f)) {
            final float sx = c.kx, sy = c.ky;
            c.spring = ValueAnimator.ofFloat(1f, 0f);
            c.spring.setDuration(140);
            c.spring.setInterpolator(new DecelerateInterpolator());
            c.spring.addUpdateListener(a -> {
                float f = (float) a.getAnimatedValue();
                c.kx = sx * f;
                c.ky = sy * f;
                invalidate();
            });
            c.spring.start();
        }
        if (fire && c.action != null) post(c.action);
    }

    @SuppressWarnings("deprecation")
    private void tick() {
        try {
            if (vib == null || !vib.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= 26) {
                vib.vibrate(VibrationEffect.createOneShot(12, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                vib.vibrate(12);
            }
        } catch (Throwable ignored) {
        }
    }

    // ------------------------------------------------------------------ drawing

    @Override
    protected void onDraw(Canvas cv) {
        for (int i = 0; i < ctls.size(); i++) {
            Ctl c = ctls.get(i);
            if (c.type == STICK) drawStick(cv, c);
            else if (c.type == DPAD) drawDpad(cv, c);
            else drawButton(cv, c);
        }
        drawHud(cv);
    }

    private void drawButton(Canvas cv, Ctl c) {
        fill.setColor(c.pressed ? 0x5CFFFFFF : 0x33000000);
        line.setColor(c.pressed ? 0xF2FFFFFF : 0x8CFFFFFF);
        line.setStrokeWidth(1.5f * u);
        float x, y;
        if (c.round) {
            float r = c.pressed ? c.r * 0.93f : c.r;
            cv.drawCircle(c.cx, c.cy, r, fill);
            cv.drawCircle(c.cx, c.cy, r, line);
            x = c.cx;
            y = c.cy;
        } else {
            cv.drawRoundRect(c.rect, c.corner, c.corner, fill);
            cv.drawRoundRect(c.rect, c.corner, c.corner, line);
            x = c.rect.centerX();
            y = c.rect.centerY();
        }
        int col = c.pressed && c.tint != 0 ? c.tint : 0xF0FFFFFF;
        glyph.setColor(col);
        glyphFill.setColor(col);
        glyph.setStrokeWidth(2.2f * u);
        float r = c.r;
        switch (c.glyph) {
            case G_TRIANGLE:
                tmp.reset();
                tmp.moveTo(x, y - r * 0.46f);
                tmp.lineTo(x + r * 0.44f, y + r * 0.30f);
                tmp.lineTo(x - r * 0.44f, y + r * 0.30f);
                tmp.close();
                cv.drawPath(tmp, glyph);
                break;
            case G_CIRCLE:
                cv.drawCircle(x, y, r * 0.40f, glyph);
                break;
            case G_CROSS: {
                float k = r * 0.36f;
                cv.drawLine(x - k, y - k, x + k, y + k, glyph);
                cv.drawLine(x + k, y - k, x - k, y + k, glyph);
                break;
            }
            case G_SQUARE: {
                float k = r * 0.35f;
                cv.drawRect(x - k, y - k, x + k, y + k, glyph);
                break;
            }
            case G_CREATE: {
                glyph.setStrokeWidth(1.8f * u);
                float k = 5f * u;
                cv.drawLine(x, y - k, x, y + k * 0.2f, glyph);
                cv.drawLine(x - k * 1.1f, y - k * 0.5f, x - k * 0.45f, y + k * 0.35f, glyph);
                cv.drawLine(x + k * 1.1f, y - k * 0.5f, x + k * 0.45f, y + k * 0.35f, glyph);
                cv.drawLine(x - k * 0.9f, y + k, x + k * 0.9f, y + k, glyph);
                break;
            }
            case G_OPTIONS: {
                glyph.setStrokeWidth(1.8f * u);
                float k = 7f * u;
                for (int i = -1; i <= 1; i++) {
                    float ly = y + i * 4.5f * u;
                    cv.drawLine(x - k, ly, x + k, ly, glyph);
                }
                break;
            }
            case G_HOME:
                text.setColor(col);
                text.setTypeface(Ui.black());
                text.setTextSize(15 * u);
                cv.drawText("G", x, y - (text.descent() + text.ascent()) / 2f, text);
                text.setTypeface(Ui.bold());
                break;
            default:
                if (c.label != null) {
                    text.setColor(col);
                    text.setTextSize(13 * u);
                    cv.drawText(c.label, x, y - (text.descent() + text.ascent()) / 2f, text);
                }
                break;
        }
    }

    private void drawDpad(Canvas cv, Ctl c) {
        for (int d = 0; d < 4; d++) {
            boolean on = c.dir == d;
            fill.setColor(on ? 0x5CFFFFFF : 0x33000000);
            line.setColor(on ? 0xF2FFFFFF : 0x8CFFFFFF);
            line.setStrokeWidth(1.5f * u);
            cv.save();
            cv.translate(c.cx, c.cy);
            cv.rotate(d * 90f);
            fill.setPathEffect(armCorners);
            line.setPathEffect(armCorners);
            cv.drawPath(arm, fill);
            cv.drawPath(arm, line);
            fill.setPathEffect(null);
            line.setPathEffect(null);
            glyphFill.setColor(on ? 0xFFFFFFFF : 0xE6FFFFFF);
            float top = -c.r;
            tmp.reset();
            tmp.moveTo(0, top + 13 * u);
            tmp.lineTo(7 * u, top + 23 * u);
            tmp.lineTo(-7 * u, top + 23 * u);
            tmp.close();
            cv.drawPath(tmp, glyphFill);
            cv.restore();
        }
    }

    private void drawStick(Canvas cv, Ctl c) {
        fill.setColor(0x29000000);
        cv.drawCircle(c.cx, c.cy, c.r, fill);
        line.setStrokeWidth(1.5f * u);
        line.setColor(c.pressed ? 0xB3FFFFFF : 0x66FFFFFF);
        cv.drawCircle(c.cx, c.cy, c.r, line);
        line.setColor(0x24FFFFFF);
        cv.drawCircle(c.cx, c.cy, c.r * 0.64f, line);
        float kr = c.r * 0.5f, x = c.cx + c.kx, y = c.cy + c.ky;
        fill.setColor(c.pressed ? 0x8CFFFFFF : 0x47FFFFFF);
        cv.drawCircle(x, y, kr, fill);
        line.setColor(c.pressed ? 0xFFFFFFFF : 0xB3FFFFFF);
        cv.drawCircle(x, y, kr, line);
        line.setColor(c.pressed ? 0x80FFFFFF : 0x40FFFFFF);
        cv.drawCircle(x, y, kr * 0.6f, line);
    }

    private void drawHud(Canvas cv) {
        if (hud.isEmpty()) return;
        fill.setColor(0x73000000);
        float rad = hud.height() / 2f;
        cv.drawRoundRect(hud, rad, rad, fill);
        fill.setColor(Ui.GREEN);
        float dotX = hud.left + 13 * u;
        cv.drawCircle(dotX, hud.centerY(), 3.5f * u, fill);
        text.setColor(0xF2FFFFFF);
        text.setTextSize(11 * u);
        text.setTextAlign(Paint.Align.LEFT);
        String s = "720p \u00B7 60 FPS \u00B7 " + ping + " ms";
        cv.drawText(s, dotX + 9 * u, hud.centerY() - (text.descent() + text.ascent()) / 2f, text);
        text.setTextAlign(Paint.Align.CENTER);
    }
}
