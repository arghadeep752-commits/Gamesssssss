package com.gml.cloud;

import static com.gml.cloud.Ui.MATCH;
import static com.gml.cloud.Ui.WRAP;

import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.SurfaceTexture;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.Surface;
import android.view.TextureView;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.Locale;

/**
 * Cloud session: connection screen, then the gameplay video with the PS5-style controls on top.
 * When the video ends the "Device Not Compatible" error appears; OK closes the app.
 */
final class PlayView extends FrameLayout implements TextureView.SurfaceTextureListener {
    private final MainActivity act;
    private final DeviceInfo info;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final TextureView tv;
    private final GamepadView pad;
    private final FrameLayout launch;
    private final TextView launchStatus;
    private final ProgressLineView launchProgress;
    private MediaPlayer player;
    private Surface surface;
    private int videoW, videoH;
    private boolean prepared, launchDone, started, ended, released, userPaused;
    private OverlayDialog dialog;

    PlayView(MainActivity a, DeviceInfo info) {
        super(a);
        act = a;
        this.info = info;
        setBackgroundColor(Color.BLACK);

        tv = new TextureView(a);
        tv.setSurfaceTextureListener(this);
        addView(tv, new LayoutParams(MATCH, MATCH));

        pad = new GamepadView(a);
        pad.setSafeInset(a.sideInset());
        pad.setOnMenu(this::onBack);
        pad.setAlpha(0f);
        addView(pad, new LayoutParams(MATCH, MATCH));

        // Connection screen shown while the "cloud session" starts
        launch = new FrameLayout(a);
        launch.setBackgroundColor(Color.BLACK);
        launch.setClickable(true);
        LinearLayout lc = new LinearLayout(a);
        lc.setOrientation(LinearLayout.VERTICAL);
        lc.setGravity(Gravity.CENTER_HORIZONTAL);
        FrameLayout ring = new FrameLayout(a);
        ring.addView(new RingLoaderView(a), new LayoutParams(MATCH, MATCH));
        ImageView small = new ImageView(a);
        small.setImageBitmap(Ui.asset(a, "logo.png"));
        small.setAdjustViewBounds(true);
        small.setScaleType(ImageView.ScaleType.FIT_CENTER);
        ring.addView(small, new LayoutParams(Ui.dp(50), WRAP, Gravity.CENTER));
        lc.addView(ring, Ui.lp(Ui.dp(88), Ui.dp(88)));
        launchStatus = Ui.text(a, "", 15, Ui.TEXT, Ui.medium());
        launchStatus.setGravity(Gravity.CENTER);
        lc.addView(launchStatus, Ui.lp(Ui.dp(380), WRAP, 0, Ui.dp(24), 0, 0));
        TextView sub = Ui.text(a, "GTA 6  \u00B7  GML Cloud session", 12, Ui.TEXT_3, Ui.regular());
        sub.setGravity(Gravity.CENTER);
        lc.addView(sub, Ui.lp(Ui.dp(380), WRAP, 0, Ui.dp(8), 0, 0));
        launchProgress = new ProgressLineView(a);
        lc.addView(launchProgress, Ui.lp(Ui.dp(200), Ui.dp(3), 0, Ui.dp(18), 0, 0));
        launch.addView(lc, new LayoutParams(WRAP, WRAP, Gravity.CENTER));
        addView(launch, new LayoutParams(MATCH, MATCH));

        initPlayer();
    }

    private void initPlayer() {
        try {
            MediaPlayer mp = new MediaPlayer();
            player = mp;
            mp.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
                    .build());
            AssetFileDescriptor afd = getContext().getAssets().openFd("gameplay.mp4");
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            afd.close();
            if (surface != null) mp.setSurface(surface);
            mp.setOnPreparedListener(p -> {
                prepared = true;
                videoW = p.getVideoWidth();
                videoH = p.getVideoHeight();
                fitVideo();
                maybeStart();
            });
            mp.setOnVideoSizeChangedListener((p, vw, vh) -> {
                videoW = vw;
                videoH = vh;
                fitVideo();
            });
            mp.setOnCompletionListener(p -> onVideoEnded());
            mp.setOnErrorListener((p, what, extra) -> {
                onVideoEnded();
                return true;
            });
            mp.prepareAsync();
        } catch (Exception e) {
            if (player != null) {
                try {
                    player.release();
                } catch (Exception ignored) {
                }
            }
            player = null;
        }
    }

    /** Fit the 16:9 stream inside the screen (black bars on wide phones), like real cloud gaming. */
    private void fitVideo() {
        int vw = tv.getWidth(), vh = tv.getHeight();
        if (vw == 0 || vh == 0 || videoW == 0 || videoH == 0) return;
        float s = Math.min((float) vw / videoW, (float) vh / videoH);
        float sx = videoW * s / vw, sy = videoH * s / vh;
        Matrix m = new Matrix();
        m.setScale(sx, sy, vw / 2f, vh / 2f);
        tv.setTransform(m);
    }

    void begin() {
        act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        final String[] steps = {
                "Connecting to GML Cloud server\u2026",
                "Allocating cloud GPU\u2026",
                "Optimizing stream for " + info.name + "\u2026",
                "Starting GTA 6\u2026"};
        for (int i = 0; i < steps.length; i++) {
            final int k = i;
            h.postDelayed(() -> {
                launchStatus.setText(steps[k]);
                launchProgress.animateTo((k + 1) / (float) steps.length, 800);
            }, 250 + i * 900L);
        }
        h.postDelayed(() -> {
            launchDone = true;
            maybeStart();
        }, 250 + steps.length * 900L + 250);
    }

    private void maybeStart() {
        if (released || started || ended || !launchDone) return;
        if (player == null) {
            onVideoEnded();
            return;
        }
        if (!prepared || surface == null || !act.isResumedNow()) return;
        started = true;
        try {
            player.start();
        } catch (Exception e) {
            onVideoEnded();
            return;
        }
        launch.animate().alpha(0f).setDuration(450).withEndAction(() -> launch.setVisibility(GONE)).start();
        pad.animate().alpha(1f).setStartDelay(250).setDuration(400).start();
    }

    void onHostPause() {
        if (player != null && started && !ended) {
            try {
                if (player.isPlaying()) player.pause();
            } catch (Exception ignored) {
            }
        }
    }

    void onHostResume() {
        if (released) return;
        if (!started) {
            maybeStart();
            return;
        }
        resumeIfAllowed();
    }

    private void resumeIfAllowed() {
        if (released || ended || userPaused || player == null || surface == null || !act.isResumedNow()) return;
        try {
            if (!player.isPlaying()) player.start();
        } catch (Exception ignored) {
        }
    }

    /** Back button / Options / home button: pause and ask before leaving the session. */
    void onBack() {
        if (released || ended) return; // the error dialog must be answered with OK
        if (dialog != null) {
            closeDialog(true);
            return;
        }
        if (!started) {
            act.quitToHome();
            return;
        }
        userPaused = true;
        try {
            if (player != null && player.isPlaying()) player.pause();
        } catch (Exception ignored) {
        }
        dialog = new OverlayDialog(getContext(), IconView.PAUSE, Ui.BLUE, "Game paused",
                "Quit GTA 6? Your GML Cloud session will end.", null,
                "Resume", () -> closeDialog(true), "Quit", act::quitToHome);
        addView(dialog, new LayoutParams(MATCH, MATCH));
        dialog.show();
    }

    private void closeDialog(boolean resume) {
        if (dialog == null) return;
        final OverlayDialog d = dialog;
        dialog = null;
        d.dismiss(() -> removeView(d));
        if (resume) {
            userPaused = false;
            resumeIfAllowed();
        }
    }

    private void onVideoEnded() {
        if (ended || released) return;
        ended = true;
        act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (dialog != null) {
            removeView(dialog);
            dialog = null;
        }
        if (launch.getVisibility() == VISIBLE) launch.animate().alpha(0f).setDuration(300).start();
        pad.freeze();
        pad.animate().alpha(0f).setDuration(300).start();
        String code = String.format(Locale.US, "Error code: GML-0x%06X", (info.model.hashCode() & 0x7FFFFFFF) % 0xFFFFFF);
        OverlayDialog err = new OverlayDialog(getContext(), IconView.ALERT, Ui.RED,
                "Device Not Compatible",
                "Your " + info.name + " does not meet the minimum requirements to continue streaming GTA 6.",
                code, "OK", act::crashExit, null, null);
        addView(err, new LayoutParams(MATCH, MATCH));
        err.show();
    }

    void release() {
        if (released) return;
        released = true;
        h.removeCallbacksAndMessages(null);
        if (player != null) {
            try {
                player.setOnCompletionListener(null);
                player.setOnErrorListener(null);
                player.setOnPreparedListener(null);
            } catch (Exception ignored) {
            }
            try {
                player.release();
            } catch (Exception ignored) {
            }
            player = null;
        }
        if (surface != null) {
            surface.release();
            surface = null;
        }
        act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    protected void onDetachedFromWindow() {
        release();
        super.onDetachedFromWindow();
    }

    // ------------------------------------------------------------------ TextureView

    @Override
    public void onSurfaceTextureAvailable(SurfaceTexture st, int w, int hh) {
        if (released) return;
        surface = new Surface(st);
        if (player != null) {
            try {
                player.setSurface(surface);
            } catch (Exception ignored) {
            }
        }
        fitVideo();
        if (!started) maybeStart();
        else resumeIfAllowed();
    }

    @Override
    public void onSurfaceTextureSizeChanged(SurfaceTexture st, int w, int hh) {
        fitVideo();
    }

    @Override
    public boolean onSurfaceTextureDestroyed(SurfaceTexture st) {
        if (player != null) {
            try {
                if (player.isPlaying()) player.pause();
                player.setSurface(null);
            } catch (Exception ignored) {
            }
        }
        if (surface != null) {
            surface.release();
            surface = null;
        }
        return true;
    }

    @Override
    public void onSurfaceTextureUpdated(SurfaceTexture st) {
    }
}
