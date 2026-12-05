package com.gml.cloud;

import android.app.Activity;
import android.content.Context;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.os.SystemClock;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.DisplayCutout;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.FrameLayout;

/**
 * GML Cloud: device detection -> landscape warning -> home (GTA 6) -> game page -> PLAY ->
 * gameplay video with PS5-style controls -> "Device Not Compatible" -> OK closes the app.
 */
public class MainActivity extends Activity {
    private static final int SPLASH = 0, ROTATE = 1, HOME = 2, GAME = 3, PLAY = 4, SETTINGS = 5;

    private final Handler h = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private View current;
    private SplashView splash;
    private PlayView play;
    private DeviceInfo info;
    private Settings settings;
    private int settingsReturn = HOME;
    private int stage = SPLASH;
    private boolean resumed;
    private boolean exiting;
    private long lastNav;

    @Override
    @SuppressWarnings("deprecation")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Ui.init(this);
        settings = Settings.load(this);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
        w.setStatusBarColor(Color.BLACK);
        w.setNavigationBarColor(Color.BLACK);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);

        root = new FrameLayout(this);
        root.setBackgroundColor(Ui.BG);
        setContentView(root);
        immersive();

        splash = new SplashView(this);
        splash.applyOrientation(isLandscape());
        show(splash, false);

        // Detect the phone in the background (the GPU query needs its own GL context).
        Display display = getWindowManager().getDefaultDisplay();
        DisplayMetrics dm = new DisplayMetrics();
        display.getRealMetrics(dm);
        final int dw = dm.widthPixels, dh = dm.heightPixels;
        final float hz = display.getRefreshRate();
        int modesHz = Math.round(hz);
        if (Build.VERSION.SDK_INT >= 23) {
            for (Display.Mode m : display.getSupportedModes()) modesHz = Math.max(modesHz, Math.round(m.getRefreshRate()));
        }
        boolean hdrScreen = false;
        if (Build.VERSION.SDK_INT >= 24) {
            try {
                Display.HdrCapabilities hc = display.getHdrCapabilities();
                hdrScreen = hc != null && hc.getSupportedHdrTypes().length > 0;
            } catch (Throwable ignored) {
            }
        }
        final int maxHz = modesHz;
        final boolean hdr = hdrScreen;
        final Context app = getApplicationContext();
        new Thread(() -> {
            DeviceInfo d;
            try {
                d = DeviceInfo.detect(app, dw, dh, hz, maxHz, hdr);
            } catch (Throwable t) {
                d = DeviceInfo.fallback();
            }
            final DeviceInfo result = d;
            h.post(() -> deliverInfo(result));
        }, "gml-device-detect").start();
        h.postDelayed(() -> deliverInfo(DeviceInfo.fallback()), 6000); // safety net

        splash.start(this::afterSplash);
    }

    private void deliverInfo(DeviceInfo d) {
        if (info != null) return;
        info = d;
        if (splash != null) splash.setInfo(d);
    }

    // ------------------------------------------------------------------ flow

    private void afterSplash() {
        splash = null;
        if (isLandscape()) {
            goHome();
        } else {
            stage = ROTATE;
            show(new RotateView(this), true);
        }
    }

    void forceLandscape() {
        if (stage == ROTATE) goHome();
    }

    private void goHome() {
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        stage = HOME;
        show(new HomeView(this, info, settings), true);
    }

    void openGame() {
        if (stage != HOME || !navOk()) return;
        stage = GAME;
        show(new GameView(this, info, settings), true);
    }

    void backToHome() {
        if (stage != GAME || !navOk()) return;
        stage = HOME;
        show(new HomeView(this, info, settings), true);
    }

    void openSettings() {
        if ((stage != HOME && stage != GAME) || !navOk()) return;
        settingsReturn = stage;
        stage = SETTINGS;
        show(new SettingsView(this, info, settings), true);
    }

    void closeSettings() {
        if (stage != SETTINGS || !navOk()) return;
        stage = settingsReturn;
        show(stage == GAME ? new GameView(this, info, settings) : new HomeView(this, info, settings), true);
    }

    void startGame() {
        if (stage != GAME || !navOk()) return;
        stage = PLAY;
        play = new PlayView(this, info, settings);
        show(play, true);
        play.begin();
    }

    void quitToHome() {
        if (stage != PLAY || exiting) return;
        if (play != null) {
            play.release();
            play = null;
        }
        stage = HOME;
        show(new HomeView(this, info, settings), true);
    }

    /** The "crash": the screen cuts to black and the app closes itself. */
    void crashExit() {
        if (exiting) return;
        exiting = true;
        if (play != null) {
            play.release();
            play = null;
        }
        root.removeAllViews();
        root.setBackgroundColor(Color.BLACK);
        h.postDelayed(() -> {
            finishAndRemoveTask();
            h.postDelayed(() -> {
                Process.killProcess(Process.myPid());
                System.exit(0);
            }, 160);
        }, 60);
    }

    private boolean navOk() {
        long now = SystemClock.uptimeMillis();
        if (now - lastNav < 450) return false;
        lastNav = now;
        return true;
    }

    private void show(final View next, boolean animate) {
        final View old = current;
        current = next;
        root.addView(next, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        if (animate) {
            next.setAlpha(0f);
            next.animate().alpha(1f).setDuration(300).start();
        }
        if (old != null) {
            old.animate().alpha(0f).setDuration(240).withEndAction(() -> root.removeView(old)).start();
        }
    }

    // ------------------------------------------------------------------ system

    @Override
    public void onConfigurationChanged(Configuration nc) {
        super.onConfigurationChanged(nc);
        boolean land = nc.orientation == Configuration.ORIENTATION_LANDSCAPE;
        if (stage == SPLASH && splash != null) splash.applyOrientation(land);
        else if (stage == ROTATE && land) goHome();
        immersive();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (exiting) return;
        if (stage == GAME) {
            backToHome();
            return;
        }
        if (stage == SETTINGS) {
            closeSettings();
            return;
        }
        if (stage == PLAY) {
            if (play != null) play.onBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        immersive();
        if (play != null) play.onHostResume();
    }

    @Override
    protected void onPause() {
        resumed = false;
        if (play != null) play.onHostPause();
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    @Override
    protected void onDestroy() {
        h.removeCallbacksAndMessages(null);
        if (play != null) play.release();
        super.onDestroy();
    }

    boolean isResumedNow() {
        return resumed;
    }

    boolean isLandscape() {
        return getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
    }

    /** Side margin that keeps buttons clear of a punch-hole camera, whichever way the phone is turned. */
    int sideInset() {
        int base = Ui.dp(20);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowInsets wi = getWindow().getDecorView().getRootWindowInsets();
            DisplayCutout dc = wi == null ? null : wi.getDisplayCutout();
            if (dc != null) {
                int m = Math.max(Math.max(dc.getSafeInsetLeft(), dc.getSafeInsetRight()),
                        Math.max(dc.getSafeInsetTop(), dc.getSafeInsetBottom()));
                return Math.max(base, m + Ui.dp(8));
            }
        }
        return base;
    }

    @SuppressWarnings("deprecation")
    void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }
}
