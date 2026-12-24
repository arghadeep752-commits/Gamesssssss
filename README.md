# Gmcp

An Android app with Claude on one side and the Godot 4.8 editor on the other. Claude works in the
open project through MCP: it builds scenes, writes scripts, runs the game, reads the errors and
looks at screenshots.

**Download:** the APK is on the [releases page](https://github.com/arghadeep752-commits/Gamesssssss/releases/tag/gmcp-v1.2.0).

## Start

1. Install the APK and allow "All files access". Godot needs it to open projects in the phone storage.
2. Tap **Start** and "Continue with Google". Google does not allow its login page inside other apps, so
   Gmcp shows Android's list of the Google accounts on the phone and uses the chosen address for
   Claude's login mail. In the mail, press and hold the login button, choose "Copy link" and go back.
   Or choose **Use Claude in Chrome**: Claude then runs in Chrome next to Godot, where the normal
   Google login works.
3. Check the connector page that opens and tap Add (No sign-in).
4. Ask Claude to make something, for example "Make a simple 3D runner game in Godot".

Keep the connector link private. Anyone who has it can control Godot in the app while it is connected.
"Make a new link" under "Connection to Claude" in the menu switches the old link off.

## In the background

Gmcp goes on when the app is closed or the phone is locked. A small service in its own process holds
the connection and shows a notification with a "Save and stop" button. Godot draws on a surface that
nobody sees, and games run without a window and without sound, so Claude can still take screenshots
and test them. When there is nothing to do, Godot rests. After a restart of the phone the app has to
be opened once.

The switch is in the menu and on the start page. Allow "without limits" when Android asks, or it may
stop the app after a while to save battery.

## Nothing gets lost

- Open scenes and scripts are saved when the app leaves the screen, and the last project opens again.
- Backups of the project are made while Claude works and when you leave, as zip files in
  `Documents/Gmcp Backups`. Restoring one makes a new project next to the old one.
- Updates keep the login, the connector and all settings.

## How it works

```
Claude (claude.ai)  --MCP over https-->  relay  --events-->  Gmcp app  -->  addons/gmcp in Godot
```

| Folder | What it is |
| - | - |
| `relay/` | Supabase Edge Function `gmcp`: the MCP server, and the list of tools in `tools.ts` |
| `addon/gmcp/` | Godot editor plugin that carries out the tools. The app copies it into each project it opens. It is left out of exported games |
| `android/` | The app in Kotlin (`GmcpCoreService` holds the connection, `GmcpApp` runs Godot with or without a window, `GmcpPanel` and `GmcpHome` are the screens), and a patch for the Godot editor |
| `ci/` | Fetches Godot 4.8, adds Gmcp and builds the APK. The engine libraries come from the official release |
| `test/` | Relay test, a test of all tools in desktop Godot, and a full run on an Android emulator |

The relay needs its own schema, see `relay/supabase/migrations`. It keeps commands and answers only
until they are delivered, at most 10 minutes. Deploy it with `verify_jwt = false`.

`ci/gmcp.keystore` is public so that anyone can build an update of this test app. Use a private key
before publishing it in a store.

## Licence

Gmcp contains the Godot Engine editor (MIT licence, copyright Godot Engine contributors, Juan
Linietsky and Ariel Manzur). The licence texts are in the APK under `assets/licenses`. Gmcp is not
made by the Godot Foundation or by Anthropic. The letters of the app are set in Outfit (SIL Open Font
License).
