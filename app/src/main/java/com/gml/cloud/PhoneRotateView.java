package com.gml.cloud;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import android.view.animation.LinearInterpolator;

/** Looping animation of a phone turning from portrait to landscape. */
final class PhoneRotateView extends View {
    private final Paint body = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint screen = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint arrow = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF r = new RectF();
    private float rot;
    private ValueAnimator anim;

    PhoneRotateView(Context c) {
        super(c);
        body.setStyle(Paint.Style.STROKE);
        body.setColor(0xFFFFFFFF);
        body.setStrokeJoin(Paint.Join.ROUND);
        screen.setStyle(Paint.Style.FILL);
        screen.setColor(0x401F8CFF);
        arrow.setStyle(Paint.Style.STROKE);
        arrow.setColor(Ui.BLUE);
        arrow.setStrokeCap(Paint.Cap.ROUND);
        arrow.setStrokeJoin(Paint.Join.ROUND);
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        anim = ValueAnimator.ofFloat(0f, 1f);
        anim.setDuration(2600);
        anim.setRepeatCount(ValueAnimator.INFINITE);
        anim.setInterpolator(new LinearInterpolator());
        anim.addUpdateListener(a -> {
            float t = (float) a.getAnimatedValue();
            float p;
            if (t < 0.18f) p = 0f;
            else if (t < 0.55f) p = ease((t - 0.18f) / 0.37f);
            else if (t < 0.85f) p = 1f;
            else p = 1f - ease((t - 0.85f) / 0.15f);
            rot = -90f * p;
            invalidate();
        });
        anim.start();
    }

    @Override
    protected void onDetachedFromWindow() {
        if (anim != null) anim.cancel();
        super.onDetachedFromWindow();
    }

    private static float ease(float x) {
        return x < 0.5f ? 4f * x * x * x : 1f - (float) Math.pow(-2f * x + 2f, 3) / 2f;
    }

    @Override
    protected void onDraw(Canvas c) {
        float w = getWidth(), h = getHeight(), s = Math.min(w, h);
        float cx = w / 2f, cy = h / 2f;

        // curved arrow, counter-clockwise, ending near 12 o'clock
        float ar = s * 0.44f;
        arrow.setStrokeWidth(s * 0.028f);
        r.set(cx - ar, cy - ar, cx + ar, cy + ar);
        c.drawArc(r, -10f, -75f, false, arrow);
        double end = Math.toRadians(-85);
        float hx = cx + ar * (float) Math.cos(end), hy = cy + ar * (float) Math.sin(end);
        float k = s * 0.05f;
        c.drawLine(hx, hy, hx + k, hy - k * 0.8f, arrow);
        c.drawLine(hx, hy, hx + k, hy + k * 0.8f, arrow);

        // the phone
        c.save();
        c.rotate(rot, cx, cy);
        float pw = s * 0.32f, ph = s * 0.56f, rad = s * 0.05f;
        body.setStrokeWidth(s * 0.03f);
        r.set(cx - pw / 2f, cy - ph / 2f, cx + pw / 2f, cy + ph / 2f);
        c.drawRoundRect(r, rad, rad, body);
        float inset = s * 0.025f;
        r.set(r.left + inset, r.top + inset * 2.2f, r.right - inset, r.bottom - inset * 2.2f);
        c.drawRoundRect(r, rad * 0.5f, rad * 0.5f, screen);
        c.restore();
    }
}
