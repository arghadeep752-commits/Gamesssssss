package com.arghadeep.autopalax.ui

import android.annotation.SuppressLint
import android.content.Context
import android.os.SystemClock
import android.view.MotionEvent
import android.view.SurfaceHolder
import android.view.SurfaceView
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.arghadeep.autopalax.Stage

/** The hidden screen, live. The user can work on it with a finger as well. */
@SuppressLint("ViewConstructor")
private class HiddenScreen(context: Context, private val stage: Stage) : SurfaceView(context), SurfaceHolder.Callback {
    init {
        holder.addCallback(this)
        holder.setFixedSize(stage.width, stage.height)
        contentDescription = "Alight Motion"
    }

    override fun surfaceCreated(holder: SurfaceHolder) = Unit
    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        if (width == stage.width && height == stage.height) stage.show(holder.surface)
    }
    override fun surfaceDestroyed(holder: SurfaceHolder) = stage.show(null)

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        val n = event.pointerCount
        val sx = stage.width / width.toFloat()
        val sy = stage.height / height.toFloat()
        val ids = Array(n) { i -> MotionEvent.PointerProperties().also { event.getPointerProperties(i, it) } }
        val at = Array(n) { i -> MotionEvent.PointerCoords().also { event.getPointerCoords(i, it); it.x = (it.x * sx).coerceIn(0f, stage.width - 1f); it.y = (it.y * sy).coerceIn(0f, stage.height - 1f) } }
        val copy = MotionEvent.obtain(event.downTime, event.eventTime, event.action, n, ids, at, 0, 0, 1f, 1f, 0, 0, event.source, 0)
        stage.touch(copy)
        copy.recycle()
        return true
    }
}

@Composable
internal fun LiveStage(stage: Stage, modifier: Modifier = Modifier) = Box(modifier, contentAlignment = Alignment.Center) {
    val shape = stage.width / stage.height.toFloat()
    Box(Modifier.aspectRatio(shape, matchHeightConstraintsFirst = true)) {
        AndroidView({ HiddenScreen(it, stage) }, Modifier.fillMaxSize())
        val touch by stage.lastTouch.collectAsState()
        val grow = remember { Animatable(1f) }
        LaunchedEffect(touch) {
            val t = touch ?: return@LaunchedEffect
            if (SystemClock.uptimeMillis() - t.at > 700) return@LaunchedEffect
            grow.snapTo(0f)
            grow.animateTo(1f, tween(550))
        }
        // Shows where Claude has touched.
        Canvas(Modifier.fillMaxSize()) {
            val t = touch ?: return@Canvas
            val part = grow.value
            if (part >= 1f) return@Canvas
            val center = Offset(t.x / stage.width * size.width, t.y / stage.height * size.height)
            drawCircle(Look.Fire.copy(alpha = (1 - part) * 0.35f), 7.dp.toPx() + 16.dp.toPx() * part, center)
            drawCircle(Look.Fire.copy(alpha = 1 - part), 7.dp.toPx() + 16.dp.toPx() * part, center, style = Stroke(2.dp.toPx()))
        }
    }
}
