package com.mxyan.assetripper;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Menu;
import android.view.MenuItem;
import android.widget.HorizontalScrollView;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/** Shows AssetRipper's console output (live) and lets the user copy or share it. */
public class LogActivity extends Activity {
    private static final int MENU_REFRESH = 1;
    private static final int MENU_COPY = 2;
    private static final int MENU_SHARE = 3;
    private static final int MENU_FILE_LOG = 4;

    private TextView text;
    private ScrollView scroll;
    private boolean showFileLog;
    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            refresh(false);
            Util.MAIN.postDelayed(this, 1500);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getActionBar() != null) {
            getActionBar().setDisplayHomeAsUpEnabled(true);
        }
        text = new TextView(this);
        text.setTypeface(Typeface.MONOSPACE);
        text.setTextSize(11);
        text.setTextIsSelectable(true);
        text.setTextColor(Color.rgb(220, 220, 220));
        int pad = Util.dp(this, 8);
        text.setPadding(pad, pad, pad, pad);
        HorizontalScrollView h = new HorizontalScrollView(this);
        h.addView(text);
        scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.rgb(24, 26, 32));
        scroll.addView(h);
        setContentView(scroll);
        refresh(true);
    }

    @Override
    protected void onResume() {
        super.onResume();
        Util.MAIN.postDelayed(ticker, 1500);
    }

    @Override
    protected void onPause() {
        super.onPause();
        Util.MAIN.removeCallbacks(ticker);
    }

    private String content() {
        ServerController s = ServerController.get(this);
        if (showFileLog) {
            String t = Util.readTail(s.assetRipperLogFile(), 400_000);
            return t.isEmpty() ? "(AssetRipper has not written its log file yet)" : t;
        }
        String t = s.logSnapshot();
        if (t.isEmpty()) {
            t = Util.readTail(s.consoleLogFile(), 400_000);
        }
        if (t.isEmpty()) {
            t = Util.readTail(new java.io.File(s.logsDir(), "console.previous.log"), 400_000);
        }
        return t.isEmpty() ? "(no output yet)" : t;
    }

    private void refresh(boolean scrollToEnd) {
        boolean atBottom = scroll.getChildAt(0) == null
                || scroll.getScrollY() + scroll.getHeight() >= scroll.getChildAt(0).getHeight() - Util.dp(this, 40);
        text.setText(content());
        setTitle(showFileLog ? "AssetRipper.log" : "Console output");
        if (scrollToEnd || atBottom) {
            scroll.post(() -> scroll.fullScroll(ScrollView.FOCUS_DOWN));
        }
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        menu.add(0, MENU_REFRESH, 0, "Refresh").setShowAsAction(MenuItem.SHOW_AS_ACTION_IF_ROOM);
        menu.add(0, MENU_SHARE, 1, "Share").setShowAsAction(MenuItem.SHOW_AS_ACTION_IF_ROOM);
        menu.add(0, MENU_COPY, 2, "Copy all");
        menu.add(0, MENU_FILE_LOG, 3, "Switch: console / AssetRipper.log");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        switch (item.getItemId()) {
            case android.R.id.home:
                finish();
                return true;
            case MENU_REFRESH:
                refresh(true);
                return true;
            case MENU_COPY: {
                ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                String t = content();
                if (t.length() > 200_000) {
                    t = t.substring(t.length() - 200_000);
                }
                cm.setPrimaryClip(ClipData.newPlainText("AssetRipper log", t));
                Toast.makeText(this, "Log copied", Toast.LENGTH_SHORT).show();
                return true;
            }
            case MENU_SHARE: {
                String t = content();
                if (t.length() > 90_000) {
                    t = "…" + t.substring(t.length() - 90_000);
                }
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_SUBJECT, "AssetRipper Mobile log")
                        .putExtra(Intent.EXTRA_TEXT, t);
                startActivity(Intent.createChooser(i, "Share log"));
                return true;
            }
            case MENU_FILE_LOG:
                showFileLog = !showFileLog;
                refresh(true);
                return true;
            default:
                return super.onOptionsItemSelected(item);
        }
    }
}
