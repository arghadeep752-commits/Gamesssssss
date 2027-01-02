# Jodi

An Android app with Claude on one side and ChatGPT on the other. Claude writes image prompts into
ChatGPT through MCP, and gets the finished picture back when the user hands it over.

## Start

1. Install the APK, open Jodi and tap **Start**.
2. Sign in to Claude. Claude then shows the Jodi connector. Choose "No sign-in" and tap Add.
3. Sign in to ChatGPT with your email address. Google's login does not work inside other apps.
4. Ask Claude for a picture. Tap **Send** in ChatGPT. When the picture is ready, press and hold it and
   choose **Give to Claude**, or tap ChatGPT's own Download button.

The full picture is saved in the gallery, in the folder Jodi. Claude sees a smaller copy and gets a link
to the full file, so it can use the picture in a website, app, game or document. Anyone who has the
link can open that picture. Claude can also list earlier pictures, even while the phone is off.

In the ChatGPT menu, "Use the ChatGPT app instead" passes prompts to the ChatGPT app of the phone.
There you tap Share on the picture and choose Jodi.

## Why two taps stay with the user

OpenAI's terms of use do not allow taking output out of ChatGPT automatically. Jodi only writes the
prompt into the message box. It never sends a message and never collects a picture by itself. Please
keep it that way.

## How it works

```
Claude (claude.ai)  --MCP over https-->  relay  --events-->  Jodi app  -->  chatgpt.com in the app
```

| Folder | What it is |
| - | - |
| `relay/` | Supabase Edge Function `jodi` and its schema. Deploy it with `verify_jwt = false` |
| `app/` | The app in Kotlin. `Chat.kt` holds everything that touches the ChatGPT page |
| `test/` | Relay test, and a full run on an emulator with a stand-in page for ChatGPT |

Keep the connector link private. "Make a new connector link" in the Claude menu switches the old one off.

`ci/jodi.keystore` is public so that anyone can build an update of this test app. Use a private key
before publishing it in a store.

Jodi is not made by Anthropic or OpenAI. The letters are set in Outfit (SIL Open Font License, see
`licenses/`).
