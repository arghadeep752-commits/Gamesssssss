# EVIL VLOGGER (Unity 6)

A first-person escape horror game for Android. You answered an ad for a background actor. Vikku locked the door, put on
his cardboard face and went live. Get out before your four takes run out.

## How to play

- Left thumb walks, right thumb looks. The round button does what it says on it. DUCK is quieter.
- Red light on a camera means it can see you. His viewers will tell him which room you are in.
- Hold the button on a camera to cut it. He notices after a while and comes to fix it.
- Hide in an almirah, under the bed or behind the green screen, but not while he is looking at you.

## The way out (spoilers)

1. **Grille**: the prop case holds the key. Its code is the upload streak on the calendar in the edit room.
2. **Chain**: the bolt cutter is in the store room. The store key is on a shelf in the kitchen, by the TV or on the
   study table.
3. **Smart bolt**: it opens when his stream ends. Three polaroids have a word on the back; the photo wall gives the
   order. Enter the words on his PC.
4. Everything goes dark and he stops talking. Get to the front door.

Codes, words and item places change every game.

## How it is made (no PC needed)

| part | where |
|---|---|
| House plan, checked for blocked doors and unreachable items | `tools/house/layout.py`, `check_layout.py` |
| Building, furniture and props, modelled in code | `tools/house/arch.py`, `props.py`, `items.py` |
| Light, baked into the mesh (lights on, and the dark finale) | `tools/house/export.py` |
| Vikku: model, skeleton, mask | `tools/vikku/` |
| Music | `tools/sounds/score.py` |
| Real photo textures (CC0, Poly Haven), fetched by the build | `tools/photos.py` |
| The game | `Assets/Scripts/`, shaders in `Assets/Resources/Shaders/` |

After changing the house: `python3 tools/house/check_layout.py plan.png Assets/Resources/Game/nav.json`, then
`python3 tools/house/export.py Assets/Resources/Game preview.jpg` (about 7 minutes).

Every push builds the APK with Unity 6 and an automatic player finishes the whole game on an emulator. The APK, the
pictures and the test result are on the release `evil-vlogger-v<build>`.
