# Asset Digger (Android)

Asset Digger is an Android app that runs the **AssetRipper** engine (the Linux ARM64 build in
`vendor/`) directly on your phone, with a modern mobile interface around it.

## Using the app

1. Install the APK from this repository's Releases page (`asset-digger-v1.0.N`).
2. Open it and allow storage access. The first start unpacks AssetRipper (about 170 MB).
3. Tap **Open** in the bottom bar:
   - a file or folder on the phone: `.apk`, `.xapk`, `.apks`, `.obb`, asset bundles, a data folder;
   - an **installed game** (its base and split APKs are unpacked so AssetRipper can read them);
   - or use "Open with / Share → Asset Digger" from a file manager.
4. Browse and preview assets. Tap **Save** under a preview to save that asset to
   *Download/AssetDigger*.
5. Tap **Export → Unity project as ZIP** to get one ZIP that you unzip and open in Unity Hub
   (a README inside names the game's Unity version), or export a folder / assets only.
   Everything goes to *Internal storage/AssetDigger/Exports*.

The Export sheet shows whether the game is a **Mono** build (real C# source can be
decompiled) or an **IL2CPP** build (C# was compiled to machine code, so the scripts come
out as empty outlines — no tool can recover IL2CPP source). Before exporting an IL2CPP
Unity project it warns you, so you're not surprised by empty scripts. For an IL2CPP game
you can also tick **include the game's original binaries** to bundle its `libil2cpp.so` and
`global-metadata.dat` (the same files already in the APK) into the ZIP.

Keep the app open during big loads and exports; the terminal icon (top right) shows the live engine log.

## How it works

Android phones use the bionic C library and run every app under a seccomp filter, so
a desktop Linux program cannot run on its own. The build therefore:

- bundles glibc, libgcc and OpenSSL from Debian bookworm (arm64);
- rewrites AssetRipper's ELF interpreter path to the relative `lib/ld-linux-aarch64.so.1`
  (the app starts it with the runtime folder as working directory);
- patches every syscall site that Android's app seccomp policy blocks (Android 8-14),
  so glibc and .NET get `ENOSYS` and use their fallbacks instead of being killed
  (`ci/patch_android_syscalls.py`; e.g. glibc's `set_robust_list`/`rseq` at startup and the
  .NET GC's `get_mempolicy` probe);
- preloads `libsigsys_guard.so` as a safety net that turns any remaining blocked
  syscall into `ENOSYS` and logs it;
- targets API 28, the last level at which Android lets an app execute a program
  stored in its own data folder.

CI (`.github/workflows/assetripper-android.yml`) tests the runtime on an ARM64 runner
under a simulation of Android's seccomp filter (the unpatched binary must die with
SIGSYS; the patched one must start, load real Unity bundles and export), then builds and
signs the APK. Logs are pushed to the `assetripper-android-ci` branch.

## Licenses

AssetRipper is free software under GPL-3.0, (c) the AssetRipper contributors:
https://github.com/AssetRipper/AssetRipper (its in-app *Licenses* page lists its
dependencies). glibc (LGPL-2.1+), libgcc (GPL-3.0 with runtime exception), OpenSSL
(Apache-2.0) and Capstone (BSD) come from their upstream/Debian builds unchanged except
for the syscall patching described above.
