package com.gml.cloud;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.CornerPathEffect;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.view.View;

/** Small vector icons drawn with Canvas, so the app needs no icon resources. */
final class IconView extends View {
    static final int BACK = 1, PLAY = 2, CHECK = 3, ALERT = 4, PHONE = 5, WIFI = 6, SIGNAL = 7,
            ARROW = 8, PAUSE = 9, OFFLINE = 10, GEAR = 11, STORAGE = 12;

    private final int type;
    private final Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final RectF rect = new RectF();
    private CornerPathEffect corners;

    IconView(Context c, int type, int color) {
        super(c);
        this.type = type;
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeCap(Paint.Cap.ROUND);
        stroke.setStrokeJoin(Paint.Join.ROUND);
        fill.setStyle(Paint.Style.FILL);
        setColor(color);
    }

    void setColor(int color) {
        stroke.setColor(color);
        fill.setColor(color);
        invalidate();
    }

    @Override
    protected void onSizeChanged(int w, int h, int ow, int oh) {
        super.onSizeChanged(w, h, ow, oh);
        corners = new CornerPathEffect(Math.min(w, h) * 0.07f);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float w = getWidth(), h = getHeight();
        float s = Math.min(w, h);
        float cx = w / 2f, cy = h / 2f;
        stroke.setStrokeWidth(Math.max(1.5f, s * 0.09f));
        path.reset();
        switch (type) {
            case BACK:
                path.moveTo(cx + s * 0.10f, cy - s * 0.27f);
                path.lineTo(cx - s * 0.17f, cy);
                path.lineTo(cx + s * 0.10f, cy + s * 0.27f);
                canvas.drawPath(path, stroke);
                break;
            case ARROW:
                path.moveTo(cx - s * 0.08f, cy - s * 0.25f);
                path.lineTo(cx + s * 0.17f, cy);
                path.lineTo(cx - s * 0.08f, cy + s * 0.25f);
                canvas.drawPath(path, stroke);
                break;
            case PLAY:
                fill.setPathEffect(corners);
                path.moveTo(cx - s * 0.22f, cy - s * 0.30f);
                path.lineTo(cx + s * 0.31f, cy);
                path.lineTo(cx - s * 0.22f, cy + s * 0.30f);
                path.close();
                canvas.drawPath(path, fill);
                fill.setPathEffect(null);
                break;
            case PAUSE: {
                float bw = s * 0.15f, bh = s * 0.56f;
                rect.set(cx - s * 0.21f, cy - bh / 2f, cx - s * 0.21f + bw, cy + bh / 2f);
                canvas.drawRoundRect(rect, bw * 0.3f, bw * 0.3f, fill);
                rect.offsetTo(cx + s * 0.06f, cy - bh / 2f);
                canvas.drawRoundRect(rect, bw * 0.3f, bw * 0.3f, fill);
                break;
            }
            case CHECK:
                path.moveTo(cx - s * 0.26f, cy + s * 0.01f);
                path.lineTo(cx - s * 0.08f, cy + s * 0.20f);
                path.lineTo(cx + s * 0.27f, cy - s * 0.19f);
                canvas.drawPath(path, stroke);
                break;
            case ALERT:
                stroke.setStrokeWidth(Math.max(2f, s * 0.12f));
                canvas.drawLine(cx, cy - s * 0.28f, cx, cy + s * 0.06f, stroke);
                canvas.drawCircle(cx, cy + s * 0.27f, s * 0.075f, fill);
                break;
            case PHONE: {
                float pw = s * 0.44f, ph = s * 0.74f;
                stroke.setStrokeWidth(Math.max(1.5f, s * 0.08f));
                rect.set(cx - pw / 2f, cy - ph / 2f, cx + pw / 2f, cy + ph / 2f);
                canvas.drawRoundRect(rect, s * 0.09f, s * 0.09f, stroke);
                canvas.drawLine(cx - s * 0.05f, rect.bottom - s * 0.12f, cx + s * 0.05f, rect.bottom - s * 0.12f, stroke);
                break;
            }
            case WIFI: {
                stroke.setStrokeWidth(Math.max(1.5f, s * 0.085f));
                float by = cy + s * 0.25f;
                for (int i = 1; i <= 3; i++) {
                    float r = s * 0.15f * i;
                    rect.set(cx - r, by - r, cx + r, by + r);
                    canvas.drawArc(rect, 225f, 90f, false, stroke);
                }
                canvas.drawCircle(cx, by, s * 0.06f, fill);
                break;
            }
            case SIGNAL: {
                float bw = s * 0.12f, gap = s * 0.065f;
                float left = cx - (4 * bw + 3 * gap) / 2f;
                float bottom = cy + s * 0.28f;
                for (int i = 0; i < 4; i++) {
                    float top = bottom - s * (0.16f + i * 0.13f);
                    float l = left + i * (bw + gap);
                    rect.set(l, top, l + bw, bottom);
                    canvas.drawRoundRect(rect, s * 0.03f, s * 0.03f, fill);
                }
                break;
            }
            case OFFLINE:
                stroke.setStrokeWidth(Math.max(1.5f, s * 0.085f));
                canvas.drawLine(cx - s * 0.22f, cy - s * 0.22f, cx + s * 0.22f, cy + s * 0.22f, stroke);
                canvas.drawLine(cx + s * 0.22f, cy - s * 0.22f, cx - s * 0.22f, cy + s * 0.22f, stroke);
                break;
            case GEAR: {
                float ro = s * 0.25f;
                stroke.setStrokeWidth(Math.max(1.5f, s * 0.085f));
                canvas.drawCircle(cx, cy, ro, stroke);
                canvas.drawCircle(cx, cy, s * 0.09f, stroke);
                stroke.setStrokeWidth(Math.max(2f, s * 0.13f));
                for (int i = 0; i < 8; i++) {
                    double a = Math.PI / 4 * i;
                    float c1 = (float) Math.cos(a), s1 = (float) Math.sin(a);
                    canvas.drawLine(cx + c1 * ro * 1.15f, cy + s1 * ro * 1.15f, cx + c1 * ro * 1.45f, cy + s1 * ro * 1.45f, stroke);
                }
                break;
            }
            case STORAGE: {
                stroke.setStrokeWidth(Math.max(1.5f, s * 0.085f));
                rect.set(cx - s * 0.30f, cy - s * 0.27f, cx + s * 0.30f, cy + s * 0.27f);
                canvas.drawRoundRect(rect, s * 0.07f, s * 0.07f, stroke);
                canvas.drawLine(cx - s * 0.30f, cy, cx + s * 0.30f, cy, stroke);
                canvas.drawCircle(cx + s * 0.17f, cy - s * 0.135f, s * 0.045f, fill);
                canvas.drawCircle(cx + s * 0.17f, cy + s * 0.135f, s * 0.045f, fill);
                break;
            }
            default:
                break;
        }
    }
}
