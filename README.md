# Cloud PC

An Android app (Flutter) that runs a full Linux PC desktop — Debian 13 with
XFCE, Firefox, LibreOffice and thousands of installable programs — inside the
phone. No account and no manual setup: on first start the app downloads the PC
system, installs it and boots the desktop.

## How it works

- `system/` — the PC system image (Dockerfile). CI builds it for arm64 phones
  and amd64 emulators, smoke-tests the desktop in Docker, and publishes
  `cloudpc-system-<arch>.tar.zst` on the `cloud-pc-system-v1` release.
- `app/` — the Flutter app. It downloads and unpacks the system, runs it with
  [proot](https://github.com/termux/proot) in a foreground service, and shows the
  desktop through a noVNC touch client (`system/rootfs/opt/novnc-cloudpc`) in a
  WebView, with an on-screen keyboard, special keys, clipboard sync and screen
  size controls.
- `.github/workflows/` — `cloud-pc-system.yml` builds the system,
  `cloud-pc-android.yml` builds and signs the APK, runs it on an Android
  emulator end to end, and publishes it on the Releases page.

## Third-party software

proot (GPL-2.0) and talloc (LGPL-3.0) binaries come from the Termux package
repository; noVNC is MPL-2.0; the PC system is built from Debian packages
under their own licenses.
