# Gmcp

An Android app with Claude on one side and the Godot 4.8 editor on the other. Claude works in the
open project through MCP: it builds scenes, writes scripts, runs the game, reads the errors and
looks at screenshots.

**Download:** the APK is on the [releases page](https://github.com/arghadeep752-commits/Gamesssssss/releases/tag/gmcp-v1.1.0).

## Start

1. Install the APK and allow "All files access". Godot needs it to open projects in the phone storage.
2. Tap **Start** and "Continue with Google". Google does not allow its login page inside other apps, so
   Gmcp shows Android's list of the Google accounts on the phone and uses the chosen address for
   Claude's login mail. In the mail, press and hold the login button, choose "Copy link" and go back.
   Or choose **Use Claude in Chrome**: Claude then runs in Chrome next to Godot, where the normal
   Google login works.
3. Check the connector page that opens and tap Add (No sign-in).
4. Ask Claude to make something, for example "Make a simple 3D runner game in Godot".

Keep the connector link private. Anyone who has it can control Godot in the app while it is open.
"Make a new connector link" in the menu switches the old link off.

## How it works

```
Claude (claude.ai)  --MCP over https-->  relay  --events-->  Gmcp app  -->  addons/gmcp in Godot
```

| Folder | What it is |
| - | - |
| `relay/` | Supabase Edge Function `gmcp`: the MCP server, and the list of tools in `tools.ts` |
| `addon/gmcp/` | Godot editor plugin that carries out the tools. The app copies it into each project it opens. It is left out of exported games |
| `android/` | The Claude panel and the relay client in Kotlin, and a patch for the Godot editor |
| `ci/` | Fetches Godot 4.8, adds Gmcp and builds the APK. The engine libraries come from the official release |
| `test/` | Relay test, a test of all tools in desktop Godot, and a full run on an Android emulator |

The relay needs its own schema, see `relay/supabase/migrations`. It keeps commands and answers only
until they are delivered, at most 10 minutes. Deploy it with `verify_jwt = false`.

`ci/gmcp.keystore` is public so that anyone can build an update of this test app. Use a private key
before publishing it in a store.

## Licence

Gmcp contains the Godot Engine editor (MIT licence, copyright Godot Engine contributors, Juan
Linietsky and Ariel Manzur). The licence texts are in the APK under `assets/licenses`. Gmcp is not
made by the Godot Foundation or by Anthropic.
