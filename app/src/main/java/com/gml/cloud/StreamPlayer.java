package com.gml.cloud;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.Surface;

import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * The "cloud stream". Game audio plays through MediaPlayer and drives the clock; the video is
 * decoded frame by frame with MediaCodec. Owning every frame lets the app cap the frame rate,
 * switch quality mid-game and show real stutter when a setting is too heavy for the phone.
 */
final class StreamPlayer {
    interface Listener {
        void onReady();

        void onEnded();

        void onFailed();
    }

    private static final String TAG = "GML";
    private final Context ctx;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Object clockLock = new Object();
    private MediaPlayer audio;
    private boolean ready;
    private boolean released;
    private boolean playing;
    private Surface surface;
    private String asset;
    private VideoThread video;
    private long basePos;
    private long baseAt;
    private boolean running;

    /** Frame-rate cap requested by the settings (30/60...). */
    volatile int fpsCap = 60;
    /** 0 = smooth ... 3+ = the phone is overloaded (stutter and dropped frames). */
    volatile float load;
    volatile int measuredFps;
    volatile int dropped;
    volatile String decoder = "";

    private final Runnable sync = new Runnable() {
        @Override
        public void run() {
            if (released || !playing || audio == null) return;
            try {
                long pos = audio.getCurrentPosition();
                synchronized (clockLock) {
                    long now = SystemClock.uptimeMillis();
                    long cur = running ? basePos + (now - baseAt) : basePos;
                    if (Math.abs(pos - cur) > 45) {
                        basePos = pos;
                        baseAt = now;
                    }
                }
            } catch (Exception ignored) {
            }
            main.postDelayed(this, 250);
        }
    };

    StreamPlayer(Context c, Listener l) {
        ctx = c.getApplicationContext();
        listener = l;
        try {
            MediaPlayer mp = new MediaPlayer();
            audio = mp;
            mp.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
                    .build());
            AssetFileDescriptor afd = ctx.getAssets().openFd("audio.m4a");
            try {
                mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            } finally {
                afd.close();
            }
            mp.setOnPreparedListener(p -> {
                ready = true;
                if (!released) listener.onReady();
            });
            mp.setOnCompletionListener(p -> {
                playing = false;
                pauseClock();
                if (!released) listener.onEnded();
            });
            mp.setOnErrorListener((p, what, extra) -> {
                Log.w(TAG, "audio error " + what + "/" + extra);
                if (!released) listener.onFailed();
                return true;
            });
            mp.prepareAsync();
        } catch (Exception e) {
            Log.w(TAG, "audio init failed", e);
            audio = null;
            main.post(() -> {
                if (!released) listener.onFailed();
            });
        }
    }

    // ------------------------------------------------------------------ clock

    long clock() {
        synchronized (clockLock) {
            return running ? basePos + (SystemClock.uptimeMillis() - baseAt) : basePos;
        }
    }

    private void startClock(long pos) {
        synchronized (clockLock) {
            basePos = pos;
            baseAt = SystemClock.uptimeMillis();
            running = true;
        }
    }

    private void pauseClock() {
        synchronized (clockLock) {
            if (running) {
                basePos = basePos + (SystemClock.uptimeMillis() - baseAt);
                running = false;
            }
        }
    }

    // ------------------------------------------------------------------ playback

    boolean isReady() {
        return ready;
    }

    boolean isPlaying() {
        return playing;
    }

    void play() {
        if (released || audio == null || !ready || playing) return;
        try {
            audio.start();
        } catch (Exception e) {
            return;
        }
        playing = true;
        long pos;
        try {
            pos = audio.getCurrentPosition();
        } catch (Exception e) {
            pos = clock();
        }
        startClock(pos);
        main.removeCallbacks(sync);
        main.postDelayed(sync, 250);
    }

    void pause() {
        if (!playing) return;
        playing = false;
        try {
            if (audio != null) audio.pause();
        } catch (Exception ignored) {
        }
        pauseClock();
        main.removeCallbacks(sync);
    }

    void setVolume(float v) {
        try {
            if (audio != null) audio.setVolume(v, v);
        } catch (Exception ignored) {
        }
    }

    void setSurface(Surface s) {
        surface = s;
        restartVideo();
    }

    /** Switch the video quality; continues from the current position. */
    void setAsset(String a) {
        if (a == null || a.equals(asset)) return;
        asset = a;
        restartVideo();
    }

    private void restartVideo() {
        stopVideo();
        if (released || surface == null || asset == null) return;
        video = new VideoThread(asset, surface, clock());
        video.start();
    }

    private void stopVideo() {
        VideoThread v = video;
        video = null;
        if (v == null) return;
        v.quit = true;
        v.interrupt();
        try {
            v.join(1000);
        } catch (InterruptedException ignored) {
        }
    }

    void release() {
        if (released) return;
        released = true;
        main.removeCallbacks(sync);
        stopVideo();
        if (audio != null) {
            try {
                audio.release();
            } catch (Exception ignored) {
            }
            audio = null;
        }
    }

    // ------------------------------------------------------------------ video

    private final class VideoThread extends Thread {
        private final String file;
        private final Surface out;
        private final Random rnd = new Random();
        private long startPos;
        private long nextAt = Long.MIN_VALUE;
        volatile boolean quit;

        VideoThread(String file, Surface out, long startPos) {
            super("gml-video");
            this.file = file;
            this.out = out;
            this.startPos = startPos;
        }

        @Override
        public void run() {
            for (String name : decoders()) {
                if (quit) return;
                try {
                    decode(name);
                    return;
                } catch (InterruptedException e) {
                    return;
                } catch (Throwable t) {
                    Log.w(TAG, "decoder " + name + " failed: " + t);
                    startPos = clock();
                    try {
                        Thread.sleep(120);
                    } catch (InterruptedException e) {
                        return;
                    }
                }
            }
        }

        /** Hardware H.264 decoders first, then software ones as a fallback. */
        private List<String> decoders() {
            List<String> hw = new ArrayList<>();
            List<String> sw = new ArrayList<>();
            try {
                MediaCodecList list = new MediaCodecList(MediaCodecList.REGULAR_CODECS);
                for (MediaCodecInfo ci : list.getCodecInfos()) {
                    if (ci.isEncoder()) continue;
                    for (String t : ci.getSupportedTypes()) {
                        if (t.equalsIgnoreCase("video/avc")) {
                            if (DeviceInfo.isHardware(ci)) hw.add(ci.getName());
                            else sw.add(ci.getName());
                            break;
                        }
                    }
                }
            } catch (Throwable ignored) {
            }
            hw.addAll(sw);
            if (hw.isEmpty()) hw.add(null);
            return hw;
        }

        private void decode(String name) throws Exception {
            MediaExtractor ex = new MediaExtractor();
            MediaCodec codec = null;
            try {
                AssetFileDescriptor afd = ctx.getAssets().openFd(file);
                try {
                    ex.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                } finally {
                    afd.close();
                }
                MediaFormat fmt = null;
                for (int i = 0; i < ex.getTrackCount(); i++) {
                    MediaFormat f = ex.getTrackFormat(i);
                    String m = f.getString(MediaFormat.KEY_MIME);
                    if (m != null && m.startsWith("video/")) {
                        ex.selectTrack(i);
                        fmt = f;
                        break;
                    }
                }
                if (fmt == null) throw new IllegalStateException("no video track in " + file);
                ex.seekTo(Math.max(0, startPos) * 1000L, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
                String mime = fmt.getString(MediaFormat.KEY_MIME);
                for (int attempt = 0; ; attempt++) {
                    codec = name != null ? MediaCodec.createByCodecName(name) : MediaCodec.createDecoderByType(mime);
                    try {
                        codec.configure(fmt, out, null, 0);
                        break;
                    } catch (RuntimeException e) {
                        // The surface may still be held by the previous decoder for a moment.
                        codec.release();
                        codec = null;
                        if (attempt >= 4 || quit) throw e;
                        Thread.sleep(150);
                    }
                }
                codec.start();
                decoder = codec.getName();
                Log.i(TAG, "video " + file + " via " + decoder + " from " + startPos + " ms");
                loop(ex, codec);
            } finally {
                if (codec != null) {
                    try {
                        codec.stop();
                    } catch (Throwable ignored) {
                    }
                    try {
                        codec.release();
                    } catch (Throwable ignored) {
                    }
                }
                try {
                    ex.release();
                } catch (Throwable ignored) {
                }
            }
        }

        private void loop(MediaExtractor ex, MediaCodec codec) throws InterruptedException {
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            boolean inDone = false;
            int frames = 0;
            long win = SystemClock.uptimeMillis();
            while (!quit) {
                if (!inDone) {
                    int ii = codec.dequeueInputBuffer(4000);
                    if (ii >= 0) {
                        ByteBuffer buf = codec.getInputBuffer(ii);
                        int n = buf == null ? -1 : ex.readSampleData(buf, 0);
                        if (n < 0) {
                            codec.queueInputBuffer(ii, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            inDone = true;
                        } else {
                            codec.queueInputBuffer(ii, 0, n, ex.getSampleTime(), 0);
                            ex.advance();
                        }
                    }
                }
                int oi = codec.dequeueOutputBuffer(info, 4000);
                if (oi < 0) continue;
                boolean eos = (info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                long pts = info.presentationTimeUs / 1000L;
                boolean render = false;
                if (!eos) {
                    // Wait for this frame's time on the audio clock (the clock stops while paused).
                    while (!quit) {
                        long early = pts - clock();
                        if (early <= 3) break;
                        Thread.sleep(Math.min(early, 8));
                    }
                    if (quit) {
                        codec.releaseOutputBuffer(oi, false);
                        break;
                    }
                    if (clock() - pts > 150) dropped++;
                    else render = decide(pts);
                }
                codec.releaseOutputBuffer(oi, render);
                if (render) frames++;
                long now = SystemClock.uptimeMillis();
                if (now - win >= 1000) {
                    measuredFps = Math.round(frames * 1000f / (now - win));
                    frames = 0;
                    win = now;
                }
                if (eos) break;
            }
        }

        /** Show or skip this frame: the FPS cap, plus irregular frame times and hitches under load. */
        private boolean decide(long pts) {
            if (pts < nextAt) return false;
            float cap = Math.max(1, Math.min(fpsCap, 60));
            float l = load;
            float eff;
            if (l <= 0.05f) eff = cap;
            else if (l < 1f) eff = cap * (1f - 0.22f * l);
            else if (l < 2f) eff = cap * (0.78f - 0.33f * (l - 1f));
            else eff = cap * Math.max(0.12f, 0.45f - 0.18f * (l - 2f));
            float interval = 1000f / eff;
            if (l > 0.05f) interval *= 0.65f + rnd.nextFloat() * (0.7f + 0.25f * l);
            if (l > 0.4f && rnd.nextFloat() < 0.012f * l * l) interval += 90 + rnd.nextInt(90 + (int) (160 * l));
            nextAt = pts + (long) interval - 5;
            return true;
        }
    }
}
