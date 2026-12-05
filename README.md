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

### Play & 3D preview

The **Play** tab (bottom bar) has two kinds of preview:

- **Play the original game** — opens the installed game, or installs it from the APK / XAPK / APKS
  you opened (Android's own installer asks you to confirm; XAPK OBB data is placed when the phone
  allows it). This is the real game, exactly as published.
- **Walk through the levels** — every scene of the game in 3D, inside the app: *Orbit* around the
  whole level, *Fly* freely, or *Walk* on foot with a touch joystick (floors, steps and walls are
  respected). *Browse the 3D models* opens characters, props and meshes the same way. The level
  geometry and textures come from the game files; game scripts, enemies and effects don't run in
  the preview. The viewer uses the Babylon.js copy built into the engine, so it works offline.

The extracted Unity project itself cannot run on a phone (the Unity editor is desktop-only).

Every finished ZIP also has **Save to Downloads**, which copies it to *Download/AssetDigger*.

### The game check (Mono vs IL2CPP)

The Export sheet first says what the game is:

- **Mono** build — the real C# ships as `Assembly-CSharp.dll`, so the export includes
  decompiled, readable C# source.
- **IL2CPP** build — the C# was compiled to native machine code (`libil2cpp.so` +
  `global-metadata.dat`) when the game was built, so the exported scripts are empty
  outlines (names only, no code). No tool can recover IL2CPP source; before an IL2CPP
  Unity-project export the app warns you so you aren't surprised.

The check reads folders, `.apk`/`.xapk`/`.apks`/`.obb` files and APKs nested inside XAPK/APKS
bundles, reports the Unity version and metadata version, and says plainly when a game's code
is **encrypted or packed** by its developer (Asset Digger does not break game protection).

### Keep the game's own code files

Tick **include the game's own code files** in the Export sheet to bundle the game's
unchanged `libil2cpp.so` (per ABI), `global-metadata.dat`, any managed `.dll`s and, for an
installed game, its APK/OBB files into the ZIP under `_OriginalCode/`, with a `SHA256SUMS.txt`
so you can verify them. These are copies of files already inside the game — useful if you
want to come back to the game's real code later.

### IL2CPP method map (for IDA / Ghidra)

For an IL2CPP game, **Export → Method map** (or **More → IL2CPP method map**) runs the bundled
**Il2CppDumper** (MIT) on the phone and produces, the same as on a PC:

- `dump.cs` — every class, field and method with its RVA, file offset and VA;
- `script.json` + `il2cpp.h` — for the IDA / Ghidra naming scripts (included);
- `DummyDll/` — the game's assemblies with full signatures (no method bodies).

A built-in **method finder** lets you search the map by class or method name on the phone and
copy a method's file offset; you then open `libil2cpp.so` in a desktop disassembler (IDA,
Ghidra) at that offset. The map recovers names and addresses, **not** the original C# source,
and Asset Digger never modifies the game.

Keep the app open during big loads and exports; the terminal icon (top right) shows the live engine log.

## Safety

- The engine runs on a **private Unix socket** inside the app's own storage, which other apps
  on the phone cannot open. A small loopback proxy bridges the in-app browser to it and
  admits only requests carrying a per-session secret token, so no other app can drive the
  engine (load or export arbitrary files). If the socket cannot be used, the app falls back to
  a local port and says so in the log.
- Games are only ever **read**. Asset Digger does not patch, repackage or modify any game, and
  it refuses to touch games whose code the developer has encrypted or packed.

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

The method map uses **Il2CppDumper**, which the CI builds from a pinned commit as a NativeAOT
`linux-arm64` program (`ci/patch_il2cppdumper.py` makes it AOT-safe: a non-generic structure
reader and reflection-free JSON) and patches the same way as the engine so it survives the
seccomp filter. It ships under `il2cppdumper/` in the runtime.

CI (`.github/workflows/assetripper-android.yml`) runs on ARM64 runners under a simulation of
Android's seccomp filter:

- the unpatched engine must die with SIGSYS; the patched one must start, load real Unity
  bundles and export;
- Il2CppDumper must build, and produce a real method map for an actual IL2CPP game (the repo
  owner's own Unity 6 build) — both on the build machine and under the seccomp filter;
- an IL2CPP game APK must load and export through the engine, including one GLB per scene;
- the in-app 3D viewer must load that real level in headless Chrome and pass its self-test
  (render, walk with floor-following and wall stops, fly);
- the engine must answer on a **private Unix socket with no TCP port**.

Then it builds and signs the APK. Logs are pushed to the `assetripper-android-ci` branch.
A commit message containing `[ci-only]` runs everything but skips publishing a release.

## Licenses

AssetRipper is free software under GPL-3.0, (c) the AssetRipper contributors:
https://github.com/AssetRipper/AssetRipper (its in-app *Licenses* page lists its
dependencies). **Il2CppDumper** is MIT, (c) Perfare: https://github.com/Perfare/Il2CppDumper
(its licence travels in the runtime and in every method-map ZIP). glibc (LGPL-2.1+), libgcc
(GPL-3.0 with runtime exception), OpenSSL (Apache-2.0) and Capstone (BSD) come from their
upstream/Debian builds unchanged except for the syscall patching described above.
