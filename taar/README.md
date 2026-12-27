# Taar

An Android app that lets Claude use another Android phone over a USB cable. "Taar" means wire.

Install Taar on the phone that holds the cable, connect the other phone with an OTG adapter, add the
link to Claude once, and tell Claude what to do: look at the screen, tap, type, open and install apps,
copy files, run commands, and install a new Android version if one exists for that model.

```
Claude  --MCP over https-->  relay  --events-->  Taar on phone A  --USB cable-->  phone B
```

Download: [`Taar-1.0.0.apk`](download/Taar-1.0.0.apk)

| Folder | What it is |
| - | - |
| `android/` | The app in Kotlin. `engine/` speaks ADB and fastboot, `Cable.kt` finds the phone, `Tools.kt` carries out what Claude asks for |
| `relay/` | Supabase Edge Function `taar`: the MCP server and its list of tools. Deploy it with `verify_jwt = false`, it checks its own secrets |
| `test/` | Relay test, and a full run of the app on an Android emulator |

## What it can and cannot do

- Works with Android phones (5.0 and newer, most things also on 4.4) that have USB debugging switched on.
  The owner has to tap Allow on that phone first.
- It has the rights of Android's own debugging tools. It cannot get around a screen lock, a Google
  account lock, or a bootloader that the maker keeps locked, and it gives no root rights.
- Flashing works with phones that use fastboot. Samsung's Download mode is not supported.
- iPhones are not supported.

## Safety

- The link contains a random id. Anyone who has it can control the phone on the cable while Taar is on.
  "Make a new link" switches the old one off.
- Before anything is flashed, erased or unlocked, Taar asks on the screen. This can be switched off.
- A notification shows as long as Taar is on, with a button to switch it off. The app lists everything
  that Claude did.
- The relay keeps commands and answers only until they are delivered, at most 10 minutes.
