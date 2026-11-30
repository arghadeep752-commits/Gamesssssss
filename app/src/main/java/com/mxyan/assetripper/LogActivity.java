package com.mxyan.assetripper;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.os.Bundle;
import android.view.ViewGroup;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/** Live engine output (AssetRipper console) with copy/share, styled like a terminal. */
public class LogActivity extends Activity {
    private TextView text;
    private TextView subtitle;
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
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Ui.BG);

        TextView title = Ui.title(this, "Engine log", 19);
        subtitle = Ui.text(this, "Live output", 12, Ui.TEXT2, Ui.REGULAR);
        root.addView(Ui.topBar(this,
                Ui.iconButton(this, R.drawable.ic_back, "Back", v -> finish()),
                title, subtitle,
                Ui.iconButton(this, R.drawable.ic_swap, "Switch log", v -> {
                    showFileLog = !showFileLog;
                    refresh(true);
                }),
                Ui.iconButton(this, R.drawable.ic_copy, "Copy", v -> copyAll()),
                Ui.iconButton(this, R.drawable.ic_share, "Share", v -> shareLog())));

        text = new TextView(this);
        text.setTypeface(Ui.MONO);
        text.setTextSize(11);
        text.setTextIsSelectable(true);
        text.setTextColor(0xFFD6DEEB);
        text.setLineSpacing(0, 1.15f);
        int pad = Util.dp(this, 12);
        text.setPadding(pad, pad, pad, pad);
        HorizontalScrollView h = new HorizontalScrollView(this);
        h.addView(text);
        scroll = new ScrollView(this);
        scroll.addView(h);
        scroll.setBackground(Ui.outlined(this, 0xFF0A0C10, Ui.BORDER, 18));
        scroll.setClipToOutline(true);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        int m = Util.dp(this, 12);
        lp.setMargins(m, 0, m, m);
        root.addView(scroll, lp);
        setContentView(root);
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
            return t.isEmpty() ? "(the engine has not written its log file yet)" : t;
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
        subtitle.setText(showFileLog ? "AssetRipper.log file" : "Live console output");
        if (scrollToEnd || atBottom) {
            scroll.post(() -> scroll.fullScroll(ScrollView.FOCUS_DOWN));
        }
    }

    private void copyAll() {
        ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
        String t = content();
        if (t.length() > 200_000) {
            t = t.substring(t.length() - 200_000);
        }
        cm.setPrimaryClip(ClipData.newPlainText("Asset Digger log", t));
        Toast.makeText(this, "Log copied", Toast.LENGTH_SHORT).show();
    }

    private void shareLog() {
        String t = content();
        if (t.length() > 90_000) {
            t = "…" + t.substring(t.length() - 90_000);
        }
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_SUBJECT, "Asset Digger log")
                .putExtra(Intent.EXTRA_TEXT, t);
        startActivity(Intent.createChooser(i, "Share log"));
    }
}
