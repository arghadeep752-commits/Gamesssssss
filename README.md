# Cloud PC Windows

Real **Windows 11** with **Unity 6** in your free GitHub codespace, used from
your phone with the **Cloud PC Windows** Android app.

- Windows: Microsoft's Windows 11 Enterprise LTSC, the free 90-day
  evaluation, downloaded from Microsoft and installed automatically
  ([dockur/windows](https://github.com/dockur/windows), KVM).
- Installed by itself on the first start (about an hour): Unity Hub, the newest
  Unity 6 LTS editor, VS Code, Git, 7-Zip. More apps (Blender, GIMP, Android
  Build Support for Unity, Chrome, VS 2022 ...) install with one tap from the
  app's **Get apps** menu.
- The phone app starts the codespace, shows the setup progress and the Windows
  desktop with touch controls: direct touch or trackpad, phone keyboard, special
  keys and a Unity shortcut bar, zoom, clipboard both ways, file transfer to and
  from the Windows `Shared` folder (drive Z:), sound, and picture modes that
  adapt to the phone (Lite for low-end phones and mobile data up to Ultra for
  flagships and tablets on Wi-Fi), with automatic quality adjustment.

## Use it

1. Install the APK from the Releases page (`cloud-pc-windows-v1.0.*`).
2. Open the app, sign in to GitHub, tap the green **Create codespace** button
   (it picks the 8-core machine, which Windows plus Unity need for disk space).
3. Wait for the first setup. Later starts take 1–3 minutes.
4. In Windows, open Unity Hub and sign in once (free Personal license).

Windows user `CloudPC`, password `cloudpc`.

## Limits

- GitHub's free plan includes 120 core hours and 15 GB-month of codespace
  storage a month: about **15 hours** of this 8-core PC. The Windows disk with
  Unity uses about 30 GB, so the free storage lasts about two weeks of keeping
  the codespace each month; delete it on GitHub when you do not need it.
- No GPU: Unity runs with software graphics, so big scenes are slow.
- The codespace stops after 30 minutes without use (GitHub's default; you can
  raise it up to 4 hours in GitHub Settings → Codespaces).
- The Windows evaluation runs for 90 days; after that, delete the codespace and
  create a new one.

## How it works

| Path | What |
| --- | --- |
| `.devcontainer/` | Codespace: the dockur Windows container is the dev container; port 8080 is the portal |
| `cloudpc/portal.py` | Portal on port 8080: phone page, setup progress, WebSocket bridge to the Windows screen (QEMU VNC), sound, files, commands |
| `cloudpc/web/` | Phone page (touch desktop on the noVNC core) |
| `cloudpc/oem/` | Runs inside Windows: `setup.ps1` (first start), `agent.ps1` (screen size, clipboard, app installs, time zone) |
| `android/` | The Android app (Java, WebView) |
| `.github/workflows/` | APK build + emulator smoke test + release; end-to-end test of the whole Windows + Unity setup |

Third-party software: dockur/windows (MIT), noVNC (MPL-2.0, `cloudpc/web/novnc`),
Unity, Microsoft Windows and the apps keep their own licenses.
