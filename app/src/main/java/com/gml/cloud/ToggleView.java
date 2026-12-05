package com.gml.cloud;

import android.animation.ArgbEvaluator;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import android.view.animation.DecelerateInterpolator;

/** On/off switch drawn with Canvas. */
final class ToggleView extends View {
    private static final ArgbEvaluator ARGB = new ArgbEvaluator();
    private final Paint track = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint knob = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF r = new RectF();
    private boolean on;
    private float t;
    private ValueAnimator anim;

    ToggleView(Context c, boolean on) {
        super(c);
        this.on = on;
        t = on ? 1f : 0f;
        knob.setColor(0xFFFFFFFF);
    }

    boolean isOn() {
        return on;
    }

    void setOn(boolean value) {
        if (value == on) return;
        on = value;
        if (anim != null) anim.cancel();
        anim = ValueAnimator.ofFloat(t, on ? 1f : 0f);
        anim.setDuration(180);
        anim.setInterpolator(new DecelerateInterpolator());
        anim.addUpdateListener(a -> {
            t = (float) a.getAnimatedValue();
            invalidate();
        });
        anim.start();
    }

    @Override
    protected void onDetachedFromWindow() {
        if (anim != null) anim.cancel();
        super.onDetachedFromWindow();
    }

    @Override
    protected void onDraw(Canvas c) {
        float w = getWidth(), h = getHeight();
        track.setColor((Integer) ARGB.evaluate(t, 0x38FFFFFF, Ui.BLUE));
        r.set(0, 0, w, h);
        c.drawRoundRect(r, h / 2f, h / 2f, track);
        float kr = h * 0.38f;
        float x = h / 2f + (w - h) * t;
        c.drawCircle(x, h / 2f, kr, knob);
    }
}
