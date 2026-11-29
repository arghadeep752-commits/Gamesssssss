package com.mxyan.assetripper;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * A simple file/folder browser that returns real file-system paths, because the
 * AssetRipper server (a separate Linux program) needs paths, not content:// URIs.
 */
final class PathPicker {
    enum Mode { LOAD, FOLDER, SAVE_FILE }

    interface Callback {
        /** Called once, on the main thread, with a path or null if cancelled. */
        void onResult(String path);
    }

    private static final String PREFS = "picker";
    private static final List<String> GAME_EXTENSIONS = Arrays.asList(
            "apk", "xapk", "apks", "obb", "zip", "unity3d", "bundle", "assets", "ab", "resS", "resource",
            "dat", "ipa");

    private final Activity act;
    private final Mode mode;
    private final Callback callback;
    private final List<Entry> entries = new ArrayList<>();
    private File current;
    private AlertDialog dialog;
    private TextView pathView;
    private TextView emptyView;
    private EditText nameField;
    private ArrayAdapter<Entry> adapter;
    private boolean delivered;

    private static final class Entry {
        final File file;
        final boolean dir;
        final String title;
        final String subtitle;

        Entry(File file, boolean dir, String title, String subtitle) {
            this.file = file;
            this.dir = dir;
            this.title = title;
            this.subtitle = subtitle;
        }
    }

    static void show(Activity a, Mode mode, String initialPath, Callback cb) {
        new PathPicker(a, mode, cb).open(initialPath);
    }

    private PathPicker(Activity act, Mode mode, Callback callback) {
        this.act = act;
        this.mode = mode;
        this.callback = callback;
    }

    private SharedPreferences prefs() {
        return act.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private File startDir(String initialPath) {
        if (initialPath != null && !initialPath.trim().isEmpty()) {
            File f = new File(initialPath.trim());
            if (f.isDirectory()) {
                return f;
            }
            File parent = f.getParentFile();
            if (parent != null && parent.isDirectory()) {
                return parent;
            }
        }
        String last = prefs().getString("last_" + mode.name(), null);
        if (last != null && new File(last).isDirectory()) {
            return new File(last);
        }
        if (mode == Mode.LOAD) {
            File dl = new File(Util.primaryStorage(), "Download");
            return dl.isDirectory() ? dl : Util.primaryStorage();
        }
        File exports = Util.defaultExportFolder();
        //noinspection ResultOfMethodCallIgnored
        exports.mkdirs();
        return exports.isDirectory() ? exports : Util.primaryStorage();
    }

    private void open(String initialPath) {
        int pad = Util.dp(act, 12);
        LinearLayout root = new LinearLayout(act);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(pad, pad / 2, pad, 0);

        pathView = new TextView(act);
        pathView.setTypeface(Typeface.MONOSPACE);
        pathView.setTextSize(12);
        pathView.setMaxLines(3);
        root.addView(pathView);

        LinearLayout bar = new LinearLayout(act);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        Button up = smallButton("⬆ Up");
        up.setOnClickListener(v -> {
            File parent = current == null ? null : current.getParentFile();
            if (parent != null && parent.canRead()) {
                navigate(parent);
            } else {
                showPlaces();
            }
        });
        bar.addView(up);
        Button places = smallButton("📍 Places");
        places.setOnClickListener(v -> showPlaces());
        bar.addView(places);
        if (mode != Mode.LOAD) {
            Button mk = smallButton("＋ Folder");
            mk.setOnClickListener(v -> askNewFolder());
            bar.addView(mk);
        }
        root.addView(bar);

        ListView list = new ListView(act);
        adapter = new ArrayAdapter<Entry>(act, android.R.layout.simple_list_item_2, android.R.id.text1, entries) {
            @Override
            public View getView(int position, View convertView, ViewGroup parent) {
                View v = super.getView(position, convertView, parent);
                Entry e = getItem(position);
                TextView t1 = v.findViewById(android.R.id.text1);
                TextView t2 = v.findViewById(android.R.id.text2);
                if (e != null) {
                    t1.setText(e.title);
                    t2.setText(e.subtitle);
                    boolean dim = mode == Mode.FOLDER && !e.dir;
                    t1.setAlpha(dim ? 0.45f : 1f);
                    t2.setAlpha(dim ? 0.45f : 0.8f);
                }
                return v;
            }
        };
        list.setAdapter(adapter);
        list.setOnItemClickListener((parent, view, position, id) -> onEntry(entries.get(position)));
        emptyView = new TextView(act);
        emptyView.setPadding(pad, pad, pad, pad);
        emptyView.setTextColor(Color.GRAY);
        root.addView(emptyView, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        list.setEmptyView(emptyView);
        int h = (int) (act.getResources().getDisplayMetrics().heightPixels * 0.5f);
        root.addView(list, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, h));

        if (mode == Mode.SAVE_FILE) {
            nameField = new EditText(act);
            nameField.setHint("File name");
            nameField.setSingleLine(true);
            nameField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
            root.addView(nameField);
        }

        TextView hint = new TextView(act);
        hint.setTextSize(12);
        hint.setTextColor(Color.GRAY);
        hint.setPadding(0, pad / 2, 0, 0);
        if (mode == Mode.LOAD) {
            hint.setText("Tap a game file (.apk, .xapk, .obb, bundle…) to load it, or open a folder and tap \"Load this folder\".");
        } else if (mode == Mode.FOLDER) {
            hint.setText("Open the folder you want, then tap \"Use this folder\".");
        } else {
            hint.setText("Choose a folder and a file name.");
        }
        root.addView(hint);

        String title = mode == Mode.LOAD ? "Choose game files" : mode == Mode.FOLDER ? "Choose a folder" : "Save as";
        String positive = mode == Mode.LOAD ? "Load this folder" : mode == Mode.FOLDER ? "Use this folder" : "Save here";
        dialog = new AlertDialog.Builder(act)
                .setTitle(title)
                .setView(root)
                .setNegativeButton("Cancel", null)
                .setPositiveButton(positive, null)
                .create();
        dialog.setOnDismissListener(d -> deliver(null));
        dialog.setOnShowListener(d -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> onPositive()));
        dialog.show();
        navigate(startDir(initialPath));
    }

    private Button smallButton(String text) {
        Button b = new Button(act, null, android.R.attr.buttonStyleSmall);
        b.setText(text);
        b.setAllCaps(false);
        return b;
    }

    private void onPositive() {
        if (current == null) {
            return;
        }
        if (mode == Mode.SAVE_FILE) {
            String name = Util.sanitizeFileName(nameField.getText().toString());
            if (nameField.getText().toString().trim().isEmpty()) {
                Toast.makeText(act, "Type a file name first", Toast.LENGTH_SHORT).show();
                return;
            }
            finish(new File(current, name).getAbsolutePath());
            return;
        }
        if (mode == Mode.FOLDER && !current.canWrite()) {
            Toast.makeText(act, "This folder is not writable. Choose another one.", Toast.LENGTH_LONG).show();
            return;
        }
        finish(current.getAbsolutePath());
    }

    private void onEntry(Entry e) {
        if (e.dir) {
            navigate(e.file);
            return;
        }
        if (mode == Mode.LOAD) {
            finish(e.file.getAbsolutePath());
        } else if (mode == Mode.SAVE_FILE) {
            nameField.setText(e.file.getName());
        } else {
            Toast.makeText(act, "Choose a folder (tap \"Use this folder\")", Toast.LENGTH_SHORT).show();
        }
    }

    private void finish(String path) {
        if (current != null) {
            prefs().edit().putString("last_" + mode.name(), current.getAbsolutePath()).apply();
        }
        deliver(path);
        if (dialog != null) {
            dialog.dismiss();
        }
    }

    private void deliver(String path) {
        if (delivered) {
            return;
        }
        delivered = true;
        callback.onResult(path);
    }

    private void navigate(File dir) {
        current = dir;
        pathView.setText(Util.displayPath(dir.getAbsolutePath()));
        entries.clear();
        File[] files = dir.listFiles();
        if (files == null) {
            emptyView.setText(StoragePermission.granted(act)
                    ? "This folder cannot be read."
                    : "Storage permission is missing. Allow \"Files and media\" for AssetRipper Mobile in Android settings.");
        } else {
            emptyView.setText("(empty folder)");
            List<File> dirs = new ArrayList<>();
            List<File> plain = new ArrayList<>();
            for (File f : files) {
                if (f.getName().startsWith(".")) {
                    continue;
                }
                if (f.isDirectory()) {
                    dirs.add(f);
                } else {
                    plain.add(f);
                }
            }
            java.util.Comparator<File> byName = (a, b) -> a.getName().compareToIgnoreCase(b.getName());
            dirs.sort(byName);
            plain.sort(byName);
            for (File f : dirs) {
                entries.add(new Entry(f, true, "📁  " + f.getName(), "Folder"));
            }
            for (File f : plain) {
                String ext = extension(f.getName());
                boolean game = GAME_EXTENSIONS.contains(ext) || ext.isEmpty();
                String icon = game ? "🎮  " : "📄  ";
                entries.add(new Entry(f, false, icon + f.getName(), Util.formatSize(f.length())));
            }
        }
        adapter.notifyDataSetChanged();
    }

    private static String extension(String name) {
        int dot = name.lastIndexOf('.');
        return dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.US);
    }

    private void showPlaces() {
        final List<File> places = new ArrayList<>();
        final List<String> labels = new ArrayList<>();
        List<File> roots = Util.storageRoots(act);
        for (int i = 0; i < roots.size(); i++) {
            places.add(roots.get(i));
            labels.add(i == 0 ? "📱  Internal storage" : "💾  SD card (" + roots.get(i).getName() + ")");
        }
        addPlace(places, labels, new File(Util.primaryStorage(), "Download"), "⬇  Download");
        addPlace(places, labels, Util.assetRipperFolder(), "📦  AssetRipper folder");
        addPlace(places, labels, Util.defaultExportFolder(), "📤  AssetRipper exports");
        addPlace(places, labels, new File(act.getFilesDir(), "imports"), "📥  Files opened with this app");
        addPlace(places, labels, new File(act.getFilesDir(), "staging"), "🎮  Unpacked installed games");
        new AlertDialog.Builder(act)
                .setTitle("Places")
                .setItems(labels.toArray(new String[0]), (d, which) -> navigate(places.get(which)))
                .show();
    }

    private static void addPlace(List<File> places, List<String> labels, File f, String label) {
        if (f.isDirectory()) {
            places.add(f);
            labels.add(label);
        }
    }

    private void askNewFolder() {
        if (current == null) {
            return;
        }
        final EditText input = new EditText(act);
        input.setSingleLine(true);
        input.setHint("Folder name");
        int pad = Util.dp(act, 16);
        LinearLayout wrap = new LinearLayout(act);
        wrap.setPadding(pad, pad / 2, pad, 0);
        wrap.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        new AlertDialog.Builder(act)
                .setTitle("New folder")
                .setView(wrap)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Create", (d, w) -> {
                    String name = Util.sanitizeFileName(input.getText().toString());
                    File f = new File(current, name);
                    if (f.isDirectory() || f.mkdirs()) {
                        navigate(f);
                    } else {
                        Toast.makeText(act, "Could not create " + name, Toast.LENGTH_LONG).show();
                    }
                })
                .show();
    }
}
