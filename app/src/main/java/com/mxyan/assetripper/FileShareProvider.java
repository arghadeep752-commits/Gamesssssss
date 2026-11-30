package com.mxyan.assetripper;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/**
 * Minimal read-only provider so exported files (ZIPs) can be shared with other apps
 * (Drive, Telegram, file managers) via content:// URIs. Not exported: other apps only get
 * access to the single file they were explicitly granted.
 */
public class FileShareProvider extends ContentProvider {
    static String authority(Context c) {
        return c.getPackageName() + ".files";
    }

    static Uri uriFor(Context c, File f) {
        return new Uri.Builder().scheme("content").authority(authority(c))
                .appendPath("f").appendPath(f.getAbsolutePath()).build();
    }

    static Intent shareIntent(Context c, File f, String mime) {
        Uri uri = uriFor(c, f);
        Intent i = new Intent(Intent.ACTION_SEND)
                .setType(mime)
                .putExtra(Intent.EXTRA_STREAM, uri)
                .putExtra(Intent.EXTRA_SUBJECT, f.getName())
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(android.content.ClipData.newRawUri(f.getName(), uri));
        return Intent.createChooser(i, "Share " + f.getName()).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }

    private File fileFor(Uri uri) throws FileNotFoundException {
        String path = uri.getLastPathSegment();
        if (path == null) {
            throw new FileNotFoundException(String.valueOf(uri));
        }
        File f = new File(path);
        try {
            String canon = f.getCanonicalPath();
            String[] roots = {
                    Util.assetDiggerFolder().getCanonicalPath(),
                    Util.downloadFolder().getCanonicalPath(),
                    getContext().getFilesDir().getCanonicalPath(),
            };
            for (String r : roots) {
                if (canon.startsWith(r + File.separator)) {
                    return f;
                }
            }
        } catch (IOException e) {
            throw new FileNotFoundException(e.getMessage());
        }
        throw new FileNotFoundException("not shareable: " + path);
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(fileFor(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        File f;
        try {
            f = fileFor(uri);
        } catch (FileNotFoundException e) {
            return null;
        }
        String[] cols = projection != null ? projection : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor c = new MatrixCursor(cols, 1);
        Object[] row = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) {
                row[i] = f.getName();
            } else if (OpenableColumns.SIZE.equals(cols[i])) {
                row[i] = f.length();
            }
        }
        c.addRow(row);
        return c;
    }

    @Override
    public String getType(Uri uri) {
        String p = uri.getLastPathSegment();
        if (p != null && p.toLowerCase(java.util.Locale.US).endsWith(".zip")) {
            return "application/zip";
        }
        return "application/octet-stream";
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        throw new UnsupportedOperationException();
    }
}
