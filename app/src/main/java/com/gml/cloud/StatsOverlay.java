package com.gml.cloud;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;

/** Stream stats: a one-line pill (Basic) or the pill plus a detailed panel (Advanced). */
final class StatsOverlay extends View {
    private final Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint label = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF r = new RectF();
    private int mode = 1;
    private String line = "";
    private int status = Ui.GREEN;
    private String[] keys = new String[0];
    private String[] values = new String[0];

    StatsOverlay(Context c) {
        super(c);
        bg.setColor(0x8C000000);
        text.setColor(0xF2FFFFFF);
        text.setTypeface(Ui.medium());
        label.setColor(0xFF9AA6BF);
        label.setTypeface(Ui.regular());
    }

    void setMode(int m) {
        mode = m;
        setVisibility(m == 0 ? GONE : VISIBLE);
        invalidate();
    }

    void update(String line, int status, String[] keys, String[] values) {
        this.line = line;
        this.status = status;
        this.keys = keys;
        this.values = values;
        invalidate();
    }

    @Override
    protected void onDraw(Canvas c) {
        if (mode == 0 || line.isEmpty()) return;
        float d = Ui.density;
        float w = getWidth();
        text.setTextSize(11 * d);
        float pw = text.measureText(line) + 34 * d, ph = 26 * d, top = 12 * d;
        r.set(w / 2f - pw / 2f, top, w / 2f + pw / 2f, top + ph);
        c.drawRoundRect(r, ph / 2f, ph / 2f, bg);
        dot.setColor(status);
        float dx = r.left + 13 * d;
        c.drawCircle(dx, r.centerY(), 3.5f * d, dot);
        c.drawText(line, dx + 9 * d, r.centerY() - (text.descent() + text.ascent()) / 2f, text);
        if (mode < 2 || keys.length == 0) return;

        label.setTextSize(10.5f * d);
        text.setTextSize(10.5f * d);
        float rowH = 15 * d, padX = 12 * d, padY = 9 * d, gap = 14 * d;
        float kw = 0, vw = 0;
        for (int i = 0; i < keys.length; i++) {
            kw = Math.max(kw, label.measureText(keys[i]));
            vw = Math.max(vw, text.measureText(values[i]));
        }
        float panelW = padX * 2 + kw + gap + vw;
        float panelTop = r.bottom + 8 * d;
        r.set(w / 2f - panelW / 2f, panelTop, w / 2f + panelW / 2f, panelTop + padY * 2 + rowH * keys.length);
        c.drawRoundRect(r, 12 * d, 12 * d, bg);
        float y = r.top + padY;
        float off = -(text.descent() + text.ascent()) / 2f;
        for (int i = 0; i < keys.length; i++) {
            float base = y + rowH / 2f + off;
            c.drawText(keys[i], r.left + padX, base, label);
            c.drawText(values[i], r.left + padX + kw + gap, base, text);
            y += rowH;
        }
    }
}
