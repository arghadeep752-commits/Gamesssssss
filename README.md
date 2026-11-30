# PSYCHOPATH HUNT 2 (Unity 6)

Butcher's Madness reworked into **Psychopath Hunt 2**: a new single-storey house, the same madman.

## What changed

* **New name**: Psychopath Hunt 2 (title art, app name, icon, package `com.psychopathhunt2.game`).
* **New house shape**: a long ranch house built around a 27 m corridor. The original rooms (living room,
  kitchen, bathroom, three bedrooms, laundry room, garage, loft, the locked room and the girl's room) keep
  their furniture but sit in new places, with new walls, doors and an alcove. The old two-storey shell and
  basement are switched off in the scene (still there if you want them back).
* **Gameplay code**: the exported scripts (Assets/Scripts, Assets/Plugins) were empty placeholders, so the
  game logic was written again in `Assets/PH2/Scripts`: touch controls, picking up and throwing items, doors,
  drawers, the safe, hiding in wardrobes, creaky floors, the killer's patrol / hearing / sight / chase and
  ragdoll stun, the six locks on the locked room, carrying the girl out, days, difficulty, menu and endings.
* **Ads removed** (the Google Mobile Ads placeholders are gone).
* Static meshes that the game had merged at build time were split back into separate meshes
  (`Assets/Mesh/Unbatched`), so every object can be moved in the editor.
* Six damaged textures from the export were repaired.

## Open it

Unity Hub > Add > this folder > open with **Unity 6000.0.85f1** (any Unity 6 works).
Scenes: `Assets/Escenas/` - EscenaMenu, EscenaPatio (arrival), EscenaJuego (the house), EscenaSalida (ending).
Menu **Psychopath Hunt 2 > Build Android APK** builds the phone APK.

## Cloud build

Every push to this branch runs `.github/workflows/psychopath-hunt-2.yml`: Unity 6 compiles, builds the APK,
publishes it as the release `psychopath-hunt-2-v<n>` and plays it on an emulator to attach screenshots.
Needs the repository secrets `UNITY_EMAIL` and `UNITY_PASSWORD`.
