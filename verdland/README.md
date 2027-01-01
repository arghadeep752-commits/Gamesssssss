# Verdland

Windows 11 on an Android phone: a complete ARM64 virtual machine that runs on the phone itself, without root, a cloud server or a second computer.

- **One tap, once.** Verdland downloads Windows 11 from Microsoft (about 8.5 GB), installs it and opens it. Name, edition and size can be chosen, but need not be.
- **Any connection.** The setup runs in the background, continues after interruptions and restarts of the phone, renews Microsoft's links, which are valid for one day, and waits for Wi-Fi unless mobile data is allowed.
- **A real PC.** UEFI with Secure Boot, TPM 2.0, NVMe disk, network and sound. Windows 11 for ARM runs ARM64, x64 and x86 programs.
- **On your phone's storage.** The PC's disk is a file on the phone, and the phone's own files appear inside Windows as drive **P:**.
- **Opens with the app.** While the PC runs in the background it is there at once. After two minutes it is suspended to storage, and continues where it was in seconds.

Windows is not part of this repository or of the app. Each user downloads it from Microsoft, accepts Microsoft's licence terms, and needs their own licence to activate it.

## What to expect

Android does not give apps access to the processor's virtualisation, so the processor is emulated (QEMU TCG). That is many times slower than a real PC: good for settings, documents, light web pages and small programs, not for games or video editing. There is no 3D graphics chip. On the few phones that do open `/dev/kvm` to apps, Verdland uses it.

| | Needed | Better |
|---|---|---|
| Android | 9 (64-bit ARM) | 12 or newer |
| Memory | 6 GB | 12 GB or more |
| Free storage | about 30 GB during setup | 64 GB |

## How it works

```
 Android app (Kotlin, Compose)
   ├─ libverdland_deploy.so   writes Windows from the ISO to the disk file
   ├─ libqemu_system…so       the PC            ├─ screen, keys, sound: VNC on a Unix socket
   ├─ libswtpm.so             its TPM 2.0       ├─ control: QMP on a Unix socket
   └─ PhoneDrive (WebDAV)  ◄── libverdland_link.so ◄── http://10.0.2.100/phone inside Windows = P:
```

Every part talks over Unix sockets in the app's private folder. Nothing listens on a network port.

Windows' own installer is not used: `verdland-deploy` applies the image directly, which takes minutes instead of hours. It also writes the answer file, the network driver and [`registry.txt`](app/src/main/assets/guest/files/Verdland/setup/registry.txt), the settings that keep background work low. Every setting is explained there.

| Folder | Contents |
|---|---|
| `app/` | The Android app. `core/` has no Android code and is covered by unit tests. |
| `deploy/` | The disk tool: UDF, GPT, FAT32, wimlib, NTFS-3G and hivex in one program |
| `link/` | The line between Windows and the app |
| `clock/` | A small Windows program that sets the PC's clock after it was suspended. The result is in the app's assets. |
| `firmware/` | Changes to EDK II, and the script that builds it. The result is in the app's assets. |
| `engine/` | Collects QEMU, swtpm and their libraries for Android, pinned by SHA-256 in `engine.lock.json` |
| `design/` | Logo sources |

## Build

Needs JDK 21, the Android SDK (platform 36), NDK 27.3.13750724, Python 3, and for `deploy/` also `autoconf`, `automake`, `libtool` and `pkg-config`.

```sh
export ANDROID_HOME=…  ANDROID_NDK_HOME=$ANDROID_HOME/ndk/27.3.13750724
python3 engine/build_engine.py     # native programs; about 60 MB of downloads
deploy/build.sh android
link/build.sh android
./gradlew :app:testDebugUnitTest :app:assembleRelease
```

Without a signing key the release is signed with the debug key. For a real one, set `VERDLAND_KEYSTORE` (path) and `VERDLAND_STORE_PASSWORD`; the key's alias is `verdland`. Keep the key out of the repository: updates must be signed with the same one.

`firmware/build_firmware.sh` is only needed after a change to the firmware. The same goes for `clock/build.sh`. `-PuiPreview` adds x86_64, to look at the screens on an emulator; the PC itself needs an ARM phone.

## Source code of the included programs

- QEMU, swtpm and their libraries: unmodified packages from [Termux](https://github.com/termux/termux-packages), whose repository has the build recipes and patches, except for one changed file name in libslirp (see `engine/build_engine.py`).
- wimlib, NTFS-3G and hivex: unmodified releases, fetched by `deploy/build.sh`.
- EDK II: the copy in the QEMU 11.1.4 release plus the patches in `firmware/`.
- NetKVM: the signed driver from Fedora's [virtio-win](https://github.com/virtio-win/kvm-guest-drivers-windows).

The app lists every licence under *About → Open-source licences*.

## Licence

GPL-3.0 or later, see [LICENSE](LICENSE). Windows is a trademark of Microsoft. Verdland is not made, endorsed or supported by Microsoft.
