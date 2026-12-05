package com.gml.cloud;

import android.content.Context;
import android.view.View;
import android.view.ViewGroup;

/** Lays children out left to right and wraps to a new line when a row is full. */
final class FlowLayout extends ViewGroup {
    private final int hGap;
    private final int vGap;

    FlowLayout(Context c, int hGap, int vGap) {
        super(c);
        this.hGap = hGap;
        this.vGap = vGap;
    }

    @Override
    protected void onMeasure(int widthSpec, int heightSpec) {
        boolean wrap = MeasureSpec.getMode(widthSpec) != MeasureSpec.UNSPECIFIED;
        int avail = MeasureSpec.getSize(widthSpec) - getPaddingLeft() - getPaddingRight();
        int any = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED);
        int x = 0, y = 0, rowH = 0, widest = 0;
        for (int i = 0; i < getChildCount(); i++) {
            View ch = getChildAt(i);
            if (ch.getVisibility() == GONE) continue;
            ch.measure(any, any);
            int cw = ch.getMeasuredWidth(), chh = ch.getMeasuredHeight();
            if (wrap && x > 0 && x + cw > avail) {
                y += rowH + vGap;
                x = 0;
                rowH = 0;
            }
            x += cw + hGap;
            rowH = Math.max(rowH, chh);
            widest = Math.max(widest, x - hGap);
        }
        int w = widest + getPaddingLeft() + getPaddingRight();
        int h = y + rowH + getPaddingTop() + getPaddingBottom();
        setMeasuredDimension(resolveSize(w, widthSpec), resolveSize(h, heightSpec));
    }

    @Override
    protected void onLayout(boolean changed, int l, int t, int r, int b) {
        int avail = r - l - getPaddingLeft() - getPaddingRight();
        int x = 0, y = 0, rowH = 0;
        for (int i = 0; i < getChildCount(); i++) {
            View ch = getChildAt(i);
            if (ch.getVisibility() == GONE) continue;
            int cw = ch.getMeasuredWidth(), chh = ch.getMeasuredHeight();
            if (x > 0 && x + cw > avail) {
                y += rowH + vGap;
                x = 0;
                rowH = 0;
            }
            int left = getPaddingLeft() + x, top = getPaddingTop() + y;
            ch.layout(left, top, left + cw, top + chh);
            x += cw + hGap;
            rowH = Math.max(rowH, chh);
        }
    }
}
