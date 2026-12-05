package com.mxyan.assetripper;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.widget.Toast;

/**
 * Result of an install started by {@link GameLauncher#install}: shows Android's confirmation
 * screen when it asks for one, then starts the game once it is installed.
 */
public class InstallResultReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context c, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        switch (status) {
            case PackageInstaller.STATUS_PENDING_USER_ACTION: {
                Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirm != null) {
                    confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    try {
                        c.startActivity(confirm);
                    } catch (RuntimeException e) {
                        Toast.makeText(c, "Could not show the install screen", Toast.LENGTH_LONG).show();
                    }
                }
                break;
            }
            case PackageInstaller.STATUS_SUCCESS: {
                String pkg = intent.getStringExtra(PackageInstaller.EXTRA_PACKAGE_NAME);
                Toast.makeText(c, "Game installed — starting it", Toast.LENGTH_LONG).show();
                if (pkg != null && !GameLauncher.launch(c, pkg)) {
                    Toast.makeText(c, "Installed. Open it from your home screen.", Toast.LENGTH_LONG).show();
                }
                break;
            }
            case PackageInstaller.STATUS_FAILURE_ABORTED:
                Toast.makeText(c, "Install cancelled", Toast.LENGTH_SHORT).show();
                break;
            default: {
                String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                Toast.makeText(c, "Install failed" + (msg != null ? ": " + msg : ""), Toast.LENGTH_LONG).show();
                break;
            }
        }
    }
}
