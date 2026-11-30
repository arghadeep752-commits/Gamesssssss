package com.mxyan.assetripper;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * Lets the user pick an installed app/game and unpacks its APK files (base + split APKs,
 * plus OBB files when readable) into one folder that AssetRipper can load.
 *
 * Play Store games are usually split into several APKs (game data in one, the IL2CPP
 * library in another), so they must be merged before loading to get complete results.
 */
final class AppPicker {
    interface Callback {
        /** Main thread; path of the unpacked folder, or null if cancelled/failed. */
        void onResult(String path);
    }

    private static final String[] UNITY_MARKERS = {
            "assets/bin/Data/globalgamemanagers",
            "assets/bin/Data/data.unity3d",
            "assets/bin/Data/unity default resources",
            "assets/bin/Data/Managed/Metadata/global-metadata.dat",
            "assets/bin/Data/mainData",
    };

    static final class AppItem {
        String label;
        String pkg;
        ApplicationInfo info;
        long size;
        boolean unity;

        @Override
        public String toString() {
            return label;
        }
    }

    private AppPicker() {
    }

    static void show(Activity a, Callback cb) {
        final AlertDialog loading = progressDialog(a, "Finding installed apps…");
        loading.show();
        new Thread(() -> {
            List<AppItem> items = loadApps(a);
            Util.runOnMain(() -> {
                loading.dismiss();
                if (!a.isFinishing()) {
                    showList(a, items, cb);
                }
            });
        }, "app-list").start();
    }

    static AlertDialog progressDialog(Activity a, String message) {
        int pad = Util.dp(a, 20);
        LinearLayout box = new LinearLayout(a);
        box.setOrientation(LinearLayout.HORIZONTAL);
        box.setPadding(pad, pad, pad, pad);
        ProgressBar pb = new ProgressBar(a);
        Ui.tint(pb);
        box.addView(pb);
        TextView tv = new TextView(a);
        tv.setText(message);
        tv.setTextColor(Ui.TEXT);
        tv.setGravity(android.view.Gravity.CENTER_VERTICAL);
        tv.setPadding(pad, 0, 0, 0);
        box.addView(tv);
        return new AlertDialog.Builder(a).setView(box).setCancelable(false).create();
    }

    private static List<AppItem> loadApps(Context c) {
        PackageManager pm = c.getPackageManager();
        List<AppItem> out = new ArrayList<>();
        List<ApplicationInfo> apps = pm.getInstalledApplications(0);
        for (ApplicationInfo ai : apps) {
            boolean system = (ai.flags & ApplicationInfo.FLAG_SYSTEM) != 0
                    && (ai.flags & ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) == 0;
            if (system || ai.packageName.equals(c.getPackageName()) || ai.sourceDir == null) {
                continue;
            }
            AppItem it = new AppItem();
            it.info = ai;
            it.pkg = ai.packageName;
            try {
                it.label = String.valueOf(pm.getApplicationLabel(ai));
            } catch (Exception e) {
                it.label = ai.packageName;
            }
            for (File f : apkFiles(ai)) {
                it.size += f.length();
            }
            it.unity = looksLikeUnity(ai);
            out.add(it);
        }
        out.sort((x, y) -> {
            if (x.unity != y.unity) {
                return x.unity ? -1 : 1;
            }
            return x.label.compareToIgnoreCase(y.label);
        });
        return out;
    }

    private static List<File> apkFiles(ApplicationInfo ai) {
        List<File> files = new ArrayList<>();
        files.add(new File(ai.sourceDir));
        if (ai.splitSourceDirs != null) {
            for (String s : ai.splitSourceDirs) {
                files.add(new File(s));
            }
        }
        return files;
    }

    private static boolean looksLikeUnity(ApplicationInfo ai) {
        if (ai.nativeLibraryDir != null) {
            File dir = new File(ai.nativeLibraryDir);
            if (new File(dir, "libunity.so").exists() || new File(dir, "libil2cpp.so").exists()) {
                return true;
            }
        }
        try (ZipFile z = new ZipFile(ai.sourceDir)) {
            for (String m : UNITY_MARKERS) {
                if (z.getEntry(m) != null) {
                    return true;
                }
            }
        } catch (IOException ignored) {
        }
        return false;
    }

    private static void showList(Activity a, List<AppItem> all, Callback cb) {
        final List<AppItem> shown = new ArrayList<>(all);
        int pad = Util.dp(a, 12);
        LinearLayout root = new LinearLayout(a);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(pad, pad / 2, pad, 0);
        EditText search = new EditText(a);
        search.setHint("Search apps and games");
        search.setSingleLine(true);
        search.setTextColor(Ui.TEXT);
        search.setTextSize(15);
        search.setBackground(Ui.outlined(a, Ui.SURFACE2, Ui.BORDER, 14));
        int sp = Util.dp(a, 14);
        search.setPadding(sp, Util.dp(a, 10), sp, Util.dp(a, 10));
        root.addView(search);
        root.addView(Ui.space(a, 8));
        ListView list = new ListView(a);
        final BaseAdapter adapter = new BaseAdapter() {
            @Override
            public int getCount() {
                return shown.size();
            }

            @Override
            public Object getItem(int position) {
                return shown.get(position);
            }

            @Override
            public long getItemId(int position) {
                return position;
            }

            @Override
            public View getView(int position, View convertView, ViewGroup parent) {
                AppItem it = shown.get(position);
                String sub = it.pkg + "  •  " + Util.formatSize(it.size) + (it.unity ? "  •  Unity game" : "");
                LinearLayout row = Ui.row(a, it.unity ? R.drawable.ic_gamepad : R.drawable.ic_phone,
                        it.unity ? Ui.ACCENT : Ui.TEXT2, it.label, sub);
                row.setClickable(false);
                row.setFocusable(false);
                row.setBackground(null);
                return row;
            }
        };
        list.setSelector(Ui.rippleOnly(a, 14));
        list.setDivider(null);
        list.setAdapter(adapter);
        int h = (int) (a.getResources().getDisplayMetrics().heightPixels * 0.55f);
        root.addView(list, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, h));
        TextView hint = new TextView(a);
        hint.setTextSize(12);
        hint.setTextColor(Ui.TEXT3);
        hint.setPadding(0, Util.dp(a, 8), 0, 0);
        hint.setText("Unity games are listed first. The game's APK files are unpacked into this app's storage so AssetRipper can read them.");
        root.addView(hint);

        final boolean[] done = {false};
        final AlertDialog dialog = new AlertDialog.Builder(a)
                .setTitle("Installed apps and games")
                .setView(root)
                .setNegativeButton("Cancel", null)
                .create();
        dialog.setOnDismissListener(d -> {
            if (!done[0]) {
                done[0] = true;
                cb.onResult(null);
            }
        });
        search.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
            }

            @Override
            public void afterTextChanged(Editable s) {
                String q = s.toString().trim().toLowerCase(Locale.ROOT);
                shown.clear();
                for (AppItem it : all) {
                    if (q.isEmpty() || it.label.toLowerCase(Locale.ROOT).contains(q) || it.pkg.contains(q)) {
                        shown.add(it);
                    }
                }
                adapter.notifyDataSetChanged();
            }
        });
        list.setOnItemClickListener((parent, view, position, id) -> {
            AppItem it = shown.get(position);
            done[0] = true;
            dialog.dismiss();
            confirmAndUnpack(a, it, cb);
        });
        dialog.show();
    }

    private static void confirmAndUnpack(Activity a, AppItem it, Callback cb) {
        long free = a.getFilesDir().getUsableSpace();
        String msg = it.label + " (" + Util.formatSize(it.size) + ") will be unpacked so AssetRipper can read it.\n\n"
                + "Free space: " + Util.formatSize(free) + ". Unpacking needs roughly as much space as the game itself.";
        if (!it.unity) {
            msg = "This app does not look like a Unity game, so AssetRipper may find nothing in it.\n\n" + msg;
        }
        final boolean[] answered = {false};
        AlertDialog d = new AlertDialog.Builder(a)
                .setTitle("Unpack game?")
                .setMessage(msg)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Unpack and load", (dlg, w) -> {
                    answered[0] = true;
                    unpackWithProgress(a, it, cb);
                })
                .create();
        d.setOnDismissListener(x -> {
            if (!answered[0]) {
                cb.onResult(null);
            }
        });
        d.show();
    }

    private static void unpackWithProgress(Activity a, AppItem it, Callback cb) {
        int pad = Util.dp(a, 20);
        LinearLayout box = new LinearLayout(a);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, pad, pad, pad);
        final TextView tv = new TextView(a);
        tv.setText("Preparing…");
        box.addView(tv);
        final ProgressBar bar = new ProgressBar(a, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(1000);
        Ui.tint(bar);
        box.addView(bar);
        final AlertDialog dlg = new AlertDialog.Builder(a)
                .setTitle("Unpacking " + it.label)
                .setView(box)
                .setCancelable(false)
                .create();
        dlg.show();
        new Thread(() -> {
            String path = null;
            String error = null;
            try {
                path = unpack(a, it, (done, total, what) -> Util.runOnMain(() -> {
                    tv.setText(what + "\n" + Util.formatSize(done) + " / " + Util.formatSize(total));
                    bar.setProgress(total > 0 ? (int) (done * 1000 / total) : 0);
                })).getAbsolutePath();
            } catch (Exception e) {
                error = e.getMessage() != null ? e.getMessage() : e.toString();
            }
            final String fp = path;
            final String fe = error;
            Util.runOnMain(() -> {
                dlg.dismiss();
                if (fe != null) {
                    Toast.makeText(a, "Unpacking failed: " + fe, Toast.LENGTH_LONG).show();
                }
                cb.onResult(fp);
            });
        }, "app-unpack").start();
    }

    interface UnpackProgress {
        void onProgress(long done, long total, String what);
    }

    private static boolean wanted(String name, boolean wholeArchive) {
        if (name.startsWith("/") || name.contains("../") || name.endsWith("/")) {
            return false;
        }
        return wholeArchive || name.startsWith("assets/") || name.startsWith("lib/");
    }

    static File unpack(Context c, AppItem it, UnpackProgress progress) throws IOException {
        File stagingRoot = new File(c.getFilesDir(), "staging");
        Util.deleteRecursive(stagingRoot); // keep only one unpacked game at a time
        File out = new File(stagingRoot, it.pkg);
        if (!out.mkdirs() && !out.isDirectory()) {
            throw new IOException("Cannot create " + out);
        }
        List<File> sources = new ArrayList<>(apkFiles(it.info));
        List<File> obbs = new ArrayList<>();
        File obbDir = new File(Util.primaryStorage(), "Android/obb/" + it.pkg);
        File[] obbFiles = obbDir.listFiles((d, n) -> n.toLowerCase(Locale.US).endsWith(".obb"));
        if (obbFiles != null) {
            for (File f : obbFiles) {
                if (f.canRead()) {
                    obbs.add(f);
                }
            }
        }
        sources.addAll(obbs);

        long total = 0;
        for (File src : sources) {
            boolean whole = obbs.contains(src);
            try (ZipFile z = new ZipFile(src)) {
                Enumeration<? extends ZipEntry> en = z.entries();
                while (en.hasMoreElements()) {
                    ZipEntry e = en.nextElement();
                    if (wanted(e.getName(), whole) && e.getSize() > 0) {
                        total += e.getSize();
                    }
                }
            }
        }
        long free = c.getFilesDir().getUsableSpace();
        if (total + 32L * 1024 * 1024 > free) {
            Util.deleteRecursive(stagingRoot);
            throw new IOException("Not enough free space: needs " + Util.formatSize(total) + ", "
                    + Util.formatSize(free) + " free.");
        }

        String outPath = out.getCanonicalPath() + File.separator;
        byte[] buf = new byte[256 * 1024];
        long done = 0;
        long lastReport = 0;
        for (File src : sources) {
            boolean whole = obbs.contains(src);
            try (ZipFile z = new ZipFile(src)) {
                Enumeration<? extends ZipEntry> en = z.entries();
                while (en.hasMoreElements()) {
                    ZipEntry e = en.nextElement();
                    String name = e.getName();
                    if (!wanted(name, whole) || e.isDirectory()) {
                        continue;
                    }
                    File target = new File(out, name);
                    if (!target.getCanonicalPath().startsWith(outPath)) {
                        continue;
                    }
                    File parent = target.getParentFile();
                    if (parent != null) {
                        //noinspection ResultOfMethodCallIgnored
                        parent.mkdirs();
                    }
                    try (InputStream in = z.getInputStream(e); OutputStream os = new FileOutputStream(target)) {
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            os.write(buf, 0, n);
                            done += n;
                            if (progress != null && done - lastReport >= 4 * 1024 * 1024) {
                                lastReport = done;
                                progress.onProgress(done, total, src.getName());
                            }
                        }
                    }
                }
            }
        }
        if (progress != null) {
            progress.onProgress(total, total, "Done");
        }
        return out;
    }
}
