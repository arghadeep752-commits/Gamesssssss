package com.mxyan.assetripper;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** A modern bottom sheet (rounded top, drag handle, icon rows) built from plain framework views. */
final class Sheet {
    private final Activity act;
    private final Dialog dialog;
    private final LinearLayout list;

    Sheet(Activity act, String title, String subtitle) {
        this.act = act;
        dialog = new Dialog(act, android.R.style.Theme_Material_Dialog_NoActionBar);
        LinearLayout box = new LinearLayout(act);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackground(Ui.sheet(act, Ui.SURFACE, 28));
        int pad = Ui.dp(act, 20);
        box.setPadding(pad, Ui.dp(act, 10), pad, Ui.dp(act, 18));

        View handle = new View(act);
        handle.setBackground(Ui.rounded(act, Ui.BORDER, 999));
        LinearLayout.LayoutParams hp = new LinearLayout.LayoutParams(Ui.dp(act, 36), Ui.dp(act, 4));
        hp.gravity = Gravity.CENTER_HORIZONTAL;
        hp.bottomMargin = Ui.dp(act, 14);
        box.addView(handle, hp);

        if (title != null) {
            TextView t = Ui.title(act, title, 20);
            t.setPadding(Ui.dp(act, 4), 0, 0, 0);
            box.addView(t);
        }
        if (subtitle != null) {
            TextView s = Ui.text(act, subtitle, 13.5f, Ui.TEXT2, Ui.REGULAR);
            s.setPadding(Ui.dp(act, 4), Ui.dp(act, 4), 0, 0);
            box.addView(s);
        }
        box.addView(Ui.space(act, 10));

        list = new LinearLayout(act);
        list.setOrientation(LinearLayout.VERTICAL);
        ScrollView scroll = new ScrollView(act);
        scroll.addView(list);
        box.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));

        dialog.setContentView(box);
        Window w = dialog.getWindow();
        if (w != null) {
            w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            w.setGravity(Gravity.BOTTOM);
            w.getDecorView().setPadding(0, 0, 0, 0);
            w.setWindowAnimations(android.R.style.Animation_InputMethod);
            w.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            w.setDimAmount(0.55f);
        }
    }

    Sheet section(String label) {
        TextView t = Ui.text(act, label.toUpperCase(java.util.Locale.ROOT), 11.5f, Ui.TEXT3, Ui.MEDIUM);
        t.setLetterSpacing(0.08f);
        t.setPadding(Ui.dp(act, 6), Ui.dp(act, 14), 0, Ui.dp(act, 6));
        list.addView(t);
        return this;
    }

    Sheet action(int iconRes, String title, String subtitle, Runnable onClick) {
        return action(iconRes, Ui.ACCENT, title, subtitle, true, onClick);
    }

    Sheet action(int iconRes, int tint, String title, String subtitle, boolean enabled, Runnable onClick) {
        LinearLayout row = Ui.row(act, iconRes, tint, title, subtitle);
        if (!enabled) {
            row.setAlpha(0.4f);
            row.setOnClickListener(v -> android.widget.Toast.makeText(act, "Open a game first",
                    android.widget.Toast.LENGTH_SHORT).show());
        } else {
            row.setOnClickListener(v -> {
                dialog.dismiss();
                if (onClick != null) {
                    onClick.run();
                }
            });
        }
        list.addView(row, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        return this;
    }

    Sheet view(View v) {
        list.addView(v);
        return this;
    }

    Sheet note(String text) {
        TextView t = Ui.text(act, text, 12.5f, Ui.TEXT3, Ui.REGULAR);
        t.setPadding(Ui.dp(act, 6), Ui.dp(act, 10), Ui.dp(act, 6), 0);
        list.addView(t);
        return this;
    }

    void dismiss() {
        dialog.dismiss();
    }

    void show() {
        if (act.isFinishing()) {
            return;
        }
        dialog.show();
        Window w = dialog.getWindow();
        if (w != null) {
            // full width at the bottom, also on devices whose dialog theme limits the width
            w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        }
    }
}
