# KANABHULO — The Road That Forgets You (কানাভুলো)

An original 3D Bengali folk-horror short (9:16, about 75 seconds, 30 fps).

A village in 1930s Bengal. A young man named Haran walks home at night with a lantern.
An old man at the tea stall warns him: if someone calls your name at night, don't look back.
Kanabhulo changes the road.

## Download

The finished video is on the **Releases** page of this repository (tag `kanabhulo-v1`).
Open the release on your phone and tap the `.mp4` file to download it.

## How it was made

- **Animation and rendering:** Blender 5.2 with Cycles. Every shot is animated in Blender:
  camera moves, walking and running, the door, the lantern flame and the water.
- **Voice:** ElevenLabs (`eleven_v4`), in Bengali.
- **Edit and motion graphics:** ffmpeg and Python (Bengali titles and subtitles, transitions,
  colour grade, fog, grain and the watermark).

Watermark: `__.maya.__official92`

## How a release is published

`release/source.json` lists the files to publish. When it changes on this branch, the workflow
`.github/workflows/kanabhulo-release.yml` downloads them and publishes the release.
