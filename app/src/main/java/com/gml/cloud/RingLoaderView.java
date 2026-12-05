package com.gml.cloud;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import android.view.animation.LinearInterpolator;

/** Spinning ring used while a cloud session starts. */
final class RingLoaderView extends View {
    private final Paint track = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint arc = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF oval = new RectF();
    private float angle;
    private ValueAnimator anim;

    RingLoaderView(Context c) {
        super(c);
        track.setStyle(Paint.Style.STROKE);
        track.setColor(0x1FFFFFFF);
        arc.setStyle(Paint.Style.STROKE);
        arc.setStrokeCap(Paint.Cap.ROUND);
        arc.setColor(Ui.BLUE);
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        anim = ValueAnimator.ofFloat(0f, 360f);
        anim.setDuration(950);
        anim.setRepeatCount(ValueAnimator.INFINITE);
        anim.setInterpolator(new LinearInterpolator());
        anim.addUpdateListener(a -> {
            angle = (float) a.getAnimatedValue();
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
        float sw = Math.max(2f, getWidth() * 0.05f);
        track.setStrokeWidth(sw);
        arc.setStrokeWidth(sw);
        float pad = sw / 2f + 1f;
        oval.set(pad, pad, getWidth() - pad, getHeight() - pad);
        c.drawArc(oval, 0f, 360f, false, track);
        c.drawArc(oval, angle - 90f, 110f, false, arc);
    }
}
