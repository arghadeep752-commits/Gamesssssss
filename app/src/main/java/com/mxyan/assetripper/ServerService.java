package com.mxyan.assetripper;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * Foreground service that keeps the AssetRipper server alive (and the CPU awake) while the
 * user switches apps, for example during a long export.
 */
public class ServerService extends Service implements ServerController.Listener {
    static final String ACTION_START = "com.mxyan.assetripper.START";
    static final String ACTION_STOP = "com.mxyan.assetripper.STOP";
    private static final String CHANNEL = "server";
    private static final int NOTIFICATION_ID = 1;

    private PowerManager.WakeLock wakeLock;
    private ServerController server;

    static void start(Context c) {
        Intent i = new Intent(c, ServerService.class).setAction(ACTION_START);
        c.startForegroundService(i);
    }

    static void stop(Context c) {
        Intent i = new Intent(c, ServerService.class).setAction(ACTION_STOP);
        try {
            c.startService(i);
        } catch (Exception e) {
            ServerController.get(c).stop();
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        server = ServerController.get(this);
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Asset Digger engine",
                NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Shown while the Asset Digger engine is running");
        nm.createNotificationChannel(ch);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            server.removeListener(this);
            server.stop();
            releaseWakeLock();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        startForeground(NOTIFICATION_ID, buildNotification("Starting…"));
        acquireWakeLock();
        server.removeListener(this);
        server.addListener(this);
        server.start();
        return START_NOT_STICKY;
    }

    @Override
    public void onServerState(ServerController.State state, String detail) {
        switch (state) {
            case RUNNING:
                acquireWakeLock();
                updateNotification("Engine running - tap to open");
                break;
            case INSTALLING:
            case STARTING:
                acquireWakeLock();
                updateNotification(detail);
                break;
            case FAILED:
                updateNotification("Stopped - tap to see what happened");
                releaseWakeLock();
                break;
            case IDLE:
                // Also passed through during a restart, so the service keeps running;
                // it ends on ACTION_STOP or when the app is swiped away.
                updateNotification("Stopped");
                releaseWakeLock();
                break;
            default:
                break;
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // The user swiped the app away: shut the server down with it.
        server.removeListener(this);
        server.stop();
        releaseWakeLock();
        stopForeground(true);
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        server.removeListener(this);
        releaseWakeLock();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification buildNotification(String text) {
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1,
                new Intent(this, ServerService.class).setAction(ACTION_STOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_server)
                .setContentTitle("Asset Digger")
                .setColor(0xFFFFB547)
                .setContentText(text)
                .setContentIntent(open)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .addAction(new Notification.Action.Builder(null, "Stop", stop).build())
                .build();
    }

    private void updateNotification(String text) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        nm.notify(NOTIFICATION_ID, buildNotification(text));
    }

    private void acquireWakeLock() {
        if (wakeLock == null) {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AssetDigger:engine");
            wakeLock.setReferenceCounted(false);
        }
        if (!wakeLock.isHeld()) {
            wakeLock.acquire(6 * 60 * 60 * 1000L);
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
    }
}
