package com.mxyan.assetripper;

import android.content.Context;
import android.content.pm.PackageInfo;

final class BuildInfo {
    private BuildInfo() {
    }

    static String versionName(Context c) {
        try {
            PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return pi.versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    /** "AssetRipper build: ..." line written into the runtime at CI time. */
    static String assetRipperBuild(Context c) {
        String info = RuntimeInstaller.bundledInfo(c);
        String v = RuntimeInstaller.infoValue(info, "assetripper");
        return v.isEmpty() ? "unknown" : v;
    }
}
