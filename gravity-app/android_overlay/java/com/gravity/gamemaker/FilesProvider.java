package com.gravity.gamemaker;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/** Shares built APKs / zips with the package installer and other apps (content://com.gravity.gamemaker.files/<path>). */
public class FilesProvider extends ContentProvider {
    public static final String AUTHORITY = "com.gravity.gamemaker.files";
    public static Uri uriFor(File f, File root) { return Uri.parse("content://" + AUTHORITY + "/" + Uri.encode(root.toURI().relativize(f.toURI()).getPath(), "/")); }
    private File file(Uri uri) throws FileNotFoundException { String p = uri.getPath(); if (p == null || p.contains("..")) throw new FileNotFoundException(); File f = new File(getContext().getFilesDir(), Uri.decode(p).replaceFirst("^/+", "")); if (!f.isFile()) throw new FileNotFoundException(p); return f; }
    @Override public boolean onCreate() { return true; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException { return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY); }
    @Override public String getType(Uri uri) { String p = uri.getPath() == null ? "" : uri.getPath(); if (p.endsWith(".apk")) return "application/vnd.android.package-archive"; if (p.endsWith(".zip")) return "application/zip"; return "application/octet-stream"; }
    @Override public Cursor query(Uri uri, String[] projection, String s, String[] a, String o) {
        try { File f = file(uri); MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}); c.addRow(new Object[]{f.getName(), f.length()}); return c; } catch (Exception e) { return null; }
    }
    @Override public Uri insert(Uri uri, ContentValues v) { return null; }
    @Override public int delete(Uri uri, String s, String[] a) { return 0; }
    @Override public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }
}
