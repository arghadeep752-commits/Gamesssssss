# Indian Theft Aura Simulator – decompiled Unity 6 project

The workflow `.github/workflows/indian-theft-unity.yml` takes the modded APK (build 2, stored on the
`indian-theft-aura-mod` branch), exports it as a Unity project with AssetRipper, opens it in Unity 6 with the
repository's Unity login, tries an Android build, and publishes the project zip, a report and the Unity logs as the
release `indian-theft-unity-v<n>`.

The game's code was compiled with IL2CPP, so the exported scripts are empty shells (names and fields only).
